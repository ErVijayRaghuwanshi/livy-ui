import { parseSslKeyLog, createTlsSessionManager } from "./tlsDecryptor.js";

/**
 * Pure-JS PCAP and PCAPNG binary parser used as a browser fallback when
 * DuckDB's native `wireduck` extension (which requires local `tshark`) cannot execute in WASM.
 * Emits Wireduck-compatible column names (`frame.number`, `ip.src`, `tcp.srcport`, etc.).
 */

function formatIpv4(bytes, offset) {
  return `${bytes[offset]}.${bytes[offset + 1]}.${bytes[offset + 2]}.${bytes[offset + 3]}`;
}

function formatIpv6(bytes, offset) {
  const parts = [];
  for (let i = 0; i < 16; i += 2) {
    parts.push(((bytes[offset + i] << 8) | bytes[offset + i + 1]).toString(16));
  }
  return parts.join(":");
}

function formatTcpFlags(flagsByte) {
  const names = [];
  if (flagsByte & 0x02) names.push("SYN");
  if (flagsByte & 0x10) names.push("ACK");
  if (flagsByte & 0x08) names.push("PSH");
  if (flagsByte & 0x01) names.push("FIN");
  if (flagsByte & 0x04) names.push("RST");
  if (flagsByte & 0x20) names.push("URG");
  return names.length ? names.join(",") : `0x${flagsByte.toString(16)}`;
}

function parseDnsQueryName(bytes, offset, end) {
  if (offset + 12 >= end) return null;
  const qdCount = (bytes[offset + 4] << 8) | bytes[offset + 5];
  if (qdCount < 1) return null;
  let pos = offset + 12;
  const labels = [];
  let guard = 0;
  while (pos < end && guard++ < 64) {
    const len = bytes[pos++];
    if (len === 0) break;
    if ((len & 0xc0) === 0xc0) break; // pointer
    if (pos + len > end) return null;
    let label = "";
    for (let i = 0; i < len; i++) {
      const ch = bytes[pos + i];
      label += ch >= 32 && ch <= 126 ? String.fromCharCode(ch) : ".";
    }
    labels.push(label);
    pos += len;
  }
  return labels.length ? labels.join(".") : null;
}

function inferAppProtocol(srcPort, dstPort, l4Name) {
  const ports = [srcPort, dstPort];
  if (ports.includes(53) || ports.includes(5353)) return "dns";
  if (ports.includes(443) || ports.includes(8443)) return "tls";
  if (ports.includes(80) || ports.includes(8080) || ports.includes(8000)) return "http";
  if (ports.includes(22)) return "ssh";
  if (ports.includes(123)) return "ntp";
  if (ports.includes(67) || ports.includes(68)) return "dhcp";
  if (ports.includes(25) || ports.includes(587)) return "smtp";
  if (ports.includes(3306)) return "mysql";
  if (ports.includes(5432)) return "pgsql";
  return l4Name;
}

const HTTP_METHODS = ["GET ", "POST ", "PUT ", "DELETE ", "HEAD ", "OPTIONS ", "PATCH ", "CONNECT ", "TRACE "];
const DEFAULT_MAX_MEDIA_BYTES = 50 * 1024 * 1024;
const MAX_TEXT_BODY_BYTES = 64 * 1024;

function isReassemblableBinaryType(ct) {
  if (!ct) return false;
  return (
    ct.startsWith("image/") ||
    ct.startsWith("audio/") ||
    ct.startsWith("video/") ||
    ct === "application/pdf"
  );
}

function isTextPayloadType(ct) {
  if (!ct) return false;
  return (
    ct.startsWith("text/") ||
    ct === "application/json" ||
    ct === "application/xml" ||
    ct === "application/javascript" ||
    ct === "application/xhtml+xml"
  );
}

