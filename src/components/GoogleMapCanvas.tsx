"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  AnalyzedPlace,
  IsochroneResponse,
  OriginPin,
  Place,
} from "@/lib/types";
import {
  createOriginEl,
  createPlacePinEl,
  declutterLabels,
  getContourPaint,
  getSharedZonePaint,
  isAnalyzedPlace,
  pinTier,
  setPinState,
} from "@/lib/maps/map-overlays";
import { MapChrome } from "@/components/MapChrome";

/* eslint-disable @typescript-eslint/no-explicit-any */
declare global {
  interface Window {
    google?: any;
    gm_authFailure?: () => void;
    __emberGmapsReady?: () => void;
  }
}

export interface SharedMapProps {
  origins: OriginPin[];
  isochrone: IsochroneResponse | null;
  places: Array<Place | AnalyzedPlace>;
  selectedPlaceId: string | null;
  hoveredPlaceId: string | null;
  topPickId: string | null;
  finalistIds: string[];
  placing: string | null;
  stale: boolean;
  isRunning: boolean;
  theme: "light" | "dark";
  devMode?: boolean;
  onMapClick: (lat: number, lng: number) => void;
  onSelectPlace: (id: string) => void;
  onHoverPlace: (id: string | null) => void;
  onSearchArea: () => void;
  onCancelPlacing: () => void;
}

