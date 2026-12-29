import { useState, useEffect, useRef } from "react";
import { X, MapPin, Upload, Download, Trash2, Link2, CheckCircle2, AlertCircle } from "lucide-react";
import {
  OPT_IN_MAP_CATALOG,
  listInstalledMaps,
  installPresetMap,
  installGeoJsonMap,
  removeInstalledMap,
} from "../../utils/geoMapRegistry";

export default function GeoMapManagerModal({ isOpen, onClose, onMapSelected }) {
  const [installed, setInstalled] = useState([]);
  const [loadingId, setLoadingId] = useState(null);
  const [error, setError] = useState(null);
  const [customId, setCustomId] = useState("");
  const [customName, setCustomName] = useState("");
  const [geoUrl, setGeoUrl] = useState("");
  const fileInputRef = useRef(null);

  const refreshList = () => setInstalled(listInstalledMaps());

  useEffect(() => {
    if (!isOpen) return;
    refreshList();
    setError(null);
  }, [isOpen]);

  if (!isOpen) return null;

  const installedIds = new Set(installed.map((m) => m.id));

  const handleInstallPreset = async (presetId) => {
    setLoadingId(presetId);
    setError(null);
    try {
      const entry = await installPresetMap(presetId);
      refreshList();
      onMapSelected?.(entry.id);
    } catch (err) {
      setError(err?.message || "Failed to install map preset.");
    } finally {
      setLoadingId(null);
    }
  };

  const handleFileUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    try {
      const text = await file.text();
      const json = JSON.parse(text);
      const baseName = file.name.replace(/\.(geo|topo)?json$/i, "");
      const id = (customId.trim() || baseName).toLowerCase().replace(/[^a-z0-9_-]/g, "_");
      const entry = await installGeoJsonMap({
        id,
        name: customName.trim() || baseName,
        data: json,
        source: "upload",
        sizeBytes: file.size,
      });
      setCustomId("");
      setCustomName("");
      refreshList();
      onMapSelected?.(entry.id);
    } catch (err) {
      setError(err?.message || "Invalid GeoJSON / TopoJSON file.");
    } finally {
      e.target.value = "";
    }
  };

  const handleUrlImport = async (e) => {
    e.preventDefault();
    const url = geoUrl.trim();
    if (!url) return;
    setLoadingId("url");
    setError(null);
    try {
      const resp = await fetch(url);
      if (!resp.ok) throw new Error(`HTTP ${resp.status} fetching GeoJSON`);
      const json = await resp.json();
      const urlBase = url.split("/").pop()?.split("?")[0]?.replace(/\.(geo|topo)?json$/i, "") || "custom_map";
      const id = (customId.trim() || urlBase).toLowerCase().replace(/[^a-z0-9_-]/g, "_");
      const entry = await installGeoJsonMap({
        id,
        name: customName.trim() || urlBase,
        data: json,
        source: "url",
      });
      setGeoUrl("");
      setCustomId("");
      setCustomName("");
      refreshList();
      onMapSelected?.(entry.id);
    } catch (err) {
      setError(err?.message || "Failed to fetch GeoJSON from URL.");
    } finally {
      setLoadingId(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
      <div className="w-full max-w-xl rounded-xl border border-(--color-border) bg-(--color-bg-secondary) shadow-2xl overflow-hidden text-xs">
        <div className="flex items-center justify-between px-4 py-3 border-b border-(--color-border)">
          <div className="flex items-center gap-2">
            <MapPin size={15} className="text-(--color-accent)" />
            <h3 className="text-sm font-semibold text-(--color-text-primary)">
              GeoJSON Map Manager (Opt-In)
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-md text-(--color-text-muted) hover:text-(--color-text-primary) hover:bg-(--color-bg-tertiary) cursor-pointer"
          >
            <X size={15} />
          </button>
        </div>

        <div className="p-4 space-y-4 max-h-[75vh] overflow-y-auto">
          {error && (
            <div className="flex items-center gap-2 p-2.5 rounded-lg bg-(--color-error)/10 border border-(--color-error)/30 text-(--color-error)">
              <AlertCircle size={14} className="shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* Built-in Opt-In Catalog */}
          <div className="space-y-2">
            <div className="font-medium text-(--color-text-secondary)">
              Available Built-in Maps
            </div>
            {OPT_IN_MAP_CATALOG.map((preset) => {
              const isInstalled = installedIds.has(preset.id);
              return (
                <div
                  key={preset.id}
                  className="flex items-center justify-between gap-3 p-2.5 rounded-lg border border-(--color-border) bg-(--color-bg-primary)"
                >
                  <div>
                    <div className="font-medium text-(--color-text-primary)">{preset.name}</div>
                    <div className="text-[11px] text-(--color-text-muted)">{preset.description}</div>
                  </div>
                  {isInstalled ? (
                    <span className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-emerald-500/15 text-emerald-400 font-medium shrink-0">
                      <CheckCircle2 size={12} />
                      Installed
                    </span>
                  ) : (
                    <button
                      type="button"
                      disabled={loadingId === preset.id}
                      onClick={() => handleInstallPreset(preset.id)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-(--color-accent) text-white font-medium hover:bg-(--color-accent-hover) cursor-pointer shrink-0 disabled:opacity-50"
                    >
                      <Download size={12} />
                      {loadingId === preset.id ? "Installing…" : "Install"}
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          {/* Upload / URL Custom GeoJSON */}
          <div className="space-y-2.5 pt-2 border-t border-(--color-border)">
            <div className="font-medium text-(--color-text-secondary)">
              Install Custom GeoJSON / TopoJSON (India States, Districts, City Wards, etc.)
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                value={customId}
                onChange={(e) => setCustomId(e.target.value)}
                placeholder="Map ID (e.g. india_states)"
                className="px-2.5 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary) font-mono"
              />
              <input
                value={customName}
                onChange={(e) => setCustomName(e.target.value)}
                placeholder="Display Name (e.g. India States)"
                className="px-2.5 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary)"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,.geojson,.topojson"
                onChange={handleFileUpload}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-(--color-bg-tertiary) hover:bg-(--color-bg-elevated) text-(--color-text-primary) border border-(--color-border) cursor-pointer"
              >
                <Upload size={12} />
                Upload .geojson / .topojson
              </button>
            </div>

            <form onSubmit={handleUrlImport} className="flex items-center gap-2">
              <div className="relative flex-1">
                <Link2 size={12} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-(--color-text-muted)" />
                <input
                  value={geoUrl}
                  onChange={(e) => setGeoUrl(e.target.value)}
                  placeholder="Or paste GeoJSON / TopoJSON URL…"
                  className="w-full pl-7 pr-2.5 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary)"
                />
              </div>
              <button
                type="submit"
                disabled={loadingId === "url" || !geoUrl.trim()}
                className="px-3 py-1.5 rounded-lg bg-(--color-bg-tertiary) hover:bg-(--color-bg-elevated) text-(--color-text-primary) border border-(--color-border) cursor-pointer disabled:opacity-50"
              >
                {loadingId === "url" ? "Fetching…" : "Fetch"}
              </button>
            </form>
          </div>

          {/* Installed Maps */}
          <div className="space-y-2 pt-2 border-t border-(--color-border)">
            <div className="font-medium text-(--color-text-secondary)">
              Installed Maps ({installed.length})
            </div>
            {installed.length === 0 ? (
              <div className="p-3 rounded-lg border border-dashed border-(--color-border) text-center text-(--color-text-muted)">
                No GeoJSON maps installed yet. Install one above to render geographic boundaries.
              </div>
            ) : (
              <div className="space-y-1.5">
                {installed.map((m) => (
                  <div
                    key={m.id}
                    className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg border border-(--color-border) bg-(--color-bg-primary)"
                  >
                    <div className="min-w-0">
                      <div className="font-medium text-(--color-text-primary) truncate">
                        {m.name}{" "}
                        <span className="font-mono text-[10px] text-(--color-text-muted)">
                          ({m.id})
                        </span>
                      </div>
                      <div className="text-[10px] text-(--color-text-muted)">
                        {m.featureCount} features · {m.sizeKb} KB · {m.source}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {onMapSelected && (
                        <button
                          type="button"
                          onClick={() => {
                            onMapSelected(m.id);
                            onClose();
                          }}
                          className="px-2 py-1 rounded bg-(--color-accent)/15 text-(--color-accent) hover:bg-(--color-accent)/25 cursor-pointer"
                        >
                          Use
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          removeInstalledMap(m.id);
                          refreshList();
                        }}
                        className="p-1 rounded text-(--color-text-muted) hover:text-(--color-error) cursor-pointer"
                        title="Uninstall map"
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
