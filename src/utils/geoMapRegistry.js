import * as echarts from "echarts/core";
import { feature } from "topojson-client";

const STORAGE_KEY = "livy-geo-maps-v1";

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

function readStore() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function writeStore(store) {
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
 * @param {string} id
 * @returns {boolean}
 */
export function ensureMapRegistered(id) {
  if (!id) return false;
  if (echarts.getMap(id)) return true;
  const store = readStore();
  const entry = store[id];
  if (!entry?.geojson) return false;
  try {
    echarts.registerMap(id, entry.geojson);
    return true;
  } catch {
    return false;
  }
}

/**
 * Lists all user-installed GeoJSON maps (without returning heavy geometry payloads).
 * @returns {Array<{id: string, name: string, featureCount: number, sizeKb: number, installedAt: string, source: string}>}
 */
export function listInstalledMaps() {
  const store = readStore();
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
 * Installs and registers a GeoJSON/TopoJSON map in localStorage + ECharts.
 * @param {{ id: string, name: string, data: object, source?: string }} params
 */
export function installGeoJsonMap({ id, name, data, source = "upload" }) {
  const cleanId = String(id || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, "_");
  if (!cleanId) throw new Error("Map ID is required.");

  const geojson = normalizeToGeoJson(data);
  echarts.registerMap(cleanId, geojson);

  const jsonStr = JSON.stringify(geojson);
  const store = readStore();
  store[cleanId] = {
    id: cleanId,
    name: String(name || cleanId).trim(),
    featureCount: Array.isArray(geojson.features) ? geojson.features.length : 0,
    sizeKb: Math.max(1, Math.round(jsonStr.length / 1024)),
    installedAt: new Date().toISOString(),
    source,
    geojson,
  };
  writeStore(store);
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
 * Uninstalls a GeoJSON map from localStorage.
 * @param {string} id
 */
export function removeInstalledMap(id) {
  const store = readStore();
  if (store[id]) {
    delete store[id];
    writeStore(store);
    window.dispatchEvent(new CustomEvent("livy-geo-maps-changed"));
  }
}
