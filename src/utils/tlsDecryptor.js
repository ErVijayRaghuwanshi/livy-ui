/**
 * Client-side TLS 1.2 / TLS 1.3 (AES-128-GCM / AES-256-GCM) decryptor
 * using user-supplied NSS SSLKEYLOGFILE session keys and Web Crypto API.
 */

function getSubtle() {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error("Web Crypto subtle API is not available in this environment.");
  }
  return subtle;
}

export function hexToBytes(hex) {
  const clean = String(hex || "").trim();
  if (!clean || clean.length % 2 !== 0 || !/^[0-9a-fA-F]+$/.test(clean)) return null;
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

export function bytesToHex(bytes) {
  let out = "";
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, "0");
  }
  return out;
}

function concatBytes(...arrays) {
  let total = 0;
  for (const a of arrays) total += a.length;
  const out = new Uint8Array(total);
  let pos = 0;
  for (const a of arrays) {
    out.set(a, pos);
    pos += a.length;
  }
  return out;
}

/**
 * Parses an NSS SSLKEYLOGFILE string into a Map keyed by lowercase client_random hex.
 * @param {string} text
 * @returns {Map<string, Record<string, Uint8Array>>}
 */
export function parseSslKeyLog(text) {
  const map = new Map();
  if (!text || typeof text !== "string") return map;

  const lines = text.split(/\r?\n/);
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const parts = line.split(/\s+/);
    if (parts.length < 3) continue;
    const label = parts[0].toUpperCase();
    const clientRandom = parts[1].toLowerCase();
    const secretBytes = hexToBytes(parts[2]);
    if (!secretBytes || clientRandom.length !== 64) continue;

    let entry = map.get(clientRandom);
    if (!entry) {
      entry = {};
      map.set(clientRandom, entry);
    }

    if (label === "CLIENT_RANDOM") entry.masterSecret = secretBytes;
    else if (label === "CLIENT_HANDSHAKE_TRAFFIC_SECRET") entry.clientHandshakeSecret = secretBytes;
    else if (label === "SERVER_HANDSHAKE_TRAFFIC_SECRET") entry.serverHandshakeSecret = secretBytes;
    else if (label === "CLIENT_TRAFFIC_SECRET_0") entry.clientTrafficSecret = secretBytes;
    else if (label === "SERVER_TRAFFIC_SECRET_0") entry.serverTrafficSecret = secretBytes;
  }
  return map;
}

async function hmacSign(hashName, keyBytes, data) {
  const subtle = getSubtle();
  const key = await subtle.importKey(
    "raw",
    keyBytes,
    { name: "HMAC", hash: hashName },
    false,
    ["sign"]
  );
  const sig = await subtle.sign("HMAC", key, data);
  return new Uint8Array(sig);
}

/**
 * TLS 1.3 HKDF-Expand-Label(Secret, Label, Context, Length)
 */
export async function hkdfExpandLabel(hashName, secret, label, context, length) {
  const labelBytes = new TextEncoder().encode(`tls13 ${label}`);
  const hkdfLabel = new Uint8Array(2 + 1 + labelBytes.length + 1 + context.length);
  hkdfLabel[0] = (length >> 8) & 0xff;
  hkdfLabel[1] = length & 0xff;
  hkdfLabel[2] = labelBytes.length;
  hkdfLabel.set(labelBytes, 3);
  hkdfLabel[3 + labelBytes.length] = context.length;
  hkdfLabel.set(context, 4 + labelBytes.length);

  let okm = new Uint8Array(0);
  let t = new Uint8Array(0);
  let counter = 1;
  while (okm.length < length) {
    t = await hmacSign(hashName, secret, concatBytes(t, hkdfLabel, new Uint8Array([counter++])));
    okm = concatBytes(okm, t);
  }
  return okm.subarray(0, length);
}

/**
 * TLS 1.2 PRF(secret, label, seed, length)
 */
