"use client";

import React, { useEffect, useRef, useState } from "react";
import { Layers } from "lucide-react";
import type {
  AnalyzedPlace,
  IsochroneResponse,
  OriginPin,
  Place,
} from "@/lib/types";

/* eslint-disable @typescript-eslint/no-explicit-any */
declare global {
  interface Window {
    google?: any;
    gm_authFailure?: () => void;
    __emberGmapsReady?: () => void;
  }
}

interface GoogleMapCanvasProps {
  apiKey: string;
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
  onAuthError: () => void;
}

let googleScriptPromise: Promise<void> | null = null;

function loadGoogleMapsScript(apiKey: string): Promise<void> {
  if (typeof window === "undefined") return Promise.reject();
  if (window.google?.maps?.importLibrary || window.google?.maps?.Map) {
    return Promise.resolve();
  }
  if (googleScriptPromise) return googleScriptPromise;

  googleScriptPromise = new Promise<void>((resolve, reject) => {
    window.__emberGmapsReady = () => {
      if (window.google?.maps?.importLibrary || window.google?.maps?.Map) {
        resolve();
      } else {
        reject(new Error("Google Maps loaded without maps namespace"));
      }
    };

    const existing = document.querySelector<HTMLScriptElement>(
      'script[data-ember-gmaps="true"]'
    );
    if (existing) {
      if (window.google?.maps?.importLibrary || window.google?.maps?.Map) {
        resolve();
      }
      return;
    }

    const script = document.createElement("script");
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(
      apiKey
    )}&v=weekly&loading=async&callback=__emberGmapsReady`;
    script.async = true;
    script.defer = true;
    script.dataset.emberGmaps = "true";
    script.onerror = () =>
      reject(new Error("Failed to load Google Maps JS API"));
    document.head.appendChild(script);
  });

  return googleScriptPromise;
}

function isAnalyzed(p: Place | AnalyzedPlace): p is AnalyzedPlace {
  return typeof (p as AnalyzedPlace).matchScore === "number";
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function createHtmlOverlay(
  maps: any,
  map: any,
  lat: number,
  lng: number,
  el: HTMLElement,
  anchor: "bottom" | "left"
) {
  class CustomOverlay extends maps.OverlayView {
    onAdd() {
      const panes = this.getPanes();
      if (panes?.overlayMouseTarget) {
        panes.overlayMouseTarget.appendChild(el);
      }
    }
    draw() {
      const proj = this.getProjection();
      if (!proj) return;
      const pos = proj.fromLatLngToDivPixel(new maps.LatLng(lat, lng));
      if (!pos) return;
      el.style.position = "absolute";
      if (anchor === "bottom") {
        el.style.left = `${pos.x}px`;
        el.style.top = `${pos.y}px`;
        el.style.transform = "translate(-50%, -100%)";
      } else {
        el.style.left = `${pos.x - 14}px`;
        el.style.top = `${pos.y}px`;
        el.style.transform = "translate(0, -50%)";
      }
    }
    onRemove() {
      if (el.parentNode) el.parentNode.removeChild(el);
    }
  }
  const ov = new CustomOverlay();
  ov.setMap(map);
  return ov;
}

/**
 * Native Google Maps JavaScript API canvas using Google's official modern
 * ColorScheme.LIGHT and ColorScheme.DARK (re-instantiating the map instance
 * seamlessly on theme switch while preserving viewport center & zoom, as
 * required by Google Maps JS API since colorScheme is init-only).
 */
export function GoogleMapCanvas({
  apiKey,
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
  onAuthError,
}: GoogleMapCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<any>(null);
  const overlaysRef = useRef<any[]>([]);
  const dataLayersRef = useRef<any[]>([]);
  const viewportRef = useRef<{ lat: number; lng: number; zoom: number }>({
    lat: originA.lat,
    lng: originA.lng,
    zoom: 14,
  });
  const clickCbRef = useRef(onMapClickPin);
  clickCbRef.current = onMapClickPin;
  const sidebarOpenRef = useRef(sidebarOpen);
  sidebarOpenRef.current = sidebarOpen;

  const [mapVersion, setMapVersion] = useState(0);
  const [mapType, setMapType] = useState<"roadmap" | "hybrid">("roadmap");
  const [showLayerMenu, setShowLayerMenu] = useState(false);

  // Initialize (or cleanly re-initialize on theme change for native ColorScheme.LIGHT / DARK)
  useEffect(() => {
    let cancelled = false;

    window.gm_authFailure = () => {
      if (!cancelled) onAuthError();
    };

    // Preserve current camera before tearing down previous instance
    if (mapRef.current) {
      const c = mapRef.current.getCenter?.();
      const z = mapRef.current.getZoom?.();
      if (c && typeof z === "number") {
        viewportRef.current = { lat: c.lat(), lng: c.lng(), zoom: z };
      }
      overlaysRef.current.forEach((ov) => ov.setMap(null));
      overlaysRef.current = [];
      dataLayersRef.current.forEach((dl) => dl.setMap(null));
      dataLayersRef.current = [];
      mapRef.current = null;
    }

    loadGoogleMapsScript(apiKey)
      .then(async () => {
        if (cancelled || !containerRef.current) return;
        let GoogleMap = window.google.maps.Map;
        let colorSchemeValue: string = theme === "dark" ? "DARK" : "LIGHT";

        if (typeof window.google.maps.importLibrary === "function") {
          const [coreLib, mapsLib] = await Promise.all([
            window.google.maps.importLibrary("core"),
            window.google.maps.importLibrary("maps"),
          ]);
          if (mapsLib?.Map) GoogleMap = mapsLib.Map;
          if (coreLib?.ColorScheme) {
            colorSchemeValue =
              theme === "dark"
                ? coreLib.ColorScheme.DARK
                : coreLib.ColorScheme.LIGHT;
          }
        }
        if (cancelled || !containerRef.current) return;

        // Clear any leftover DOM before mounting fresh map with new colorScheme
        containerRef.current.innerHTML = "";

        const map = new GoogleMap(containerRef.current, {
          center: {
            lat: viewportRef.current.lat,
            lng: viewportRef.current.lng,
          },
          zoom: viewportRef.current.zoom,
          mapTypeId: mapType,
          colorScheme: colorSchemeValue,
          disableDefaultUI: true,
          zoomControl: true,
          zoomControlOptions: {
            position: window.google.maps.ControlPosition.RIGHT_BOTTOM,
          },
          streetViewControl: true,
          streetViewControlOptions: {
            position: window.google.maps.ControlPosition.RIGHT_BOTTOM,
          },
          clickableIcons: false,
          gestureHandling: "greedy",
        });

        map.addListener("click", (e: any) => {
          if (!e?.latLng) return;
          clickCbRef.current(
            Number(e.latLng.lat().toFixed(5)),
            Number(e.latLng.lng().toFixed(5))
          );
        });

        map.addListener("idle", () => {
          const c = map.getCenter?.();
          const z = map.getZoom?.();
          if (c && typeof z === "number") {
            viewportRef.current = { lat: c.lat(), lng: c.lng(), zoom: z };
          }
        });

        mapRef.current = map;
        setMapVersion((v) => v + 1);
      })
      .catch(() => {
        if (!cancelled) onAuthError();
      });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [apiKey, theme]);

  // Dynamic roadmap <-> satellite switch without recreating map
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    map.setMapTypeId(mapType);
  }, [mapType, mapVersion]);

  // Render Valhalla GeoJSON isochrones onto Google Maps Data layers
  useEffect(() => {
    const map = mapRef.current;
    if (!mapVersion || !map || !window.google?.maps) return;
    const maps = window.google.maps;

    dataLayersRef.current.forEach((dl) => dl.setMap(null));
    dataLayersRef.current = [];

    if (!isochrone) return;

    const addPolyLayer = (
      feature: any,
      fillColor: string,
      strokeColor: string,
      fillOpacity: number,
      strokeWeight: number
    ) => {
      const dl = new maps.Data({ map });
      dl.addGeoJson(feature);
      dl.setStyle({
        fillColor,
        fillOpacity,
        strokeColor,
        strokeWeight,
        clickable: false,
      });
      dataLayersRef.current.push(dl);
    };

    const isDark = theme === "dark" || mapType === "hybrid";
    addPolyLayer(
      isochrone.polygonA,
      isDark ? "#f28b82" : "#ea4335",
      isDark ? "#f28b82" : "#ea4335",
      isDark ? 0.16 : 0.12,
      2.2
    );

    if (isochrone.polygonB) {
      addPolyLayer(
        isochrone.polygonB,
        isDark ? "#8ab4f8" : "#1a73e8",
        isDark ? "#8ab4f8" : "#1a73e8",
        isDark ? 0.16 : 0.12,
        2.2
      );
      if (isochrone.hasOverlap) {
        addPolyLayer(
          isochrone.activeZone,
          isDark ? "#81c995" : "#188038",
          isDark ? "#81c995" : "#188038",
          isDark ? 0.25 : 0.22,
          3
        );
      }
    }

    if (isochrone.bbox) {
      const [minLng, minLat, maxLng, maxLat] = isochrone.bbox;
      if (maxLng > minLng && maxLat > minLat) {
        const bounds = new maps.LatLngBounds(
          { lat: minLat, lng: minLng },
          { lat: maxLat, lng: maxLng }
        );
        map.fitBounds(bounds, {
          top: 90,
          bottom: 110,
          left: sidebarOpenRef.current ? 440 : 70,
          right: 80,
        });
      }
    }
  }, [mapVersion, isochrone, theme, mapType]);

  // Render Origin A, Origin B & Venue Markers via OverlayView
  useEffect(() => {
    const map = mapRef.current;
    if (!mapVersion || !map || !window.google?.maps) return;
    const maps = window.google.maps;

    overlaysRef.current.forEach((ov) => ov.setMap(null));
    overlaysRef.current = [];

    const isDark = theme === "dark" || mapType === "hybrid";
    const pillClasses = isDark
      ? "bg-[#202124]/95 text-[#e8eaed] border-[#3c4043]"
      : "bg-white/95 text-[#202124] border-slate-200";
    const haloClass = isDark
      ? "map-label-halo-dark text-[#e8eaed]"
      : "map-label-halo text-[#202124]";

    const addOrigin = (pin: OriginPin, fill: string, stroke: string) => {
      const el = document.createElement("div");
      el.className = "pointer-events-none select-none flex flex-col items-center";
      el.style.zIndex = "28";
      el.innerHTML = `
        <div class="relative flex flex-col items-center">
          <svg width="32" height="40" viewBox="0 0 32 40" fill="none" style="filter: drop-shadow(0 3px 6px rgba(0,0,0,0.4));">
            <path d="M16 1C7.716 1 1 7.716 1 16C1 26.8 16 39 16 39C16 39 31 26.8 31 16C31 7.716 24.284 1 16 1Z" fill="${fill}" stroke="${stroke}" stroke-width="2"/>
            <circle cx="16" cy="15.5" r="8.5" fill="white"/>
          </svg>
          <span style="position:absolute;top:7px;font-size:11px;font-weight:800;color:${fill};">${pin.id}</span>
          <div class="mt-0.5 rounded-full px-2 py-0.5 text-[10px] font-semibold shadow border whitespace-nowrap ${pillClasses}">
            ${escapeHtml(pin.label)}
          </div>
        </div>
      `;
      overlaysRef.current.push(
        createHtmlOverlay(maps, map, pin.lat, pin.lng, el, "bottom")
      );
    };

    addOrigin(originA, "#ea4335", "#b31412");
    if (originB) {
      addOrigin(originB, "#1a73e8", "#174ea6");
    }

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

      overlaysRef.current.push(
        createHtmlOverlay(maps, map, place.lat, place.lng, el, "left")
      );
    }
  }, [mapVersion, originA, originB, places, selectedPlaceId, topPickId, theme, mapType, onSelectPlace]);

  // Smooth pan to selected venue
  useEffect(() => {
    const map = mapRef.current;
    if (!mapVersion || !map || !selectedPlaceId) return;
    const found = places.find((p) => p.id === selectedPlaceId);
    if (found) {
      map.panTo({ lat: found.lat, lng: found.lng });
    }
  }, [mapVersion, selectedPlaceId, places]);

  return (
    <div className="relative h-full w-full">
      <div ref={containerRef} className="h-full w-full" />

      {/* Bottom-Left Google Maps Layers Tile Switcher */}
      <div
        className="pointer-events-none absolute bottom-5 z-20 flex items-end gap-2.5 transition-all duration-300"
        style={{ left: sidebarOpen ? "426px" : "18px" }}
      >
        <div className="pointer-events-auto relative">
          {showLayerMenu && (
            <div className="gmaps-shadow-lg mb-2 flex gap-1.5 rounded-xl border border-slate-200 bg-white p-1.5 dark:border-[#3c4043] dark:bg-[#202124]">
              <button
                type="button"
                onClick={() => {
                  setMapType("roadmap");
                  onThemeChange("light");
                  setShowLayerMenu(false);
                }}
                className={`flex flex-col items-center rounded-lg px-2.5 py-1.5 text-[11px] font-medium transition ${
                  mapType === "roadmap" && theme === "light"
                    ? "bg-[#e8f0fe] text-[#1a73e8] ring-1 ring-[#1a73e8]"
                    : "text-[#3c4043] hover:bg-slate-100 dark:text-[#bdc1c6] dark:hover:bg-[#303134]"
                }`}
              >
                <span className="mb-1 h-6 w-9 rounded border border-blue-300 bg-[#ceead6]" />
                Default
              </button>
              <button
                type="button"
                onClick={() => {
                  setMapType("roadmap");
                  onThemeChange("dark");
                  setShowLayerMenu(false);
                }}
                className={`flex flex-col items-center rounded-lg px-2.5 py-1.5 text-[11px] font-medium transition ${
                  mapType === "roadmap" && theme === "dark"
                    ? "bg-[#8ab4f8]/20 text-[#8ab4f8] ring-1 ring-[#8ab4f8]"
                    : "text-[#3c4043] hover:bg-slate-100 dark:text-[#bdc1c6] dark:hover:bg-[#303134]"
                }`}
              >
                <span className="mb-1 h-6 w-9 rounded border border-slate-600 bg-[#202124]" />
                Dark
              </button>
              <button
                type="button"
                onClick={() => {
                  setMapType("hybrid");
                  setShowLayerMenu(false);
                }}
                className={`flex flex-col items-center rounded-lg px-2.5 py-1.5 text-[11px] font-medium transition ${
                  mapType === "hybrid"
                    ? "bg-[#e8f0fe] text-[#1a73e8] ring-1 ring-[#1a73e8] dark:bg-[#8ab4f8]/20 dark:text-[#8ab4f8] dark:ring-[#8ab4f8]"
                    : "text-[#3c4043] hover:bg-slate-100 dark:text-[#bdc1c6] dark:hover:bg-[#303134]"
                }`}
              >
                <span className="mb-1 h-6 w-9 rounded border border-emerald-800 bg-[#1e352f]" />
                Satellite
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={() => setShowLayerMenu((v) => !v)}
            className="gmaps-shadow flex h-14 w-14 flex-col items-center justify-center rounded-xl border-2 border-white bg-[#e8f0fe] text-[#202124] transition hover:brightness-95 dark:border-[#3c4043] dark:bg-[#28292c] dark:text-[#e8eaed]"
            title="Google Maps Layers"
          >
            <Layers className="h-4.5 w-4.5 text-[#1a73e8] dark:text-[#8ab4f8]" />
            <span className="mt-0.5 text-[10px] font-semibold">Layers</span>
          </button>
        </div>

        <div className="gmaps-shadow hidden items-center gap-3 rounded-xl border border-slate-200/80 bg-white/95 px-3 py-2 text-[11px] text-[#3c4043] backdrop-blur-md dark:border-[#3c4043] dark:bg-[#202124]/95 dark:text-[#bdc1c6] md:flex">
          <span className="rounded bg-blue-50 px-1.5 py-0.5 text-[10px] font-semibold text-[#1a73e8] dark:bg-[#8ab4f8]/15 dark:text-[#8ab4f8]">
            Google Maps
          </span>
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
