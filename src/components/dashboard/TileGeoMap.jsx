import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

const TILE_LAYERS = {
  osm: {
    url: "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
    attribution: "&copy; OpenStreetMap contributors",
    maxZoom: 19,
  },
  topo: {
    url: "https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png",
    attribution: "&copy; OpenStreetMap contributors, SRTM | &copy; OpenTopoMap",
    maxZoom: 17,
  },
  hot: {
    url: "https://{s}.tile.openstreetmap.fr/hot/{z}/{x}/{y}.png",
    attribution: "&copy; OpenStreetMap contributors, HOT",
    maxZoom: 19,
  },
  satellite: {
    url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
    attribution: "Tiles &copy; Esri &mdash; Source: Esri, Maxar, Earthstar Geographics",
    maxZoom: 18,
  },
};

const OVERLAY_LAYERS = [
  {
    id: "boundaries",
    url: "https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}",
    opacity: 0.9,
  },
  {
    id: "roads",
    url: "https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}",
    opacity: 0.75,
  },
];

function formatCompact(n) {
  const num = Number(n);
  if (!Number.isFinite(num)) return String(n ?? "");
  if (Math.abs(num) >= 1_000_000) return `${(num / 1_000_000).toFixed(2)}M`;
  if (Math.abs(num) >= 1_000) return `${(num / 1_000).toFixed(1)}K`;
  return Number.isInteger(num) ? String(num) : num.toFixed(2);
}

/**
 * Interactive Leaflet tile map supporting OpenStreetMap (default) and Satellite (Esri World Imagery + Borders/Roads) modes.
 */