function dechunkHttpBody(bytes) {
  const chunks = [];
  let pos = 0;
  let total = 0;
  while (pos < bytes.length) {
    let lineEnd = -1;
    for (let i = pos; i + 1 < bytes.length; i++) {
      if (bytes[i] === 13 && bytes[i + 1] === 10) {
        lineEnd = i;
        break;
      }
    }
    if (lineEnd === -1) break;
    const sizeLine = new TextDecoder().decode(bytes.subarray(pos, lineEnd)).split(";")[0].trim();
    const chunkLen = parseInt(sizeLine, 16);
    if (!Number.isFinite(chunkLen) || chunkLen < 0) break;
    pos = lineEnd + 2;
    if (chunkLen === 0) break;
    const take = Math.min(chunkLen, bytes.length - pos);
    if (take > 0) {
      chunks.push(bytes.subarray(pos, pos + take));
      total += take;
    }
    pos += chunkLen + 2; // skip \r\n after chunk
  }
  if (chunks.length === 0) return bytes;
  const out = new Uint8Array(total);
  let off = 0;
  for (const c of chunks) {
    out.set(c, off);
    off += c.length;
  }
  return out;
}

function uint8ToBase64(bytes) {
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  if (typeof btoa === "function") return btoa(binary);
  return Buffer.from(bytes).toString("base64");
}

function findHeaderEndOffset(bytes, start, end) {
  for (let i = start; i + 3 < end; i++) {
    if (bytes[i] === 13 && bytes[i + 1] === 10 && bytes[i + 2] === 13 && bytes[i + 3] === 10) {
      return i + 4;
    }
  }
  for (let i = start; i + 1 < end; i++) {
    if (bytes[i] === 10 && bytes[i + 1] === 10) {
      return i + 2;
    }
  }
  return -1;
}

function finalizeMediaStream(stream) {
  if (!stream || !stream.chunks.length) return;
  const targetLen =
    !stream.chunked && stream.contentLength && stream.contentLength > 0
      ? Math.min(stream.totalBytes, stream.contentLength)
      : stream.totalBytes;
  if (targetLen < 1) return;
  let out = new Uint8Array(targetLen);
  let pos = 0;
  for (const chunk of stream.chunks) {
    const take = Math.min(chunk.length, targetLen - pos);
    if (take <= 0) break;
    out.set(chunk.subarray(0, take), pos);
    pos += take;
  }
  if (stream.chunked) {
    out = dechunkHttpBody(out);
  }
  if (isReassemblableBinaryType(stream.contentType)) {
    if (out.length < 16) return;
    stream.row["http.media_data_url"] = `data:${stream.contentType};base64,${uint8ToBase64(out)}`;
  } else if (isTextPayloadType(stream.contentType)) {
    const bodyText = new TextDecoder("utf-8", { fatal: false }).decode(
      out.subarray(0, MAX_TEXT_BODY_BYTES)
    );
    const headerPart = stream.headerText || "";
    stream.row["http.payload"] = headerPart ? `${headerPart}\n\n${bodyText}` : bodyText;
  }
}

function parseHttpPayload(bytes, start, end) {
  const len = Math.min(end - start, 512);
  if (len < 10) return null;
  let text = "";
  for (let i = 0; i < len; i++) {
    const ch = bytes[start + i];
    if (ch === 10 || ch === 13 || ch === 9 || (ch >= 32 && ch <= 126)) {
      text += String.fromCharCode(ch);
    } else {
      text += ".";
    }
  }
  const normalized = text.replace(/\r\n/g, "\n").trim();
  const isReq = HTTP_METHODS.some((m) => normalized.startsWith(m));
  const isResp = normalized.startsWith("HTTP/1.") || normalized.startsWith("HTTP/2");
  if (!isReq && !isResp) return null;

  const lines = normalized.split("\n");
  const firstLine = lines[0] || "";
  let method = null;
  let uri = null;
  let host = null;
  let responseCode = null;
  let contentType = null;
  let contentLength = null;
  let chunked = false;

  if (isReq) {
    const parts = firstLine.split(" ");
    method = parts[0] || null;
    uri = parts[1] || null;
  } else if (isResp) {
    const parts = firstLine.split(" ");
    const code = Number(parts[1]);
    if (Number.isInteger(code) && code >= 100 && code <= 599) {
      responseCode = code;
    }
  }

  const headerLines = [firstLine];
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i];
    if (line === "") break;
    headerLines.push(line);
    const lower = line.toLowerCase();
    if (lower.startsWith("host:")) {
      host = line.slice(5).trim() || null;
    } else if (lower.startsWith("content-type:")) {
      contentType = line.slice(13).split(";")[0].trim().toLowerCase() || null;
    } else if (lower.startsWith("content-length:")) {
      const parsedLen = Number(line.slice(15).trim());
      if (Number.isFinite(parsedLen) && parsedLen >= 0) contentLength = parsedLen;
    } else if (lower.startsWith("transfer-encoding:") && lower.includes("chunked")) {
      chunked = true;
    }
  }

  return {
    method,
    uri,
    host,
    responseCode,
    contentType,
    contentLength,
    chunked,
    headerText: headerLines.join("\n"),
    payload: normalized.slice(0, 500),
  };
}

