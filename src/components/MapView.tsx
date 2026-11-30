"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { Layers } from "lucide-react";
import type {
  AnalyzedPlace,
  IsochroneResponse,
  OriginPin,
  Place,
} from "@/lib/types";
import {
  getGoogleDarkMapLibreStyle,
  getGoogleLightMapLibreStyle,
} from "@/lib/maps/google-dark-style";
import { GoogleMapCanvas } from "@/components/GoogleMapCanvas";

interface MapViewProps {
  originA: OriginPin;
  originB: OriginPin | null;
  isochrone: IsochroneResponse | null;
  places: Array<Place | AnalyzedPlace>;
  selectedPlaceId: string | null;
  topPickId: string | null;
  activePlacementPin: "A" | "B";
  sidebarOpen: boolean;
  theme: "light" | "dark";
  onThemeChange: (next: "light" | "dark") => void;
  onMapClickPin: (lat: number, lng: number) => void;
  onSelectPlace: (placeId: string) => void;
}

type MapStyleId = "google-light" | "positron" | "google-dark";

const LIGHT_STYLE_URLS = {
  liberty: "https://tiles.openfreemap.org/styles/liberty",
  positron: "https://tiles.openfreemap.org/styles/positron",
} as const;

function isAnalyzed(p: Place | AnalyzedPlace): p is AnalyzedPlace {
  return typeof (p as AnalyzedPlace).matchScore === "number";
}

const EMPTY_FC: GeoJSON.FeatureCollection = {
  type: "FeatureCollection",
  features: [],
};