export async function tls12Prf(hashName, secret, label, seed, length) {
  const labelBytes = new TextEncoder().encode(label);
  const fullSeed = concatBytes(labelBytes, seed);
  let a = fullSeed;
  let out = new Uint8Array(0);
  while (out.length < length) {
    a = await hmacSign(hashName, secret, a);
    const chunk = await hmacSign(hashName, secret, concatBytes(a, fullSeed));
    out = concatBytes(out, chunk);
  }
  return out.subarray(0, length);
}

function getCipherParams(cipherSuite, isTls13) {
  // TLS 1.3
  if (isTls13 || cipherSuite === 0x1301 || cipherSuite === 0x1302) {
    if (cipherSuite === 0x1302) return { keyLen: 32, hash: "SHA-384", isTls13: true };
    if (cipherSuite === 0x1301) return { keyLen: 16, hash: "SHA-256", isTls13: true };
    return null;
  }
  // TLS 1.2 AES-GCM suites
  // 0x009c (RSA AES128-GCM-SHA256), 0xc02b/0xc02f (ECDHE AES128-GCM-SHA256)
  if (cipherSuite === 0x009c || cipherSuite === 0xc02b || cipherSuite === 0xc02f) {
    return { keyLen: 16, hash: "SHA-256", isTls13: false };
  }
  // 0x009d (RSA AES256-GCM-SHA384), 0xc02c/0xc030 (ECDHE AES256-GCM-SHA384)
  if (cipherSuite === 0x009d || cipherSuite === 0xc02c || cipherSuite === 0xc030) {
    return { keyLen: 32, hash: "SHA-384", isTls13: false };
  }
  return null;
}

function buildTls13Nonce(iv, seqNum) {
  const nonce = new Uint8Array(iv);
  let s = BigInt(seqNum);
  for (let i = 11; i >= 4; i--) {
    nonce[i] ^= Number(s & 0xffn);
    s >>= 8n;
  }
  return nonce;
}

function writeUint64BE(buf, offset, val) {
  let s = BigInt(val);
  for (let i = 7; i >= 0; i--) {
    buf[offset + i] = Number(s & 0xffn);
    s >>= 8n;
  }
}

function parseServerHelloMeta(hsBody) {
  // ServerHello: legacy_version(2) + random(32) + session_id_len(1) + session_id + cipher_suite(2) + comp(1) + [extensions]
  if (hsBody.length < 38) return null;
  const serverRandom = hsBody.subarray(2, 34);
  const sessLen = hsBody[34];
  let pos = 35 + sessLen;
  if (pos + 3 > hsBody.length) return null;
  const cipherSuite = (hsBody[pos] << 8) | hsBody[pos + 1];
  pos += 3; // cipher(2) + compression(1)

  let isTls13 = cipherSuite === 0x1301 || cipherSuite === 0x1302;
  if (pos + 2 <= hsBody.length) {
    const extTotalLen = (hsBody[pos] << 8) | hsBody[pos + 1];
    pos += 2;
    const extEnd = Math.min(hsBody.length, pos + extTotalLen);
    while (pos + 4 <= extEnd) {
      const extType = (hsBody[pos] << 8) | hsBody[pos + 1];
      const extLen = (hsBody[pos + 2] << 8) | hsBody[pos + 3];
      pos += 4;
      if (extType === 0x002b && extLen >= 2 && pos + 2 <= extEnd) {
        const ver = (hsBody[pos] << 8) | hsBody[pos + 1];
        if (ver === 0x0304) isTls13 = true;
      }
      pos += extLen;
    }
  }
  return { serverRandom, cipherSuite, isTls13 };
}

/**
 * Creates a stateful TLS session decryptor across TCP packets in a PCAP.
 * @param {Map<string, Record<string, Uint8Array>>} keyLogMap
 */
