"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import type { IsochroneResponse } from "@/lib/types";
import {
  getGoogleDarkMapLibreStyle,
  getGoogleLightMapLibreStyle,
} from "@/lib/maps/google-dark-style";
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
import { GoogleMapCanvas, type SharedMapProps } from "@/components/GoogleMapCanvas";
import { MapChrome } from "@/components/MapChrome";

const EMPTY_FC: GeoJSON.FeatureCollection = {
  type: "FeatureCollection",
  features: [],
};

function findFirstSymbolLayerId(map: maplibregl.Map): string | undefined {
  const layers = map.getStyle()?.layers ?? [];
  for (const l of layers) {
    if (l.type === "symbol") return l.id;
  }
  return undefined;
}

function ensureNWayZoneLayers(map: maplibregl.Map) {
  const beforeId = findFirstSymbolLayerId(map);

  if (!map.getSource("iso-inputs")) {
    map.addSource("iso-inputs", { type: "geojson", data: EMPTY_FC });
  }
  if (!map.getSource("iso-shared")) {
    map.addSource("iso-shared", { type: "geojson", data: EMPTY_FC });
  }

  if (!map.getLayer("iso-inputs-fill")) {
    map.addLayer(
      {
        id: "iso-inputs-fill",
        type: "fill",
        source: "iso-inputs",
        paint: {
          "fill-color": ["get", "fillColor"],
          "fill-opacity": ["get", "fillOpacity"],
        },
      },
      beforeId
    );
  }

  if (!map.getLayer("iso-inputs-solid")) {
    map.addLayer(
      {
        id: "iso-inputs-solid",
        type: "line",
        source: "iso-inputs",
        filter: ["==", ["get", "dashKind"], "solid"],
        paint: {
          "line-color": ["get", "strokeColor"],
          "line-width": ["get", "strokeWeight"],
          "line-opacity": ["get", "strokeOpacity"],
        },
      },
      beforeId
    );
  }

  if (!map.getLayer("iso-inputs-dashed")) {
    map.addLayer(
      {
        id: "iso-inputs-dashed",
        type: "line",
        source: "iso-inputs",
        filter: ["==", ["get", "dashKind"], "dashed"],
        paint: {
          "line-color": ["get", "strokeColor"],
          "line-width": ["get", "strokeWeight"],
          "line-opacity": ["get", "strokeOpacity"],
          "line-dasharray": [4, 3],
        },
      },
      beforeId
    );
  }

  if (!map.getLayer("iso-inputs-dotted")) {
    map.addLayer(
      {
        id: "iso-inputs-dotted",
        type: "line",
        source: "iso-inputs",
        filter: ["==", ["get", "dashKind"], "dotted"],
        paint: {
          "line-color": ["get", "strokeColor"],
          "line-width": ["get", "strokeWeight"],
          "line-opacity": ["get", "strokeOpacity"],
          "line-dasharray": [1, 3],
        },
      },
      beforeId
    );
  }

  if (!map.getLayer("iso-shared-fill")) {
    map.addLayer(
      {
        id: "iso-shared-fill",
        type: "fill",
        source: "iso-shared",
        paint: {
          "fill-color": ["get", "fillColor"],
          "fill-opacity": ["get", "fillOpacity"],
        },
      },
      beforeId
    );
  }

  if (!map.getLayer("iso-shared-line")) {
    map.addLayer(
      {
        id: "iso-shared-line",
        type: "line",
        source: "iso-shared",
        paint: {
          "line-color": ["get", "strokeColor"],
          "line-width": ["get", "strokeWeight"],
          "line-opacity": ["get", "strokeOpacity"],
        },
      },
      beforeId
    );
  }
}