async function decodePacket(bytes, linkType, frameNumber, timeEpoch, origLen, capLen, streamTracker = null, tlsManager = null, maxMediaBytes = DEFAULT_MAX_MEDIA_BYTES) {
  const row = {
    "frame.number": frameNumber,
    "frame.time_epoch": Number(timeEpoch.toFixed(6)),
    "frame.time": new Date(timeEpoch * 1000).toISOString(),
    "frame.len": origLen,
    "frame.cap_len": capLen,
    "frame.protocols": "eth",
    "ip.src": null,
    "ip.dst": null,
    "ip.proto": null,
    "ip.ttl": null,
    "tcp.srcport": null,
    "tcp.dstport": null,
    "tcp.len": null,
    "tcp.flags": null,
    "udp.srcport": null,
    "udp.dstport": null,
    "udp.length": null,
    "dns.qry.name": null,
    "http.request.method": null,
    "http.request.uri": null,
    "http.host": null,
    "http.response.code": null,
    "http.content_type": null,
    "http.media_data_url": null,
    "http.payload": null,
    "tls.decrypted": false,
  };

  let offset = 0;
  let etherType = null;
  const protos = [];

  if (linkType === 1) {
    // Ethernet
    protos.push("eth");
    if (bytes.length < 14) {
      row["frame.protocols"] = protos.join(":");
      return row;
    }
    etherType = (bytes[12] << 8) | bytes[13];
    offset = 14;
    while ((etherType === 0x8100 || etherType === 0x88a8) && offset + 4 <= bytes.length) {
      protos.push("vlan");
      etherType = (bytes[offset + 2] << 8) | bytes[offset + 3];
      offset += 4;
    }
  } else if (linkType === 101 || linkType === 12) {
    // Raw IP
    const ver = bytes.length > 0 ? bytes[0] >> 4 : 0;
    etherType = ver === 6 ? 0x86dd : 0x0800;
  } else if (linkType === 113) {
    // Linux cooked capture (SLL)
    protos.push("sll");
    if (bytes.length < 16) {
      row["frame.protocols"] = protos.join(":");
      return row;
    }
    etherType = (bytes[14] << 8) | bytes[15];
    offset = 16;
  } else if (linkType === 0) {
    // BSD loopback
    protos.push("null");
    if (bytes.length < 4) {
      row["frame.protocols"] = protos.join(":");
      return row;
    }
    const family = bytes[0] | (bytes[1] << 8) | (bytes[2] << 16) | (bytes[3] << 24);
    etherType = family === 2 ? 0x0800 : 0x86dd;
    offset = 4;
  } else {
    row["frame.protocols"] = `dlt_${linkType}`;
    return row;
  }

  if (etherType === 0x0806) {
    protos.push("arp");
    row["frame.protocols"] = protos.join(":");
    return row;
  }

  let l4Proto = null;
  let l4Offset = 0;
  let l4End = bytes.length;

  if (etherType === 0x0800 && offset + 20 <= bytes.length) {
    protos.push("ip");
    const ihl = (bytes[offset] & 0x0f) * 4;
    const totalLen = (bytes[offset + 2] << 8) | bytes[offset + 3];
    row["ip.ttl"] = bytes[offset + 8];
    l4Proto = bytes[offset + 9];
    row["ip.proto"] = l4Proto;
    row["ip.src"] = formatIpv4(bytes, offset + 12);
    row["ip.dst"] = formatIpv4(bytes, offset + 16);
    l4Offset = offset + Math.max(20, ihl);
    l4End = Math.min(bytes.length, offset + totalLen);
  } else if (etherType === 0x86dd && offset + 40 <= bytes.length) {
    protos.push("ipv6");
    const payloadLen = (bytes[offset + 4] << 8) | bytes[offset + 5];
    l4Proto = bytes[offset + 6];
    row["ip.proto"] = l4Proto;
    row["ip.ttl"] = bytes[offset + 7];
    row["ip.src"] = formatIpv6(bytes, offset + 8);
    row["ip.dst"] = formatIpv6(bytes, offset + 24);
    l4Offset = offset + 40;
    l4End = Math.min(bytes.length, l4Offset + payloadLen);
  } else {
    row["frame.protocols"] = protos.join(":") || "unknown";
    return row;
  }

  if (l4Proto === 6 && l4Offset + 20 <= l4End) {
    protos.push("tcp");
    const srcPort = (bytes[l4Offset] << 8) | bytes[l4Offset + 1];
    const dstPort = (bytes[l4Offset + 2] << 8) | bytes[l4Offset + 3];
    const dataOffset = ((bytes[l4Offset + 12] >> 4) & 0x0f) * 4;
    const flags = bytes[l4Offset + 13];
    const tcpPayloadLen = Math.max(0, l4End - (l4Offset + Math.max(20, dataOffset)));
    row["tcp.srcport"] = srcPort;
    row["tcp.dstport"] = dstPort;
    row["tcp.len"] = tcpPayloadLen;
    row["tcp.flags"] = formatTcpFlags(flags);

    const app = inferAppProtocol(srcPort, dstPort, null);
    if (app) protos.push(app);
    const payloadStart = l4Offset + Math.max(20, dataOffset);
    if (app === "dns" && tcpPayloadLen > 14) {
      row["dns.qry.name"] = parseDnsQueryName(bytes, payloadStart + 2, l4End);
    } else if (tcpPayloadLen > 0) {
      let effBytes = bytes;
      let effStart = payloadStart;
      let effEnd = l4End;

      if (tlsManager && row["ip.src"] && row["ip.dst"]) {
        const decrypted = await tlsManager.processTcpPayload(
          row["ip.src"],
          srcPort,
          row["ip.dst"],
          dstPort,
          bytes.subarray(payloadStart, l4End)
        );
        if (decrypted && decrypted.length > 0) {
          row["tls.decrypted"] = true;
          effBytes = decrypted;
          effStart = 0;
          effEnd = decrypted.length;
        }
      }

      const httpInfo = parseHttpPayload(effBytes, effStart, effEnd);
      const streamKey = streamTracker && row["ip.src"] && row["ip.dst"]
        ? `${row["ip.src"]}:${srcPort}->${row["ip.dst"]}:${dstPort}`
        : null;
      if (httpInfo) {
        if (!protos.includes("http")) protos.push("http");
        row["http.request.method"] = httpInfo.method;
        row["http.request.uri"] = httpInfo.uri;
        row["http.host"] = httpInfo.host;
        row["http.response.code"] = httpInfo.responseCode;
        row["http.content_type"] = httpInfo.contentType;
        row["http.payload"] = httpInfo.payload;
        if (
          streamKey &&
          httpInfo.responseCode &&
          (isReassemblableBinaryType(httpInfo.contentType) || isTextPayloadType(httpInfo.contentType))
        ) {
          if (streamTracker.has(streamKey)) {
            finalizeMediaStream(streamTracker.get(streamKey));
            streamTracker.delete(streamKey);
          }
          const bodyStart = findHeaderEndOffset(effBytes, effStart, effEnd);
          if (bodyStart !== -1 && bodyStart <= effEnd) {
            const firstChunk = effBytes.subarray(bodyStart, effEnd);
            const stream = {
              row,
              contentType: httpInfo.contentType,
              contentLength: httpInfo.contentLength,
              chunked: httpInfo.chunked,
              headerText: httpInfo.headerText,
              chunks: firstChunk.length ? [new Uint8Array(firstChunk)] : [],
              totalBytes: firstChunk.length,
            };
            if (
              (!httpInfo.chunked && httpInfo.contentLength && stream.totalBytes >= httpInfo.contentLength) ||
              (flags & 0x05)
            ) {
              finalizeMediaStream(stream);
            } else {
              streamTracker.set(streamKey, stream);
            }
          }
        }
      } else if (streamKey && streamTracker.has(streamKey)) {
        const stream = streamTracker.get(streamKey);
        const chunk = effBytes.subarray(effStart, effEnd);
        if (stream.totalBytes < maxMediaBytes && chunk.length > 0) {
          stream.chunks.push(new Uint8Array(chunk));
          stream.totalBytes += chunk.length;
        }
        if (
          stream.totalBytes >= maxMediaBytes ||
          (!stream.chunked && stream.contentLength && stream.totalBytes >= stream.contentLength) ||
          (flags & 0x05)
        ) {
          finalizeMediaStream(stream);
          streamTracker.delete(streamKey);
        }
      }
    }
  } else if (l4Proto === 17 && l4Offset + 8 <= l4End) {
    protos.push("udp");
    const srcPort = (bytes[l4Offset] << 8) | bytes[l4Offset + 1];
    const dstPort = (bytes[l4Offset + 2] << 8) | bytes[l4Offset + 3];
    const udpLen = (bytes[l4Offset + 4] << 8) | bytes[l4Offset + 5];
    row["udp.srcport"] = srcPort;
    row["udp.dstport"] = dstPort;
    row["udp.length"] = udpLen;

    const app = inferAppProtocol(srcPort, dstPort, null);
    if (app) protos.push(app);
    if (app === "dns" && l4Offset + 8 + 12 <= l4End) {
      row["dns.qry.name"] = parseDnsQueryName(bytes, l4Offset + 8, l4End);
    }
  } else if (l4Proto === 1) {
    protos.push("icmp");
  } else if (l4Proto === 58) {
    protos.push("icmpv6");
  }

  row["frame.protocols"] = protos.join(":");
  return row;
}

