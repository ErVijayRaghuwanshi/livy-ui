import * as echarts from "echarts/core";
import { feature } from "topojson-client";

const STORAGE_KEY = "livy-geo-maps-v1";
const IDB_NAME = "livy-geo-maps-db";
const IDB_STORE = "maps";
const IDB_VERSION = 1;

// In-memory GeoJSON cache for synchronous ECharts registration
const memoryGeoJsonCache = new Map();
const pendingIdbLoads = new Set();

/**
 * Curated opt-in map presets (lazy-loaded only when the user chooses to install them).
 */
export const OPT_IN_MAP_CATALOG = [
  {
    id: "world",
    name: "World Countries (110m)",
    description: "Lightweight global country boundaries (offline bundle, ~105 KB).",
    loader: async () => {
      const mod = await import("world-atlas/countries-110m.json");
      const topo = mod.default || mod;
      return feature(topo, topo.objects.countries);
    },
  },
];

function openGeoIDB() {
  return new Promise((resolve, reject) => {
    if (typeof window === "undefined" || !("indexedDB" in window)) {
      return reject(new Error("IndexedDB is not supported in this browser."));
    }
    const req = indexedDB.open(IDB_NAME, IDB_VERSION);
    req.onupgradeneeded = (e) => {
      const db = e.target.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE, { keyPath: "id" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function saveGeoJsonToIDB(id, geojson) {
  const db = await openGeoIDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, "readwrite");
    const store = tx.objectStore(IDB_STORE);
    const req = store.put({ id, geojson });
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

async function getGeoJsonFromIDB(id) {
  const db = await openGeoIDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, "readonly");
    const store = tx.objectStore(IDB_STORE);
    const req = store.get(id);
    req.onsuccess = () => resolve(req.result?.geojson || null);
    req.onerror = () => reject(req.error);
  });
}

async function deleteGeoJsonFromIDB(id) {
  try {
    const db = await openGeoIDB();
    return new Promise((resolve) => {
      const tx = db.transaction(IDB_STORE, "readwrite");
      const store = tx.objectStore(IDB_STORE);
      const req = store.delete(id);
      req.onsuccess = () => resolve();
      req.onerror = () => resolve();
    });
  } catch {
    // ignore cleanup errors
  }
}

function readMetaStore() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function writeMetaStore(store) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
}

/**
 * Normalizes raw GeoJSON or TopoJSON into a valid GeoJSON FeatureCollection.
 * @param {object} raw
 * @returns {object}
 */
export function normalizeToGeoJson(raw) {
  if (!raw || typeof raw !== "object") {
    throw new Error("Invalid JSON object.");
  }
  if (raw.type === "Topology" && raw.objects) {
    const firstKey = Object.keys(raw.objects)[0];
    if (!firstKey) throw new Error("TopoJSON has no objects.");
    return feature(raw, raw.objects[firstKey]);
  }
  if (raw.type === "FeatureCollection" && Array.isArray(raw.features)) {
    return raw;
  }
  if (raw.type === "Feature" && raw.geometry) {
    return { type: "FeatureCollection", features: [raw] };
  }
  throw new Error("Expected a GeoJSON FeatureCollection, Feature, or TopoJSON Topology.");
}

/**
 * Ensures a stored map is registered in ECharts.
 * Uses the in-memory cache synchronously and hydrates from IndexedDB on demand for >5 MB maps.
 * @param {string} id
 * @returns {boolean}
 */
export function getGeoJsonMap(id) {
  if (!id) return null;
  const cached = memoryGeoJsonCache.get(id);
  if (cached) return cached;
  try {
    return echarts.getMap(id)?.geoJson || null;
  } catch {
    return null;
  }
}

export function ensureMapRegistered(id) {
  if (!id) return false;
  if (echarts.getMap(id)) return true;

  const cached = memoryGeoJsonCache.get(id);
  if (cached) {
    try {
      echarts.registerMap(id, cached);
      return true;
    } catch {
      return false;
    }
  }

  // Legacy fallback: migrate any old localStorage payload if present
  const store = readMetaStore();
  const entry = store[id];
  if (entry?.geojson) {
    try {
      memoryGeoJsonCache.set(id, entry.geojson);
      echarts.registerMap(id, entry.geojson);
      saveGeoJsonToIDB(id, entry.geojson)
        .then(() => {
          const latest = readMetaStore();
          if (latest[id]?.geojson) {
            delete latest[id].geojson;
            writeMetaStore(latest);
          }
        })
        .catch(() => {});
      return true;
    } catch {
      return false;
    }
  }

  // Async hydrate from IndexedDB and trigger chart re-render once registered
  if (entry && !pendingIdbLoads.has(id)) {
    pendingIdbLoads.add(id);
    getGeoJsonFromIDB(id)
      .then((geojson) => {
        if (geojson) {
          memoryGeoJsonCache.set(id, geojson);
          echarts.registerMap(id, geojson);
          window.dispatchEvent(new CustomEvent("livy-geo-maps-changed"));
        }
      })
      .catch((err) => {
        console.warn(`[geoMapRegistry] Failed to load map "${id}" from IndexedDB:`, err);
      })
      .finally(() => {
        pendingIdbLoads.delete(id);
      });
  }

  return false;
}

/**
 * Lists all user-installed GeoJSON maps (without returning heavy geometry payloads).
 * @returns {Array<{id: string, name: string, featureCount: number, sizeKb: number, installedAt: string, source: string}>}
 */
export function listInstalledMaps() {
  const store = readMetaStore();
  return Object.values(store).map(({ id, name, featureCount, sizeKb, installedAt, source }) => ({
    id,
    name,
    featureCount: featureCount || 0,
    sizeKb: sizeKb || 0,
    installedAt: installedAt || "",
    source: source || "custom",
  }));
}

/**
 * Installs and registers a GeoJSON/TopoJSON map in IndexedDB + ECharts,
 * storing only lightweight metadata in localStorage (supports >5 MB files).
 * @param {{ id: string, name: string, data: object, source?: string, sizeBytes?: number }} params
 */
export async function installGeoJsonMap({ id, name, data, source = "upload", sizeBytes = null }) {
  const cleanId = String(id || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, "_");
  if (!cleanId) throw new Error("Map ID is required.");

  const geojson = normalizeToGeoJson(data);
  echarts.registerMap(cleanId, geojson);
  memoryGeoJsonCache.set(cleanId, geojson);

  await saveGeoJsonToIDB(cleanId, geojson);

  const approxBytes = sizeBytes ?? JSON.stringify(geojson).length;
  const store = readMetaStore();
  store[cleanId] = {
    id: cleanId,
    name: String(name || cleanId).trim(),
    featureCount: Array.isArray(geojson.features) ? geojson.features.length : 0,
    sizeKb: Math.max(1, Math.round(approxBytes / 1024)),
    installedAt: new Date().toISOString(),
    source,
  };
  writeMetaStore(store);
  window.dispatchEvent(new CustomEvent("livy-geo-maps-changed"));
  return store[cleanId];
}

/**
 * Installs a built-in opt-in preset from OPT_IN_MAP_CATALOG.
 * @param {string} presetId
 */
export async function installPresetMap(presetId) {
  const preset = OPT_IN_MAP_CATALOG.find((p) => p.id === presetId);
  if (!preset) throw new Error(`Unknown map preset: ${presetId}`);
  const geojson = await preset.loader();
  return installGeoJsonMap({
    id: preset.id,
    name: preset.name,
    data: geojson,
    source: "preset",
  });
}

/**
 * Uninstalls a GeoJSON map from IndexedDB, memory cache, and localStorage metadata.
 * @param {string} id
 */
export function removeInstalledMap(id) {
  memoryGeoJsonCache.delete(id);
  deleteGeoJsonFromIDB(id);
  const store = readMetaStore();
  if (store[id]) {
    delete store[id];
    writeMetaStore(store);
    window.dispatchEvent(new CustomEvent("livy-geo-maps-changed"));
  }
}