function MapLibreFallbackView({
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
}: SharedMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const styleReadyRef = useRef(false);
  const fittedBboxRef = useRef<string>("");
  const declutterTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const isochroneRef = useRef<IsochroneResponse | null>(isochrone);
  isochroneRef.current = isochrone;
  const themeRef = useRef(theme);
  themeRef.current = theme;

  const originMarkersRef = useRef<maplibregl.Marker[]>([]);
  const placeRegistryRef = useRef<
    Map<string, { el: HTMLButtonElement; marker: maplibregl.Marker }>
  >(new Map());

  const clickCbRef = useRef(onMapClick);
  clickCbRef.current = onMapClick;
  const selectCbRef = useRef(onSelectPlace);
  selectCbRef.current = onSelectPlace;
  const hoverCbRef = useRef(onHoverPlace);
  hoverCbRef.current = onHoverPlace;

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
    if (!map || !iso?.bbox) return;
    const [minLng, minLat, maxLng, maxLat] = iso.bbox;
    if (maxLng > minLng && maxLat > minLat) {
      map.fitBounds(
        [
          [minLng, minLat],
          [maxLng, maxLat],
        ],
        {
          padding: { top: 72, bottom: 96, left: 64, right: 64 },
          duration: 550,
          maxZoom: 14.8,
        }
      );
    }
  }, []);

  const syncZones = useCallback(
    (map: maplibregl.Map, iso: IsochroneResponse | null) => {
      if (!styleReadyRef.current) return;
      ensureNWayZoneLayers(map);

      const srcIn = map.getSource("iso-inputs") as
        | maplibregl.GeoJSONSource
        | undefined;
      const srcShared = map.getSource("iso-shared") as
        | maplibregl.GeoJSONSource
        | undefined;
      if (!srcIn || !srcShared) return;

      if (!iso) {
        srcIn.setData(EMPTY_FC);
        srcShared.setData(EMPTY_FC);
        return;
      }

      const isDark = themeRef.current === "dark";
      const total = iso.contours.length;
      const missing = new Set(iso.missingOriginIds ?? []);

      const inputFeatures = iso.contours.map((c, idx) => {
        const p = getContourPaint({
          originId: c.originId,
          index: idx,
          total,
          isDark,
          isExcluded: missing.has(c.originId),
          hasFullOverlap: iso.hasFullOverlap,
        });
        return {
          type: "Feature" as const,
          geometry: c.zone.geometry,
          properties: {
            ...p,
            dashKind: p.dotted ? "dotted" : p.dashed ? "dashed" : "solid",
          },
        };
      });

      srcIn.setData({ type: "FeatureCollection", features: inputFeatures });

      const sharedFeature =
        total > 1 && iso.hasFullOverlap && iso.activeZone
          ? {
              type: "Feature" as const,
              geometry: iso.activeZone.geometry,
              properties: getSharedZonePaint(isDark, false),
            }
          : total > 1 && iso.partialZone
            ? {
                type: "Feature" as const,
                geometry: iso.partialZone.geometry,
                properties: getSharedZonePaint(isDark, true),
              }
            : null;

      srcShared.setData(
        sharedFeature
          ? { type: "FeatureCollection", features: [sharedFeature] }
          : EMPTY_FC
      );
    },
    []
  );

  const loadStyle = useCallback(
    async (map: maplibregl.Map, nextTheme: "light" | "dark") => {
      styleReadyRef.current = false;
      try {
        const s =
          nextTheme === "dark"
            ? await getGoogleDarkMapLibreStyle()
            : await getGoogleLightMapLibreStyle();
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        map.setStyle(s as any);
      } catch {
        map.setStyle(
          nextTheme === "dark"
            ? "https://tiles.openfreemap.org/styles/dark"
            : "https://tiles.openfreemap.org/styles/liberty"
        );
      }
    },
    []
  );

  // Init MapLibre once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const first = origins[0] ?? { lat: 25.7743, lng: -80.1937 };

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: "https://tiles.openfreemap.org/styles/liberty",
      center: [first.lng, first.lat],
      zoom: 13.6,
      attributionControl: false,
    });

    map.addControl(
      new maplibregl.AttributionControl({ compact: true }),
      "bottom-right"
    );

    map.on("load", () => {
      styleReadyRef.current = true;
      syncZones(map, isochroneRef.current);
      if (isochroneRef.current?.bbox) {
        const key = isochroneRef.current.bbox.map((n) => n.toFixed(4)).join(",");
        if (key !== fittedBboxRef.current) {
          fittedBboxRef.current = key;
          fitToIsochrone(isochroneRef.current);
        }
      }
      prevThemeRef.current = themeRef.current;
      loadStyle(map, themeRef.current);
    });

    map.on("style.load", () => {
      styleReadyRef.current = true;
      syncZones(map, isochroneRef.current);
      if (isochroneRef.current?.bbox) {
        const key = isochroneRef.current.bbox.map((n) => n.toFixed(4)).join(",");
        if (key !== fittedBboxRef.current) {
          fittedBboxRef.current = key;
          fitToIsochrone(isochroneRef.current);
        }
      }
      scheduleDeclutter();
    });

    map.on("idle", scheduleDeclutter);

    map.on("click", (e) => {
      clickCbRef.current(
        Number(e.lngLat.lat.toFixed(5)),
        Number(e.lngLat.lng.toFixed(5))
      );
    });

    const ro = new ResizeObserver(() => map.resize());
    ro.observe(containerRef.current);

    mapRef.current = map;
    return () => {
      ro.disconnect();
      styleReadyRef.current = false;
      map.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [syncZones, loadStyle, scheduleDeclutter]);

  const prevThemeRef = useRef<string>("");
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReadyRef.current || theme === prevThemeRef.current) return;
    prevThemeRef.current = theme;
    loadStyle(map, theme);
  }, [theme, loadStyle]);

  useEffect(() => {
    const canvas = mapRef.current?.getCanvas();
    if (canvas) {
      canvas.style.cursor = placing ? "crosshair" : "";
    }
  }, [placing]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (styleReadyRef.current) {
      syncZones(map, isochrone);
    }
    if (isochrone?.bbox) {
      const key = isochrone.bbox.map((n) => n.toFixed(4)).join(",");
      if (key !== fittedBboxRef.current) {
        fittedBboxRef.current = key;
        fitToIsochrone(isochrone);
      }
    }
  }, [isochrone, syncZones, fitToIsochrone]);

  // All N origin markers
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    originMarkersRef.current.forEach((m) => m.remove());
    originMarkersRef.current = [];

    const isDark = theme === "dark";
    const coordCounts = new Map<string, number>();

    origins.forEach((pin, idx) => {
      const cKey = `${pin.lat.toFixed(4)},${pin.lng.toFixed(4)}`;
      const seen = coordCounts.get(cKey) ?? 0;
      coordCounts.set(cKey, seen + 1);
      const angle = (seen * Math.PI * 2) / 5;
      const offset: [number, number] =
        seen > 0
          ? [Math.round(Math.cos(angle) * 14), Math.round(Math.sin(angle) * 14)]
          : [0, 0];

      const el = createOriginEl(
        pin,
        idx,
        origins.length,
        isDark,
        placing === pin.id,
        missingSet.has(pin.id)
      );
      originMarkersRef.current.push(
        new maplibregl.Marker({ element: el, anchor: "center", offset })
          .setLngLat([pin.lng, pin.lat])
          .addTo(map)
      );
    });
  }, [origins, placing, theme, missingSet]);

  // Persistent Place Marker Registry
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const registry = placeRegistryRef.current;
    const incomingIds = new Set(places.map((p) => p.id));

    for (const [id, entry] of registry.entries()) {
      if (!incomingIds.has(id)) {
        entry.marker.remove();
        registry.delete(id);
      }
    }

    for (const place of places) {
      const tier = pinTier(place, selectedPlaceId, topPickId, finalistSet);
      const score = isAnalyzedPlace(place) ? place.matchScore : null;

      let entry = registry.get(place.id);
      if (!entry) {
        const el = createPlacePinEl(
          place,
          (id) => selectCbRef.current(id),
          (id) => hoverCbRef.current(id)
        );
        const marker = new maplibregl.Marker({
          element: el,
          anchor: "left",
          offset: [-10, 0],
        })
          .setLngLat([place.lng, place.lat])
          .addTo(map);
        entry = { el, marker };
        registry.set(place.id, entry);
      } else {
        entry.marker.setLngLat([place.lng, place.lat]);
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
    if (!map || !selectedPlaceId) return;
    const found = places.find((p) => p.id === selectedPlaceId);
    if (found) {
      map.easeTo({ center: [found.lng, found.lat], duration: 400 });
    }
  }, [selectedPlaceId, places]);

  return (
    <div className="relative h-full w-full" data-basemap="map">
      <div ref={containerRef} className="relative z-0 isolate h-full w-full" />

      <MapChrome
        origins={origins}
        isochrone={isochrone}
        placing={placing}
        stale={stale}
        isRunning={isRunning}
        theme={theme}
        devMode={devMode}
        mapTypes={[]}
        activeMapType="default"
        onSelectMapType={() => {}}
        onZoomIn={() => mapRef.current?.zoomIn({ duration: 200 })}
        onZoomOut={() => mapRef.current?.zoomOut({ duration: 200 })}
        onFitZone={() => fitToIsochrone(isochrone)}
        onSearchArea={onSearchArea}
        onCancelPlacing={onCancelPlacing}
      />
    </div>
  );
}

export function MapView(props: SharedMapProps) {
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