interface GoogleMapCanvasProps extends SharedMapProps {
  apiKey: string;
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
        reject(new Error("Google Maps namespace missing"));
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

function createHtmlOverlay(
  maps: any,
  map: any,
  lat: number,
  lng: number,
  el: HTMLElement,
  anchor: "center" | "bottom" | "left",
  offsetPx?: { x: number; y: number }
) {
  class CustomOverlay extends maps.OverlayView {
    private curLat = lat;
    private curLng = lng;
    private curAnchor = anchor;
    private ox = offsetPx?.x ?? 0;
    private oy = offsetPx?.y ?? 0;

    setPosition(
      nextLat: number,
      nextLng: number,
      nextAnchor?: "center" | "bottom" | "left"
    ) {
      this.curLat = nextLat;
      this.curLng = nextLng;
      if (nextAnchor) this.curAnchor = nextAnchor;
      this.draw();
    }

    onAdd() {
      const panes = this.getPanes();
      if (panes?.overlayMouseTarget) {
        panes.overlayMouseTarget.appendChild(el);
      }
    }
    draw() {
      const proj = this.getProjection();
      if (!proj) return;
      const pos = proj.fromLatLngToDivPixel(
        new maps.LatLng(this.curLat, this.curLng)
      );
      if (!pos) return;
      el.style.position = "absolute";
      if (this.curAnchor === "bottom") {
        el.style.left = `${pos.x + this.ox}px`;
        el.style.top = `${pos.y + this.oy}px`;
        el.style.transform = "translate(-14px, -100%)";
      } else if (this.curAnchor === "left") {
        el.style.left = `${pos.x - 10 + this.ox}px`;
        el.style.top = `${pos.y + this.oy}px`;
        el.style.transform = "translate(0, -50%)";
      } else {
        el.style.left = `${pos.x + this.ox}px`;
        el.style.top = `${pos.y + this.oy}px`;
        el.style.transform = "translate(-50%, -50%)";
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

const GOOGLE_MAP_TYPES = [
  { id: "roadmap", label: "Default", isImagery: false },
  { id: "hybrid", label: "Satellite", isImagery: true },
];

export function GoogleMapCanvas({
  apiKey,
  origins,
  isochrone,
  places,
  selectedPlaceId,
  hoveredPlaceId,
  topPickId,
  finalistIds,
  placing,
  stale,
  isRunning,
  theme,
  devMode,
  onMapClick,
  onSelectPlace,
  onHoverPlace,
  onSearchArea,
  onCancelPlacing,
  onAuthError,
}: GoogleMapCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<any>(null);
  const dataLayersRef = useRef<any[]>([]);
  const originOverlaysRef = useRef<any[]>([]);
  const placeRegistryRef = useRef<
    Map<string, { el: HTMLButtonElement; overlay: any }>
  >(new Map());
  const firstOrigin = origins[0] ?? { lat: 25.7743, lng: -80.1937 };
  const viewportRef = useRef<{ lat: number; lng: number; zoom: number }>({
    lat: firstOrigin.lat,
    lng: firstOrigin.lng,
    zoom: 14,
  });
  const fittedBboxRef = useRef<string>("");
  const declutterTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clickCbRef = useRef(onMapClick);
  clickCbRef.current = onMapClick;
  const selectCbRef = useRef(onSelectPlace);
  selectCbRef.current = onSelectPlace;
  const hoverCbRef = useRef(onHoverPlace);
  hoverCbRef.current = onHoverPlace;

  const [mapVersion, setMapVersion] = useState(0);
  const [mapType, setMapType] = useState<"roadmap" | "hybrid">("roadmap");

  const finalistSet = useMemo(() => new Set(finalistIds), [finalistIds]);
  const missingSet = useMemo(
    () => new Set(isochrone?.missingOriginIds ?? []),
    [isochrone?.missingOriginIds]
  );

  const scheduleDeclutter = useCallback(() => {
    if (declutterTimerRef.current) clearTimeout(declutterTimerRef.current);
    declutterTimerRef.current = setTimeout(() => {
      declutterLabels(containerRef.current);
    }, 100);
  }, []);

  const fitToIsochrone = useCallback((iso: IsochroneResponse | null) => {
    const map = mapRef.current;
    if (!map || !iso?.bbox || !window.google?.maps) return;
    const [minLng, minLat, maxLng, maxLat] = iso.bbox;
    if (maxLng > minLng && maxLat > minLat) {
      const bounds = new window.google.maps.LatLngBounds(
        { lat: minLat, lng: minLng },
        { lat: maxLat, lng: maxLng }
      );
      map.fitBounds(bounds, { top: 72, bottom: 96, left: 64, right: 64 });
    }
  }, []);

  // Init / re-init on theme switch for native ColorScheme.LIGHT / DARK
  useEffect(() => {
    let cancelled = false;
    window.gm_authFailure = () => {
      if (!cancelled) onAuthError();
    };

    if (mapRef.current) {
      const c = mapRef.current.getCenter?.();
      const z = mapRef.current.getZoom?.();
      if (c && typeof z === "number") {
        viewportRef.current = { lat: c.lat(), lng: c.lng(), zoom: z };
      }
      placeRegistryRef.current.forEach(({ overlay }) => overlay.setMap(null));
      placeRegistryRef.current.clear();
      originOverlaysRef.current.forEach((ov) => ov.setMap(null));
      originOverlaysRef.current = [];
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

        containerRef.current.innerHTML = "";
        const map = new GoogleMap(containerRef.current, {
          center: { lat: viewportRef.current.lat, lng: viewportRef.current.lng },
          zoom: viewportRef.current.zoom,
          mapTypeId: mapType,
          colorScheme: colorSchemeValue,
          disableDefaultUI: true,
          zoomControl: false,
          streetViewControl: false,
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
          scheduleDeclutter();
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

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    map.setOptions({ draggableCursor: placing ? "crosshair" : null });
  }, [placing, mapVersion]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    map.setMapTypeId(mapType);
  }, [mapType, mapVersion]);

  // Draw all N contour polygons + shared full/partial zone
  useEffect(() => {
    const map = mapRef.current;
    if (!mapVersion || !map || !window.google?.maps) return;
    const maps = window.google.maps;

    dataLayersRef.current.forEach((dl) => dl.setMap(null));
    dataLayersRef.current = [];
    if (!isochrone) return;

    const isDark = theme === "dark" || mapType === "hybrid";
    const total = isochrone.contours.length;

    const addPoly = (
      feature: any,
      style: {
        fillColor: string;
        fillOpacity: number;
        strokeColor: string;
        strokeOpacity: number;
        strokeWeight: number;
      }
    ) => {
      const dl = new maps.Data({ map });
      dl.addGeoJson(feature);
      dl.setStyle({ ...style, clickable: false });
      dataLayersRef.current.push(dl);
    };

    isochrone.contours.forEach((c, idx) => {
      const paint = getContourPaint({
        originId: c.originId,
        index: idx,
        total,
        isDark,
        isExcluded: missingSet.has(c.originId),
        hasFullOverlap: isochrone.hasFullOverlap,
      });
      addPoly(c.zone, paint);
    });

    if (total > 1) {
      if (isochrone.hasFullOverlap && isochrone.activeZone) {
        addPoly(isochrone.activeZone, getSharedZonePaint(isDark, false));
      } else if (isochrone.partialZone) {
        addPoly(isochrone.partialZone, getSharedZonePaint(isDark, true));
      }
    }
  }, [mapVersion, isochrone, theme, mapType, missingSet]);

  // Bbox-keyed fit (never resets camera on theme/map-type change)
  useEffect(() => {
    if (!mapVersion || !isochrone?.bbox) return;
    const key = isochrone.bbox.map((n) => n.toFixed(4)).join(",");
    if (key !== fittedBboxRef.current) {
      fittedBboxRef.current = key;
      fitToIsochrone(isochrone);
    }
  }, [mapVersion, isochrone, fitToIsochrone]);

  // Render all N origin markers (with radial jitter for co-located people)
  useEffect(() => {
    const map = mapRef.current;
    if (!mapVersion || !map || !window.google?.maps) return;
    const maps = window.google.maps;

    originOverlaysRef.current.forEach((ov) => ov.setMap(null));
    originOverlaysRef.current = [];

    const isDark = theme === "dark" || mapType === "hybrid";
    const coordCounts = new Map<string, number>();

    origins.forEach((pin, idx) => {
      const cKey = `${pin.lat.toFixed(4)},${pin.lng.toFixed(4)}`;
      const seen = coordCounts.get(cKey) ?? 0;
      coordCounts.set(cKey, seen + 1);
      const angle = (seen * Math.PI * 2) / 5;
      const offsetPx =
        seen > 0
          ? { x: Math.round(Math.cos(angle) * 14), y: Math.round(Math.sin(angle) * 14) }
          : undefined;

      const el = createOriginEl(
        pin,
        idx,
        origins.length,
        isDark,
        placing === pin.id,
        missingSet.has(pin.id)
      );
      originOverlaysRef.current.push(
        createHtmlOverlay(maps, map, pin.lat, pin.lng, el, "center", offsetPx)
      );
    });
  }, [mapVersion, origins, placing, theme, mapType, missingSet]);

  // Persistent Place Marker Registry
  useEffect(() => {
    const map = mapRef.current;
    if (!mapVersion || !map || !window.google?.maps) return;
    const maps = window.google.maps;
    const registry = placeRegistryRef.current;
    const incomingIds = new Set(places.map((p) => p.id));

    for (const [id, entry] of registry.entries()) {
      if (!incomingIds.has(id)) {
        entry.overlay.setMap(null);
        registry.delete(id);
      }
    }

    for (const place of places) {
      const tier = pinTier(place, selectedPlaceId, topPickId, finalistSet);
      const score = isAnalyzedPlace(place) ? place.matchScore : null;
      const anchor: "bottom" | "left" = tier === "selected" ? "bottom" : "left";

      let entry = registry.get(place.id);
      if (!entry) {
        const el = createPlacePinEl(
          place,
          (id) => selectCbRef.current(id),
          (id) => hoverCbRef.current(id)
        );
        const overlay = createHtmlOverlay(
          maps,
          map,
          place.lat,
          place.lng,
          el,
          anchor
        );
        entry = { el, overlay };
        registry.set(place.id, entry);
      } else {
        entry.overlay.setPosition(place.lat, place.lng, anchor);
      }

      setPinState(entry.el, {
        tier,
        hovered: place.id === hoveredPlaceId,
        stale,
        score,
        name: place.name,
      });
    }

    scheduleDeclutter();
  }, [
    mapVersion,
    places,
    selectedPlaceId,
    hoveredPlaceId,
    topPickId,
    finalistSet,
    stale,
    scheduleDeclutter,
  ]);

  useEffect(() => {
    const map = mapRef.current;
    if (!mapVersion || !map || !selectedPlaceId) return;
    const found = places.find((p) => p.id === selectedPlaceId);
    if (found) {
      map.panTo({ lat: found.lat, lng: found.lng });
    }
  }, [mapVersion, selectedPlaceId, places]);

  return (
    <div
      className="relative h-full w-full"
      data-basemap={mapType === "hybrid" ? "imagery" : "map"}
    >
      <div ref={containerRef} className="relative z-0 isolate h-full w-full" />

      <MapChrome
        origins={origins}
        isochrone={isochrone}
        placing={placing}
        stale={stale}
        isRunning={isRunning}
        theme={theme}
        devMode={devMode}
        mapTypes={GOOGLE_MAP_TYPES}
        activeMapType={mapType}
        onSelectMapType={(id) => setMapType(id as "roadmap" | "hybrid")}
        onZoomIn={() => {
          const m = mapRef.current;
          if (m) m.setZoom((m.getZoom() ?? 14) + 1);
        }}
        onZoomOut={() => {
          const m = mapRef.current;
          if (m) m.setZoom((m.getZoom() ?? 14) - 1);
        }}
        onFitZone={() => fitToIsochrone(isochrone)}
        onSearchArea={onSearchArea}
        onCancelPlacing={onCancelPlacing}
      />
    </div>
  );
}