function ensureIsochroneLayers(map: maplibregl.Map, isDark: boolean) {
  if (!map.getSource("iso-a")) {
    map.addSource("iso-a", { type: "geojson", data: EMPTY_FC });
  }
  if (!map.getSource("iso-b")) {
    map.addSource("iso-b", { type: "geojson", data: EMPTY_FC });
  }
  if (!map.getSource("iso-overlap")) {
    map.addSource("iso-overlap", { type: "geojson", data: EMPTY_FC });
  }

  const colorA = isDark ? "#f28b82" : "#ea4335";
  const colorB = isDark ? "#8ab4f8" : "#1a73e8";
  const colorOverlap = isDark ? "#81c995" : "#188038";

  if (!map.getLayer("iso-a-fill")) {
    map.addLayer({
      id: "iso-a-fill",
      type: "fill",
      source: "iso-a",
      paint: { "fill-color": colorA, "fill-opacity": isDark ? 0.16 : 0.12 },
    });
  }
  if (!map.getLayer("iso-a-line")) {
    map.addLayer({
      id: "iso-a-line",
      type: "line",
      source: "iso-a",
      paint: { "line-color": colorA, "line-width": 2.2, "line-dasharray": [3, 2] },
    });
  }

  if (!map.getLayer("iso-b-fill")) {
    map.addLayer({
      id: "iso-b-fill",
      type: "fill",
      source: "iso-b",
      paint: { "fill-color": colorB, "fill-opacity": isDark ? 0.16 : 0.12 },
    });
  }
  if (!map.getLayer("iso-b-line")) {
    map.addLayer({
      id: "iso-b-line",
      type: "line",
      source: "iso-b",
      paint: { "line-color": colorB, "line-width": 2.2, "line-dasharray": [3, 2] },
    });
  }

  if (!map.getLayer("iso-overlap-fill")) {
    map.addLayer({
      id: "iso-overlap-fill",
      type: "fill",
      source: "iso-overlap",
      paint: { "fill-color": colorOverlap, "fill-opacity": isDark ? 0.25 : 0.22 },
    });
  }
  if (!map.getLayer("iso-overlap-line")) {
    map.addLayer({
      id: "iso-overlap-line",
      type: "line",
      source: "iso-overlap",
      paint: { "line-color": colorOverlap, "line-width": 3 },
    });
  }
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function MapLibreFallbackView({
  originA,
  originB,
  isochrone,
  places,
  selectedPlaceId,
  topPickId,
  activePlacementPin,
  sidebarOpen,
  theme,
  onThemeChange,
  onMapClickPin,
  onSelectPlace,
}: MapViewProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const styleReadyRef = useRef(false);
  const isochroneRef = useRef<IsochroneResponse | null>(isochrone);
  isochroneRef.current = isochrone;
  const sidebarOpenRef = useRef(sidebarOpen);
  sidebarOpenRef.current = sidebarOpen;

  const originMarkersRef = useRef<maplibregl.Marker[]>([]);
  const placeMarkersRef = useRef<maplibregl.Marker[]>([]);
  const clickCallbackRef = useRef(onMapClickPin);
  clickCallbackRef.current = onMapClickPin;

  const [mapStyle, setMapStyle] = useState<MapStyleId>(
    theme === "dark" ? "google-dark" : "google-light"
  );
  const mapStyleRef = useRef<MapStyleId>(mapStyle);
  mapStyleRef.current = mapStyle;

  const [showLayerMenu, setShowLayerMenu] = useState(false);

  const applyMapStyle = useCallback(async (map: maplibregl.Map, target: MapStyleId) => {
    styleReadyRef.current = false;
    if (target === "google-dark") {
      try {
        const darkStyle = await getGoogleDarkMapLibreStyle();
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        map.setStyle(darkStyle as any);
      } catch {
        map.setStyle("https://tiles.openfreemap.org/styles/dark");
      }
    } else if (target === "google-light") {
      try {
        const lightStyle = await getGoogleLightMapLibreStyle();
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        map.setStyle(lightStyle as any);
      } catch {
        map.setStyle(LIGHT_STYLE_URLS.liberty);
      }
    } else {
      map.setStyle(LIGHT_STYLE_URLS.positron);
    }
  }, []);

  const syncIsochroneData = useCallback(
    (map: maplibregl.Map, iso: IsochroneResponse | null, shouldFit: boolean) => {
      if (!styleReadyRef.current || !map.isStyleLoaded()) return;
      ensureIsochroneLayers(map, mapStyleRef.current === "google-dark");

      const srcA = map.getSource("iso-a") as maplibregl.GeoJSONSource | undefined;
      const srcB = map.getSource("iso-b") as maplibregl.GeoJSONSource | undefined;
      const srcOverlap = map.getSource("iso-overlap") as
        | maplibregl.GeoJSONSource
        | undefined;
      if (!srcA || !srcB || !srcOverlap) return;

      if (!iso) {
        srcA.setData(EMPTY_FC);
        srcB.setData(EMPTY_FC);
        srcOverlap.setData(EMPTY_FC);
        return;
      }

      srcA.setData({ type: "FeatureCollection", features: [iso.polygonA] });
      srcB.setData(
        iso.polygonB
          ? { type: "FeatureCollection", features: [iso.polygonB] }
          : EMPTY_FC
      );
      srcOverlap.setData(
        iso.polygonB && iso.hasOverlap
          ? { type: "FeatureCollection", features: [iso.activeZone] }
          : EMPTY_FC
      );

      if (shouldFit && iso.bbox) {
        const [minLng, minLat, maxLng, maxLat] = iso.bbox;
        if (maxLng > minLng && maxLat > minLat) {
          map.fitBounds(
            [
              [minLng, minLat],
              [maxLng, maxLat],
            ],
            {
              padding: {
                top: 90,
                bottom: 110,
                left: sidebarOpenRef.current ? 440 : 70,
                right: 80,
              },
              duration: 600,
              maxZoom: 14.8,
            }
          );
        }
      }
    },
    []
  );

  // Initialize MapLibre once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: LIGHT_STYLE_URLS.liberty,
      center: [originA.lng, originA.lat],
      zoom: 13.6,
      attributionControl: false,
    });

    map.addControl(
      new maplibregl.NavigationControl({ showCompass: true }),
      "bottom-right"
    );
    map.addControl(
      new maplibregl.AttributionControl({ compact: true }),
      "bottom-right"
    );

    map.on("load", () => {
      styleReadyRef.current = true;
      ensureIsochroneLayers(map, mapStyleRef.current === "google-dark");
      syncIsochroneData(map, isochroneRef.current, true);
      if (
        mapStyleRef.current === "google-dark" ||
        mapStyleRef.current === "google-light"
      ) {
        applyMapStyle(map, mapStyleRef.current);
      }
    });

    map.on("style.load", () => {
      styleReadyRef.current = true;
      ensureIsochroneLayers(map, mapStyleRef.current === "google-dark");
      syncIsochroneData(map, isochroneRef.current, false);
    });

    map.on("click", (e) => {
      clickCallbackRef.current(
        Number(e.lngLat.lat.toFixed(5)),
        Number(e.lngLat.lng.toFixed(5))
      );
    });

    mapRef.current = map;
    return () => {
      styleReadyRef.current = false;
      map.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [syncIsochroneData, applyMapStyle]);

  // Sync style when global theme changes
  useEffect(() => {
    const desired: MapStyleId =
      theme === "dark"
        ? "google-dark"
        : mapStyle === "google-dark"
          ? "google-light"
          : mapStyle;
    if (desired !== mapStyle) {
      setMapStyle(desired);
      mapStyleRef.current = desired;
      const map = mapRef.current;
      if (map) {
        applyMapStyle(map, desired);
      }
    }
  }, [theme, mapStyle, applyMapStyle]);

  const selectStyle = (next: MapStyleId) => {
    setMapStyle(next);
    mapStyleRef.current = next;
    setShowLayerMenu(false);
    onThemeChange(next === "google-dark" ? "dark" : "light");
    const map = mapRef.current;
    if (map) {
      applyMapStyle(map, next);
    }
  };

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (styleReadyRef.current && map.isStyleLoaded()) {
      syncIsochroneData(map, isochrone, true);
    }
  }, [isochrone, syncIsochroneData]);

  // Origin A & B pins
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    originMarkersRef.current.forEach((m) => m.remove());
    originMarkersRef.current = [];

    const isDark = mapStyle === "google-dark";
    const pillClasses = isDark
      ? "bg-[#202124]/95 text-[#e8eaed] border-[#3c4043]"
      : "bg-white/95 text-[#202124] border-slate-200";

    const addOriginMarker = (pin: OriginPin, fill: string, stroke: string) => {
      const el = document.createElement("div");
      el.className = "pointer-events-none select-none flex flex-col items-center";
      el.style.zIndex = "28";
      el.innerHTML = `
        <div class="relative flex flex-col items-center">
          <svg width="32" height="40" viewBox="0 0 32 40" fill="none" style="filter: drop-shadow(0 3px 6px rgba(0,0,0,0.42));">
            <path d="M16 1C7.716 1 1 7.716 1 16C1 26.8 16 39 16 39C16 39 31 26.8 31 16C31 7.716 24.284 1 16 1Z" fill="${fill}" stroke="${stroke}" stroke-width="2"/>
            <circle cx="16" cy="15.5" r="8.5" fill="white"/>
          </svg>
          <span style="position:absolute;top:7px;font-size:11px;font-weight:800;color:${fill};">${pin.id}</span>
          <div class="mt-0.5 rounded-full px-2 py-0.5 text-[10px] font-semibold shadow border whitespace-nowrap ${pillClasses}">
            ${escapeHtml(pin.label)}
          </div>
        </div>
      `;
      const marker = new maplibregl.Marker({ element: el, anchor: "bottom" })
        .setLngLat([pin.lng, pin.lat])
        .addTo(map);
      originMarkersRef.current.push(marker);
    };

    addOriginMarker(originA, "#ea4335", "#b31412");
    if (originB) {
      addOriginMarker(originB, "#1a73e8", "#174ea6");
    }
  }, [originA, originB, mapStyle]);

  // Venue pins
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    placeMarkersRef.current.forEach((m) => m.remove());
    placeMarkersRef.current = [];

    const isDark = mapStyle === "google-dark";
    const haloClass = isDark
      ? "map-label-halo-dark text-[#e8eaed]"
      : "map-label-halo text-[#202124]";

    for (const place of places) {
      const analyzed = isAnalyzed(place);
      const score = analyzed ? place.matchScore : null;
      const isSelected = place.id === selectedPlaceId;
      const isTop = place.id === topPickId;

      const pinBg = isSelected
        ? "#1a73e8"
        : score == null
          ? "#5f6368"
          : score >= 85
            ? "#188038"
            : score >= 70
              ? "#e37400"
              : "#5f6368";

      const el = document.createElement("button");
      el.type = "button";
      el.title = `${place.name}${score != null ? ` (${score}% match)` : ""}`;
      el.style.cursor = "pointer";
      el.style.zIndex = isSelected ? "45" : isTop ? "35" : "18";

      const shortName =
        place.name.length > 22 ? place.name.slice(0, 20) + "…" : place.name;

      el.innerHTML = `
        <div class="group flex items-center gap-1.5" style="transform: scale(${isSelected ? 1.15 : isTop ? 1.06 : 1}); transition: transform 140ms ease;">
          <div style="
            background:${pinBg};
            border: 2px solid ${isDark ? "#202124" : "#ffffff"};
            box-shadow: ${isSelected ? "0 0 0 4px rgba(138,180,248,0.45), 0 4px 12px rgba(0,0,0,0.45)" : "0 2px 6px rgba(0,0,0,0.4)"};
          " class="flex h-7 min-w-[28px] items-center justify-center rounded-full px-1.5 text-[11px] font-bold text-white">
            ${score != null ? score : "•"}
          </div>
          <span class="${haloClass} hidden sm:inline text-[11px] font-semibold tracking-tight whitespace-nowrap">
            ${escapeHtml(shortName)}
          </span>
        </div>
      `;

      el.addEventListener("click", (ev) => {
        ev.stopPropagation();
        onSelectPlace(place.id);
      });

      const marker = new maplibregl.Marker({ element: el, anchor: "left", offset: [-14, 0] })
        .setLngLat([place.lng, place.lat])
        .addTo(map);

      placeMarkersRef.current.push(marker);
    }
  }, [places, selectedPlaceId, topPickId, mapStyle, onSelectPlace]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !selectedPlaceId) return;
    const found = places.find((p) => p.id === selectedPlaceId);
    if (found) {
      map.easeTo({
        center: [found.lng, found.lat],
        padding: { left: sidebarOpenRef.current ? 420 : 0, top: 60, right: 40, bottom: 60 },
        duration: 450,
      });
    }
  }, [selectedPlaceId, places]);

  return (
    <div className="relative h-full w-full">
      <div ref={containerRef} className="h-full w-full" />

      <div
        className="pointer-events-none absolute bottom-5 z-20 flex items-end gap-2.5 transition-all duration-300"
        style={{ left: sidebarOpen ? "426px" : "18px" }}
      >
        <div className="pointer-events-auto relative">
          {showLayerMenu && (
            <div className="gmaps-shadow-lg mb-2 flex gap-1.5 rounded-xl border border-slate-200 bg-white p-1.5 dark:border-[#3c4043] dark:bg-[#202124]">
              {(
                [
                  { id: "google-light", label: "Default", swatch: "border-blue-300 bg-[#ceead6]" },
                  { id: "google-dark", label: "Dark", swatch: "border-slate-600 bg-[#242f3e]" },
                  { id: "positron", label: "Clean", swatch: "border-slate-300 bg-slate-100" },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => selectStyle(item.id)}
                  className={`flex flex-col items-center rounded-lg px-2.5 py-1.5 text-[11px] font-medium transition ${
                    mapStyle === item.id
                      ? "bg-[#e8f0fe] text-[#1a73e8] ring-1 ring-[#1a73e8] dark:bg-[#8ab4f8]/20 dark:text-[#8ab4f8] dark:ring-[#8ab4f8]"
                      : "text-[#3c4043] hover:bg-slate-100 dark:text-[#bdc1c6] dark:hover:bg-[#303134]"
                  }`}
                >
                  <span className={`mb-1 h-6 w-9 rounded border ${item.swatch}`} />
                  {item.label}
                </button>
              ))}
            </div>
          )}

          <button
            type="button"
            onClick={() => setShowLayerMenu((v) => !v)}
            className="gmaps-shadow flex h-14 w-14 flex-col items-center justify-center rounded-xl border-2 border-white bg-[#e8f0fe] text-[#202124] transition hover:brightness-95 dark:border-[#3c4043] dark:bg-[#28292c] dark:text-[#e8eaed]"
            title="Map Layers"
          >
            <Layers className="h-4.5 w-4.5 text-[#1a73e8] dark:text-[#8ab4f8]" />
            <span className="mt-0.5 text-[10px] font-semibold">Layers</span>
          </button>
        </div>

        <div className="gmaps-shadow hidden items-center gap-3 rounded-xl border border-slate-200/80 bg-white/95 px-3 py-2 text-[11px] text-[#3c4043] backdrop-blur-md dark:border-[#3c4043] dark:bg-[#202124]/95 dark:text-[#bdc1c6] md:flex">
          <span>
            Click map to move{" "}
            <strong
              className={
                activePlacementPin === "A"
                  ? "text-[#d93025] dark:text-[#f28b82]"
                  : "text-[#1a73e8] dark:text-[#8ab4f8]"
              }
            >
              Pin {activePlacementPin}
            </strong>
          </span>
          {isochrone && (
            <>
              <span className="h-3 w-px bg-slate-300 dark:bg-[#3c4043]" />
              <span className="flex items-center gap-1">
                <span className="h-2.5 w-2.5 rounded-full bg-[#ea4335] dark:bg-[#f28b82]" />
                A ({originA.minutes}m)
              </span>
              {originB && (
                <>
                  <span className="flex items-center gap-1">
                    <span className="h-2.5 w-2.5 rounded-full bg-[#1a73e8] dark:bg-[#8ab4f8]" />
                    B ({originB.minutes}m)
                  </span>
                  <span className="flex items-center gap-1 font-semibold text-[#188038] dark:text-[#81c995]">
                    <span className="h-2.5 w-2.5 rounded-full bg-[#188038] dark:bg-[#81c995]" />
                    {isochrone.hasOverlap ? "Fair Overlap" : "No Overlap"}
                  </span>
                </>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * Automatically uses native Google Maps JS API (free up to 10K loads/mo) when
 * NEXT_PUBLIC_GOOGLE_MAPS_API_KEY is configured, and gracefully falls back to
 * MapLibre styled with the exact Google Maps Light & Dark palettes if unset or
 * unauthorized.
 */
export function MapView(props: MapViewProps) {
  const googleMapsJsKey = (
    process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY || ""
  ).trim();
  const [googleFailed, setGoogleFailed] = useState(false);

  if (googleMapsJsKey && !googleFailed) {
    return (
      <GoogleMapCanvas
        {...props}
        apiKey={googleMapsJsKey}
        onAuthError={() => setGoogleFailed(true)}
      />
    );
  }

  return <MapLibreFallbackView {...props} />;
}
