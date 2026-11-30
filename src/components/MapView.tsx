"use client";

import React, { useEffect, useRef } from "react";
import maplibregl from "maplibre-gl";
import type {
  AnalyzedPlace,
  IsochroneResponse,
  OriginPin,
  Place,
} from "@/lib/types";

interface MapViewProps {
  originA: OriginPin;
  originB: OriginPin | null;
  isochrone: IsochroneResponse | null;
  places: Array<Place | AnalyzedPlace>;
  selectedPlaceId: string | null;
  topPickId: string | null;
  activePlacementPin: "A" | "B";
  onMapClickPin: (lat: number, lng: number) => void;
  onSelectPlace: (placeId: string) => void;
}

const DARK_RASTER_STYLE: maplibregl.StyleSpecification = {
  version: 8,
  sources: {
    cartoDark: {
      type: "raster",
      tiles: [
        "https://a.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}@2x.png",
        "https://b.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}@2x.png",
        "https://c.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}@2x.png",
      ],
      tileSize: 256,
      attribution:
        "&copy; OpenStreetMap contributors &copy; CARTO · Isochrones via Valhalla",
    },
  },
  layers: [
    {
      id: "carto-dark-layer",
      type: "raster",
      source: "cartoDark",
      minzoom: 0,
      maxzoom: 19,
    },
  ],
};

function isAnalyzed(p: Place | AnalyzedPlace): p is AnalyzedPlace {
  return typeof (p as AnalyzedPlace).matchScore === "number";
}