export function createTlsSessionManager(keyLogMap) {
  const sessions = new Map();

  function getSession(srcEndpoint, dstEndpoint) {
    const key =
      srcEndpoint < dstEndpoint
        ? `${srcEndpoint}<->${dstEndpoint}`
        : `${dstEndpoint}<->${srcEndpoint}`;
    let sess = sessions.get(key);
    if (!sess) {
      sess = {
        clientEndpoint: null,
        clientRandomHex: null,
        clientRandom: null,
        serverRandom: null,
        cipherSuite: null,
        isTls13: false,
        params: null,
        keysReady: false,
        clientKey: null,
        clientIv: null,
        serverKey: null,
        serverIv: null,
        clientSeq: 0,
        serverSeq: 0,
        buffers: {
          [srcEndpoint]: new Uint8Array(0),
          [dstEndpoint]: new Uint8Array(0),
        },
      };
      sessions.set(key, sess);
    }
    return sess;
  }

  async function ensureKeysDerived(sess) {
    if (sess.keysReady) return true;
    if (!sess.clientRandomHex || !sess.cipherSuite) return false;
    const keyEntry = keyLogMap.get(sess.clientRandomHex);
    if (!keyEntry) return false;

    const params = getCipherParams(sess.cipherSuite, sess.isTls13);
    if (!params) return false;
    sess.params = params;

    const subtle = getSubtle();
    if (params.isTls13) {
      if (!keyEntry.clientTrafficSecret || !keyEntry.serverTrafficSecret) return false;
      const emptyCtx = new Uint8Array(0);
      const cKeyRaw = await hkdfExpandLabel(params.hash, keyEntry.clientTrafficSecret, "key", emptyCtx, params.keyLen);
      const cIv = await hkdfExpandLabel(params.hash, keyEntry.clientTrafficSecret, "iv", emptyCtx, 12);
      const sKeyRaw = await hkdfExpandLabel(params.hash, keyEntry.serverTrafficSecret, "key", emptyCtx, params.keyLen);
      const sIv = await hkdfExpandLabel(params.hash, keyEntry.serverTrafficSecret, "iv", emptyCtx, 12);
      sess.clientKey = await subtle.importKey("raw", cKeyRaw, "AES-GCM", false, ["decrypt"]);
      sess.clientIv = cIv;
      sess.serverKey = await subtle.importKey("raw", sKeyRaw, "AES-GCM", false, ["decrypt"]);
      sess.serverIv = sIv;
      sess.keysReady = true;
      return true;
    }

    if (!keyEntry.masterSecret || !sess.serverRandom || !sess.clientRandom) return false;
    const seed = concatBytes(sess.serverRandom, sess.clientRandom);
    const keyBlockLen = params.keyLen * 2 + 8; // 2 keys + 2x 4-byte implicit IV
    const kb = await tls12Prf(params.hash, keyEntry.masterSecret, "key expansion", seed, keyBlockLen);
    let p = 0;
    const cKeyRaw = kb.subarray(p, p + params.keyLen); p += params.keyLen;
    const sKeyRaw = kb.subarray(p, p + params.keyLen); p += params.keyLen;
    const cIv = kb.subarray(p, p + 4); p += 4;
    const sIv = kb.subarray(p, p + 4);
    sess.clientKey = await subtle.importKey("raw", cKeyRaw, "AES-GCM", false, ["decrypt"]);
    sess.clientIv = cIv;
    sess.serverKey = await subtle.importKey("raw", sKeyRaw, "AES-GCM", false, ["decrypt"]);
    sess.serverIv = sIv;
    sess.keysReady = true;
    return true;
  }

  async function decryptAppRecord(sess, isClient, header5, payload) {
    const ready = await ensureKeysDerived(sess);
    if (!ready) return null;

    const subtle = getSubtle();
    const key = isClient ? sess.clientKey : sess.serverKey;
    const iv = isClient ? sess.clientIv : sess.serverIv;
    const seq = isClient ? sess.clientSeq : sess.serverSeq;
    if (isClient) sess.clientSeq++;
    else sess.serverSeq++;

    try {
      if (sess.params.isTls13) {
        const nonce = buildTls13Nonce(iv, seq);
        const plainBuf = await subtle.decrypt(
          { name: "AES-GCM", iv: nonce, additionalData: header5, tagLength: 128 },
          key,
          payload
        );
        const plain = new Uint8Array(plainBuf);
        // Strip zero padding and inner content type byte
        let end = plain.length - 1;
        while (end >= 0 && plain[end] === 0) end--;
        if (end < 0) return null;
        const innerType = plain[end];
        if (innerType === 0x17) {
          return plain.subarray(0, end);
        }
        return null;
      }

      // TLS 1.2 AES-GCM: 8-byte explicit nonce + ciphertext + 16-byte tag
      if (payload.length <= 24) return null;
      const explicitNonce = payload.subarray(0, 8);
      const ciphertext = payload.subarray(8);
      const nonce = concatBytes(iv, explicitNonce);
      const ptLen = ciphertext.length - 16;
      const aad = new Uint8Array(13);
      writeUint64BE(aad, 0, seq);
      aad[8] = 0x17;
      aad[9] = header5[1];
      aad[10] = header5[2];
      aad[11] = (ptLen >> 8) & 0xff;
      aad[12] = ptLen & 0xff;

      const plainBuf = await subtle.decrypt(
        { name: "AES-GCM", iv: nonce, additionalData: aad, tagLength: 128 },
        key,
        ciphertext
      );
      return new Uint8Array(plainBuf);
    } catch {
      return null;
    }
  }

  /**
   * Processes a TCP segment payload and returns decrypted application-data bytes (if any).
   */
  async function processTcpPayload(srcIp, srcPort, dstIp, dstPort, tcpPayload) {
    if (!keyLogMap || keyLogMap.size === 0 || !tcpPayload || tcpPayload.length === 0) {
      return null;
    }
    const srcEndpoint = `${srcIp}:${srcPort}`;
    const dstEndpoint = `${dstIp}:${dstPort}`;
    const sess = getSession(srcEndpoint, dstEndpoint);
    const prevBuf = sess.buffers[srcEndpoint] || new Uint8Array(0);
    let buf = prevBuf.length ? concatBytes(prevBuf, tcpPayload) : tcpPayload;

    const decryptedChunks = [];
    let pos = 0;

    while (pos + 5 <= buf.length) {
      const contentType = buf[pos];
      const verMajor = buf[pos + 1];
      if ((contentType < 0x14 || contentType > 0x17) || verMajor !== 0x03) {
        // Not a TLS record
        sess.buffers[srcEndpoint] = new Uint8Array(0);
        return null;
      }
      const recLen = (buf[pos + 3] << 8) | buf[pos + 4];
      if (recLen > 18432) {
        sess.buffers[srcEndpoint] = new Uint8Array(0);
        return null;
      }
      if (pos + 5 + recLen > buf.length) break; // wait for next TCP segment

      const header5 = buf.subarray(pos, pos + 5);
      const payload = buf.subarray(pos + 5, pos + 5 + recLen);

      if (contentType === 0x16 && payload.length >= 4) {
        const hsType = payload[0];
        const hsBody = payload.subarray(4);
        if (hsType === 0x01 && hsBody.length >= 34) {
          // ClientHello
          sess.clientEndpoint = srcEndpoint;
          sess.clientRandom = new Uint8Array(hsBody.subarray(2, 34));
          sess.clientRandomHex = bytesToHex(sess.clientRandom);
        } else if (hsType === 0x02) {
          // ServerHello
          const meta = parseServerHelloMeta(hsBody);
          if (meta) {
            sess.serverRandom = new Uint8Array(meta.serverRandom);
            sess.cipherSuite = meta.cipherSuite;
            sess.isTls13 = meta.isTls13;
          }
        }
      } else if (contentType === 0x17 && sess.clientEndpoint) {
        const isClient = srcEndpoint === sess.clientEndpoint;
        const plain = await decryptAppRecord(sess, isClient, header5, payload);
        if (plain && plain.length > 0) {
          decryptedChunks.push(plain);
        }
      }

      pos += 5 + recLen;
    }

    sess.buffers[srcEndpoint] = pos < buf.length ? new Uint8Array(buf.subarray(pos)) : new Uint8Array(0);
    return decryptedChunks.length > 0 ? concatBytes(...decryptedChunks) : null;
  }

  return { processTcpPayload };
}