async function parseClassicPcap(view, bytes, littleEndian, nano, streamTracker, tlsManager, maxMediaBytes) {
  if (bytes.length < 24) throw new Error("Invalid PCAP file: header too short.");
  const linkType = view.getUint32(20, littleEndian);
  const rows = [];
  let offset = 24;
  let frameNum = 1;
  const subsecDiv = nano ? 1e9 : 1e6;

  while (offset + 16 <= bytes.length) {
    const tsSec = view.getUint32(offset, littleEndian);
    const tsSub = view.getUint32(offset + 4, littleEndian);
    const inclLen = view.getUint32(offset + 8, littleEndian);
    const origLen = view.getUint32(offset + 12, littleEndian);
    offset += 16;
    if (offset + inclLen > bytes.length) break;
    const pktBytes = bytes.subarray(offset, offset + inclLen);
    rows.push(
      await decodePacket(pktBytes, linkType, frameNum++, tsSec + tsSub / subsecDiv, origLen, inclLen, streamTracker, tlsManager, maxMediaBytes)
    );
    offset += inclLen;
  }
  return rows;
}

async function parsePcapNg(view, bytes, streamTracker, tlsManager, maxMediaBytes) {
  const rows = [];
  let offset = 0;
  let littleEndian = true;
  let frameNum = 1;
  const interfaces = [];

  while (offset + 12 <= bytes.length) {
    const blockType = view.getUint32(offset, littleEndian);
    if (blockType === 0x0a0d0d0a && offset + 12 <= bytes.length) {
      const byteOrderMagic = view.getUint32(offset + 8, true);
      littleEndian = byteOrderMagic === 0x1a2b3c4d;
    }
    const blockLen = view.getUint32(offset + 4, littleEndian);
    if (blockLen < 12 || offset + blockLen > bytes.length) break;

    if (blockType === 0x00000001 && blockLen >= 20) {
      // Interface Description Block
      const linkType = view.getUint16(offset + 8, littleEndian);
      interfaces.push({ linkType, tsRes: 1e-6 });
    } else if (blockType === 0x00000006 && blockLen >= 32) {
      // Enhanced Packet Block
      const ifaceId = view.getUint32(offset + 8, littleEndian);
      const tsHigh = view.getUint32(offset + 12, littleEndian);
      const tsLow = view.getUint32(offset + 16, littleEndian);
      const capLen = view.getUint32(offset + 20, littleEndian);
      const origLen = view.getUint32(offset + 24, littleEndian);
      const iface = interfaces[ifaceId] || { linkType: 1, tsRes: 1e-6 };
      const ts64 = tsHigh * 4294967296 + tsLow;
      const pktStart = offset + 28;
      if (pktStart + capLen <= offset + blockLen) {
        const pktBytes = bytes.subarray(pktStart, pktStart + capLen);
        rows.push(
          await decodePacket(pktBytes, iface.linkType, frameNum++, ts64 * iface.tsRes, origLen, capLen, streamTracker, tlsManager, maxMediaBytes)
        );
      }
    } else if (blockType === 0x00000003 && blockLen >= 16) {
      // Simple Packet Block
      const origLen = view.getUint32(offset + 8, littleEndian);
      const iface = interfaces[0] || { linkType: 1 };
      const capLen = Math.min(origLen, blockLen - 16);
      const pktBytes = bytes.subarray(offset + 12, offset + 12 + capLen);
      rows.push(await decodePacket(pktBytes, iface.linkType, frameNum++, 0, origLen, capLen, streamTracker, tlsManager, maxMediaBytes));
    }

    offset += blockLen;
  }
  return rows;
}