export default function TileGeoMap({
  points = [],
  styleMode = "osm",
  vectorGeoJson = null,
  showOverlays = true,
  initialView = null,
  onViewChange,
  valKey = "",
  labelKey = "",
  zoomPaused = false,
  onSelectFilter,
}) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const tileLayerRef = useRef(null);
  const vectorLayerRef = useRef(null);
  const overlayLayersRef = useRef([]);
  const markersLayerRef = useRef(null);
  const onSelectFilterRef = useRef(onSelectFilter);
  const onViewChangeRef = useRef(onViewChange);
  const initialViewRef = useRef(initialView);
  const lastFittedSigRef = useRef("");
  const userInteractedRef = useRef(Boolean(initialView));

  onSelectFilterRef.current = onSelectFilter;
  onViewChangeRef.current = onViewChange;

  // Initialize Leaflet map once
  useEffect(() => {
    const el = containerRef.current;
    if (!el || mapRef.current) return;

    const iv = initialViewRef.current;
    const map = L.map(el, {
      center: iv ? [iv.lat, iv.lon] : [22.5, 78.9],
      zoom: iv?.zoom || 4,
      zoomControl: true,
      scrollWheelZoom: !zoomPaused,
      attributionControl: true,
    });
    map.attributionControl?.setPrefix(false);

    // Track manual pan/zoom so parent re-renders never reset the user's viewport
    map.on("dragstart zoomstart", () => {
      userInteractedRef.current = true;
    });
    map.on("moveend zoomend", () => {
      const c = map.getCenter();
      onViewChangeRef.current?.({ lat: c.lat, lon: c.lng, zoom: map.getZoom() });
    });

    const markersLayer = L.layerGroup().addTo(map);
    mapRef.current = map;
    markersLayerRef.current = markersLayer;

    const ro = new ResizeObserver(() => {
      map.invalidateSize({ animate: false });
    });
    ro.observe(el);

    return () => {
      ro.disconnect();
      map.remove();
      mapRef.current = null;
      tileLayerRef.current = null;
      vectorLayerRef.current = null;
      overlayLayersRef.current = [];
      markersLayerRef.current = null;
      lastFittedSigRef.current = "";
      userInteractedRef.current = false;
    };
  }, []);

  // Toggle scrollWheelZoom when zoomPaused changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (zoomPaused) {
      map.scrollWheelZoom.disable();
    } else {
      map.scrollWheelZoom.enable();
    }
  }, [zoomPaused]);

  // Swap base tile layer, vector GeoJSON layer, and borders/roads overlays
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current);
      tileLayerRef.current = null;
    }
    if (vectorLayerRef.current) {
      map.removeLayer(vectorLayerRef.current);
      vectorLayerRef.current = null;
    }
    overlayLayersRef.current.forEach((l) => map.removeLayer(l));
    overlayLayersRef.current = [];

    if (styleMode === "vector") {
      if (vectorGeoJson) {
        vectorLayerRef.current = L.geoJSON(vectorGeoJson, {
          style: () => ({
            fillColor: "#141c2f",
            fillOpacity: 1,
            color: "#334155",
            weight: 1,
          }),
          onEachFeature: (_, layer) => {
            layer.on({
              mouseover: (e) => {
                e.target.setStyle({ fillColor: "#1e293b", color: "#475569", weight: 1.2 });
              },
              mouseout: (e) => {
                vectorLayerRef.current?.resetStyle(e.target);
              },
            });
          },
        }).addTo(map);
      }
      markersLayerRef.current?.eachLayer((m) => m.bringToFront?.());
      return;
    }

    const cfg = TILE_LAYERS[styleMode] || TILE_LAYERS.osm;
    const baseLayer = L.tileLayer(cfg.url, {
      attribution: cfg.attribution,
      maxZoom: cfg.maxZoom,
      crossOrigin: "anonymous",
    }).addTo(map);
    tileLayerRef.current = baseLayer;

    if (styleMode === "satellite" && showOverlays) {
      overlayLayersRef.current = OVERLAY_LAYERS.map((ov) =>
        L.tileLayer(ov.url, {
          maxZoom: 18,
          opacity: ov.opacity,
          crossOrigin: "anonymous",
        }).addTo(map)
      );
    }

    // Keep circle markers above tile layers
    markersLayerRef.current?.eachLayer((m) => m.bringToFront?.());
  }, [styleMode, showOverlays, vectorGeoJson]);

  // Render markers; only auto-fit bounds when point coordinates actually change
  useEffect(() => {
    const map = mapRef.current;
    const markersLayer = markersLayerRef.current;
    if (!map || !markersLayer) return;

    markersLayer.clearLayers();
    if (!points.length) return;

    const maxVal = Math.max(1, ...points.map((p) => p.val));
    const latLngs = [];

    points.forEach((p) => {
      latLngs.push([p.lat, p.lon]);
      const radius = Math.max(5, Math.min(16, 5 + ((Number(p.val) || 0) / maxVal) * 11));
      const marker = L.circleMarker([p.lat, p.lon], {
        radius,
        color: "#38bdf8",
        weight: 1.5,
        fillColor: "#0ea5e9",
        fillOpacity: 0.75,
      });

      const tooltipHtml = `${
        p.label ? `<b>${p.label}</b><br/>` : ""
      }Lat: ${p.lat.toFixed(4)}, Lon: ${p.lon.toFixed(4)}${
        valKey ? `<br/>${valKey}: ${formatCompact(p.val)}` : ""
      }`;
      marker.bindTooltip(tooltipHtml, {
        direction: "top",
        offset: [0, -radius],
        opacity: 0.95,
      });

      marker.on("click", () => {
        if (onSelectFilterRef.current && labelKey && p.label) {
          onSelectFilterRef.current(labelKey, p.label);
        }
      });
      marker.addTo(markersLayer);
    });

    const sig = points.map((p) => `${p.lat.toFixed(4)},${p.lon.toFixed(4)}`).join("|");
    if (sig !== lastFittedSigRef.current) {
      lastFittedSigRef.current = sig;
      if (!userInteractedRef.current) {
        if (latLngs.length === 1) {
          map.setView(latLngs[0], 11, { animate: false });
        } else {
          const bounds = L.latLngBounds(latLngs);
          if (bounds.isValid()) {
            map.fitBounds(bounds, { padding: [24, 24], maxZoom: 13, animate: false });
          }
        }
      }
    }
  }, [points, valKey, labelKey]);

  return (
    <div
      ref={containerRef}
      className="w-full h-full min-h-[160px] rounded-lg overflow-hidden bg-[#0b1120] z-0"
    />
  );
}