export function MapView({
  originA,
  originB,
  isochrone,
  places,
  selectedPlaceId,
  topPickId,
  activePlacementPin,
  onMapClickPin,
  onSelectPlace,
}: MapViewProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const loadedRef = useRef(false);
  const originMarkersRef = useRef<maplibregl.Marker[]>([]);
  const placeMarkersRef = useRef<maplibregl.Marker[]>([]);
  const clickCallbackRef = useRef(onMapClickPin);
  clickCallbackRef.current = onMapClickPin;

  // Initialize MapLibre instance once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: DARK_RASTER_STYLE,
      center: [originA.lng, originA.lat],
      zoom: 13.2,
      attributionControl: false,
    });

    map.addControl(
      new maplibregl.NavigationControl({ showCompass: false }),
      "top-right"
    );
    map.addControl(
      new maplibregl.AttributionControl({ compact: true }),
      "bottom-left"
    );

    map.on("load", () => {
      loadedRef.current = true;

      const emptyFc = { type: "FeatureCollection" as const, features: [] };

      map.addSource("iso-a", { type: "geojson", data: emptyFc });
      map.addSource("iso-b", { type: "geojson", data: emptyFc });
      map.addSource("iso-overlap", { type: "geojson", data: emptyFc });

      // Origin A Isochrone (warm ember orange)
      map.addLayer({
        id: "iso-a-fill",
        type: "fill",
        source: "iso-a",
        paint: {
          "fill-color": "#f97316",
          "fill-opacity": 0.14,
        },
      });
      map.addLayer({
        id: "iso-a-line",
        type: "line",
        source: "iso-a",
        paint: {
          "line-color": "#fb923c",
          "line-width": 2,
          "line-dasharray": [3, 2],
        },
      });

      // Origin B Isochrone (cyan)
      map.addLayer({
        id: "iso-b-fill",
        type: "fill",
        source: "iso-b",
        paint: {
          "fill-color": "#06b6d4",
          "fill-opacity": 0.14,
        },
      });
      map.addLayer({
        id: "iso-b-line",
        type: "line",
        source: "iso-b",
        paint: {
          "line-color": "#22d3ee",
          "line-width": 2,
          "line-dasharray": [3, 2],
        },
      });

      // Overlap Highlight Zone (vibrant emerald)
      map.addLayer({
        id: "iso-overlap-fill",
        type: "fill",
        source: "iso-overlap",
        paint: {
          "fill-color": "#10b981",
          "fill-opacity": 0.24,
        },
      });
      map.addLayer({
        id: "iso-overlap-line",
        type: "line",
        source: "iso-overlap",
        paint: {
          "line-color": "#34d399",
          "line-width": 2.5,
        },
      });
    });

    map.on("click", (e) => {
      clickCallbackRef.current(
        Number(e.lngLat.lat.toFixed(5)),
        Number(e.lngLat.lng.toFixed(5))
      );
    });

    mapRef.current = map;
    return () => {
      loadedRef.current = false;
      map.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Update Isochrone GeoJSON layers + fit bounds
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const applyLayers = () => {
      const srcA = map.getSource("iso-a") as maplibregl.GeoJSONSource | undefined;
      const srcB = map.getSource("iso-b") as maplibregl.GeoJSONSource | undefined;
      const srcOverlap = map.getSource("iso-overlap") as
        | maplibregl.GeoJSONSource
        | undefined;
      if (!srcA || !srcB || !srcOverlap) return;

      const emptyFc = { type: "FeatureCollection" as const, features: [] };

      if (!isochrone) {
        srcA.setData(emptyFc);
        srcB.setData(emptyFc);
        srcOverlap.setData(emptyFc);
        return;
      }

      srcA.setData({
        type: "FeatureCollection",
        features: [isochrone.polygonA],
      });

      srcB.setData(
        isochrone.polygonB
          ? { type: "FeatureCollection", features: [isochrone.polygonB] }
          : emptyFc
      );

      srcOverlap.setData(
        isochrone.polygonB && isochrone.hasOverlap
          ? { type: "FeatureCollection", features: [isochrone.activeZone] }
          : emptyFc
      );

      if (isochrone.bbox) {
        map.fitBounds(
          [
            [isochrone.bbox[0], isochrone.bbox[1]],
            [isochrone.bbox[2], isochrone.bbox[3]],
          ],
          { padding: { top: 70, bottom: 90, left: 60, right: 80 }, duration: 650, maxZoom: 14.8 }
        );
      }
    };

    if (loadedRef.current) {
      applyLayers();
    } else {
      map.once("load", applyLayers);
    }
  }, [isochrone]);

  // Update Origin A & B markers
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    originMarkersRef.current.forEach((m) => m.remove());
    originMarkersRef.current = [];

    const addOriginMarker = (pin: OriginPin, bg: string, ring: string) => {
      const el = document.createElement("div");
      el.className = "flex flex-col items-center pointer-events-none select-none";
      el.innerHTML = `
        <div style="background:${bg};box-shadow:0 0 0 4px ${ring}, 0 6px 18px rgba(0,0,0,0.55);" class="flex h-8 w-8 items-center justify-center rounded-full text-xs font-extrabold text-slate-950">
          ${pin.id}
        </div>
        <div class="mt-1 rounded-md bg-slate-950/90 px-1.5 py-0.5 text-[10px] font-semibold text-white shadow border border-white/15 whitespace-nowrap">
          ${pin.label}
        </div>
      `;
      const marker = new maplibregl.Marker({ element: el, anchor: "center" })
        .setLngLat([pin.lng, pin.lat])
        .addTo(map);
      originMarkersRef.current.push(marker);
    };

    addOriginMarker(originA, "#fb923c", "rgba(249,115,22,0.35)");
    if (originB) {
      addOriginMarker(originB, "#22d3ee", "rgba(6,182,212,0.35)");
    }
  }, [originA, originB]);

  // Update Venue Markers
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    placeMarkersRef.current.forEach((m) => m.remove());
    placeMarkersRef.current = [];

    for (const place of places) {
      const analyzed = isAnalyzed(place);
      const score = analyzed ? place.matchScore : null;
      const isSelected = place.id === selectedPlaceId;
      const isTop = place.id === topPickId;

      const bg =
        score == null
          ? "#334155"
          : score >= 85
            ? "#10b981"
            : score >= 70
              ? "#f59e0b"
              : "#475569";

      const el = document.createElement("button");
      el.type = "button";
      el.title = `${place.name}${score != null ? ` (${score}/100)` : ""}`;
      el.style.cursor = "pointer";
      el.style.zIndex = isSelected ? "40" : isTop ? "30" : "10";
      el.innerHTML = `
        <div style="
          background:${bg};
          border: 2px solid ${isSelected ? "#ffffff" : isTop ? "#fef08a" : "rgba(15,23,42,0.9)"};
          transform: scale(${isSelected ? 1.2 : isTop ? 1.1 : 1});
          box-shadow: ${isSelected ? "0 0 0 5px rgba(249,115,22,0.45), 0 8px 20px rgba(0,0,0,0.6)" : "0 4px 12px rgba(0,0,0,0.5)"};
          transition: transform 140ms ease;
        " class="flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold text-slate-950">
          <span>${score != null ? score : "•"}</span>
        </div>
      `;

      el.addEventListener("click", (ev) => {
        ev.stopPropagation();
        onSelectPlace(place.id);
      });

      const marker = new maplibregl.Marker({ element: el, anchor: "center" })
        .setLngLat([place.lng, place.lat])
        .addTo(map);

      placeMarkersRef.current.push(marker);
    }
  }, [places, selectedPlaceId, topPickId, onSelectPlace]);

  // Smooth pan to selected venue
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !selectedPlaceId) return;
    const found = places.find((p) => p.id === selectedPlaceId);
    if (found) {
      map.easeTo({
        center: [found.lng, found.lat],
        duration: 450,
      });
    }
  }, [selectedPlaceId, places]);

  return (
    <div className="relative h-full w-full">
      <div ref={containerRef} className="h-full w-full" />

      {/* Subtle Map Legend & Click-to-Pin Indicator */}
      <div className="pointer-events-none absolute left-4 top-4 flex flex-wrap items-center gap-2">
        <div className="rounded-xl border border-white/12 bg-[#0b101b]/90 px-3 py-1.5 text-[11px] text-slate-200 shadow-lg backdrop-blur-md">
          Click map to move{" "}
          <span
            className={`font-bold ${
              activePlacementPin === "A" ? "text-orange-400" : "text-cyan-300"
            }`}
          >
            Pin {activePlacementPin}
          </span>
        </div>
        {isochrone && (
          <div className="flex items-center gap-3 rounded-xl border border-white/12 bg-[#0b101b]/90 px-3 py-1.5 text-[11px] text-slate-300 shadow-lg backdrop-blur-md">
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-orange-400" />
              Origin A ({originA.minutes}m)
            </span>
            {originB && (
              <>
                <span className="flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-cyan-400" />
                  Origin B ({originB.minutes}m)
                </span>
                <span className="flex items-center gap-1.5 text-emerald-300">
                  <span className="h-2.5 w-2.5 rounded-full bg-emerald-400" />
                  {isochrone.hasOverlap ? "Fair Overlap" : "No Overlap"}
                </span>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