/**
 * Parses a PCAP or PCAPNG ArrayBuffer into an array of Wireduck-compatible packet records.
 * Optionally decrypts TLS 1.2 / TLS 1.3 (AES-GCM) traffic when `tlsKeyLogText` is provided.
 * @param {ArrayBuffer} buffer
 * @param {{ tlsKeyLogText?: string }} [options]
 * @returns {Promise<Array<Record<string, any>>>}
 */
export async function parsePcapBuffer(buffer, options = {}) {
  if (!buffer || buffer.byteLength < 12) {
    throw new Error("PCAP file is empty or too short.");
  }
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  const magicBE = view.getUint32(0, false);
  const streamTracker = new Map();
  const keyLogMap = options?.tlsKeyLogText ? parseSslKeyLog(options.tlsKeyLogText) : null;
  const tlsManager = keyLogMap && keyLogMap.size > 0 ? createTlsSessionManager(keyLogMap) : null;
  const parsedMax = Number(options?.maxMediaBytes);
  const maxMediaBytes =
    Number.isFinite(parsedMax) && parsedMax > 0 ? parsedMax : DEFAULT_MAX_MEDIA_BYTES;
  let rows;

  if (magicBE === 0x0a0d0d0a) {
    rows = await parsePcapNg(view, bytes, streamTracker, tlsManager, maxMediaBytes);
  } else if (magicBE === 0xa1b2c3d4) {
    rows = await parseClassicPcap(view, bytes, false, false, streamTracker, tlsManager, maxMediaBytes);
  } else if (magicBE === 0xd4c3b2a1) {
    rows = await parseClassicPcap(view, bytes, true, false, streamTracker, tlsManager, maxMediaBytes);
  } else if (magicBE === 0xa1b23c4d) {
    rows = await parseClassicPcap(view, bytes, false, true, streamTracker, tlsManager, maxMediaBytes);
  } else if (magicBE === 0x4d3cb2a1) {
    rows = await parseClassicPcap(view, bytes, true, true, streamTracker, tlsManager, maxMediaBytes);
  } else {
    throw new Error(`Unsupported PCAP magic header: 0x${magicBE.toString(16)}`);
  }

  for (const stream of streamTracker.values()) {
    finalizeMediaStream(stream);
  }
  return rows;
}
