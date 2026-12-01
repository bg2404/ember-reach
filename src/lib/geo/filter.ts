import bbox from "@turf/bbox";
import booleanPointInPolygon from "@turf/boolean-point-in-polygon";
import { featureCollection, point } from "@turf/helpers";
import intersect from "@turf/intersect";
import type {
  ContourItem,
  IsochronePolygon,
  OriginPin,
  Place,
  TravelMode,
} from "@/lib/types";

const EFFECTIVE_KMH: Record<TravelMode, number> = {
  pedestrian: 4.8,
  bicycle: 15.5,
  auto: 34.0,
};

export function haversineKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/**
 * Estimates travel time in minutes (haversine x 1.28 street-grid factor).
 * Does NOT artificially clamp to origin.minutes so true spread & fairness stay honest.
 */
export function estimateTravelMinutes(
  origin: OriginPin,
  targetLat: number,
  targetLng: number
): number {
  const straightKm = haversineKm(origin.lat, origin.lng, targetLat, targetLng);
  if (straightKm < 0.04) return 0;
  const roadKm = straightKm * 1.28;
  const mins = (roadKm / EFFECTIVE_KMH[origin.mode]) * 60;
  return Math.max(1, Math.round(mins));
}

function recomputeBbox(zone: IsochronePolygon): [number, number, number, number] {
  const [w, s, e, n] = bbox(zone, { recompute: true });
  return [w, s, e, n];
}

function bboxesOverlap(
  a: [number, number, number, number],
  b: [number, number, number, number]
): boolean {
  return a[2] > b[0] && a[0] < b[2] && a[3] > b[1] && a[1] < b[3];
}

function safeIntersect(
  a: IsochronePolygon,
  b: IsochronePolygon
): IsochronePolygon | null {
  try {
    const ba = recomputeBbox(a);
    const bb = recomputeBbox(b);
    if (!bboxesOverlap(ba, bb)) return null;
    const hit = intersect(featureCollection([a, b]));
    if (!hit || !hit.geometry) return null;
    const clean: IsochronePolygon = {
      type: "Feature",
      properties: hit.properties ?? {},
      geometry: hit.geometry,
    };
    const [w, s, e, n] = recomputeBbox(clean);
    if (![w, s, e, n].every(Number.isFinite) || e <= w || n <= s) return null;
    clean.bbox = [w, s, e, n];
    return clean;
  } catch {
    return null;
  }
}

export interface NWayOverlapResult {
  hasFullOverlap: boolean;
  activeZone: IsochronePolygon | null;
  partialZone: IsochronePolygon | null;
  includedOriginIds: string[];
  missingOriginIds: string[];
  overlapCount: number;
}

/**
 * Exact N-way intersection across 1..N contours, with memoized descending-cardinality
 * maximum subset diagnostics when the full intersection is empty (fast for N <= 8).
 */
export function computeNWayOverlap(contours: ContourItem[]): NWayOverlapResult {
  if (contours.length === 0) {
    return {
      hasFullOverlap: false,
      activeZone: null,
      partialZone: null,
      includedOriginIds: [],
      missingOriginIds: [],
      overlapCount: 0,
    };
  }

  if (contours.length === 1) {
    const only = contours[0];
    const clean: IsochronePolygon = {
      type: "Feature",
      properties: only.zone.properties ?? {},
      geometry: only.zone.geometry,
      bbox: recomputeBbox(only.zone),
    };
    return {
      hasFullOverlap: true,
      activeZone: clean,
      partialZone: null,
      includedOriginIds: [only.originId],
      missingOriginIds: [],
      overlapCount: 1,
    };
  }

  // 1. Try full N-way fold first
  let acc: IsochronePolygon | null = contours[0].zone;
  for (let i = 1; i < contours.length; i++) {
    if (!acc) break;
    acc = safeIntersect(acc, contours[i].zone);
  }

  if (acc) {
    return {
      hasFullOverlap: true,
      activeZone: acc,
      partialZone: null,
      includedOriginIds: contours.map((c) => c.originId),
      missingOriginIds: [],
      overlapCount: contours.length,
    };
  }

  // 2. Full overlap is empty — exact maximum-cardinality overlapping subset over ALL N (up to 12)
  // Uses recursive branch-and-bound pruning: as soon as a partial intersection is empty, the subtree is pruned.
  const allIds = contours.map((c) => c.originId);
  const n = contours.length;

  let bestSubset: string[] = [];
  let bestZone: IsochronePolygon | null = null;

  const search = (
    startIdx: number,
    curIds: string[],
    curZone: IsochronePolygon | null
  ) => {
    if (curIds.length > bestSubset.length && curZone) {
      bestSubset = [...curIds];
      bestZone = curZone;
    }
    // Prune if even taking all remaining origins cannot beat bestSubset
    if (curIds.length + (n - startIdx) <= bestSubset.length) return;

    for (let i = startIdx; i < n; i++) {
      if (curIds.length + (n - i) <= bestSubset.length) break;
      const nextZone = curZone
        ? safeIntersect(curZone, contours[i].zone)
        : contours[i].zone;
      if (!nextZone) continue;
      curIds.push(contours[i].originId);
      search(i + 1, curIds, nextZone);
      curIds.pop();
    }
  };

  search(0, [], null);

  if (bestSubset.length >= 2 && bestZone) {
    const incSet = new Set(bestSubset);
    return {
      hasFullOverlap: false,
      activeZone: null,
      partialZone: bestZone,
      includedOriginIds: bestSubset,
      missingOriginIds: allIds.filter((id) => !incSet.has(id)),
      overlapCount: bestSubset.length,
    };
  }

  // All contours are pairwise disjoint
  return {
    hasFullOverlap: false,
    activeZone: null,
    partialZone: null,
    includedOriginIds: [allIds[0]],
    missingOriginIds: allIds.slice(1),
    overlapCount: 1,
  };
}

export function filterPlacesInZone(
  places: Place[],
  zone: IsochronePolygon,
  origins: OriginPin[]
): Place[] {
  // Always strip stale bbox before Turf point-in-polygon tests
  const cleanZone: IsochronePolygon = {
    type: "Feature",
    properties: zone.properties ?? {},
    geometry: zone.geometry,
    bbox: recomputeBbox(zone),
  };

  const matched: Place[] = [];
  for (const place of places) {
    if (!Number.isFinite(place.lat) || !Number.isFinite(place.lng)) continue;
    const pt = point([place.lng, place.lat]);
    if (!booleanPointInPolygon(pt, cleanZone)) continue;

    const byOrigin: Record<string, number> = {};
    const times: number[] = [];
    for (const origin of origins) {
      const m = estimateTravelMinutes(origin, place.lat, place.lng);
      byOrigin[origin.id] = m;
      times.push(m);
    }

    const minTravelMinutes = times.length > 0 ? Math.min(...times) : 0;
    const maxTravelMinutes = times.length > 0 ? Math.max(...times) : 0;
    const avgTravelMinutes =
      times.length > 0
        ? Math.round((times.reduce((a, b) => a + b, 0) / times.length) * 10) / 10
        : 0;
    const travelSpreadMinutes = maxTravelMinutes - minTravelMinutes;

    matched.push({
      ...place,
      travelMinutesByOrigin: byOrigin,
      minTravelMinutes,
      maxTravelMinutes,
      avgTravelMinutes,
      travelSpreadMinutes,
      travelTimeSource: "estimated",
    });
  }
  return matched;
}

export function applyRoutedTravelTimes(
  places: Place[],
  origins: OriginPin[],
  matrix: Map<string, Record<string, number>> | null
): Place[] {
  if (!matrix || matrix.size === 0) return places;

  return places.map((place) => {
    const routed = matrix.get(place.id);
    if (!routed) return place;

    const merged: Record<string, number> = { ...(place.travelMinutesByOrigin ?? {}) };
    let allRouted = true;
    const times: number[] = [];

    for (const origin of origins) {
      const m = routed[origin.id];
      if (typeof m === "number" && Number.isFinite(m)) {
        merged[origin.id] = m;
        times.push(m);
      } else {
        allRouted = false;
        const est = merged[origin.id];
        if (typeof est === "number") times.push(est);
      }
    }

    if (times.length === 0) return place;

    const minTravelMinutes = Math.min(...times);
    const maxTravelMinutes = Math.max(...times);
    const avgTravelMinutes =
      Math.round((times.reduce((a, b) => a + b, 0) / times.length) * 10) / 10;

    return {
      ...place,
      travelMinutesByOrigin: merged,
      minTravelMinutes,
      maxTravelMinutes,
      avgTravelMinutes,
      travelSpreadMinutes: maxTravelMinutes - minTravelMinutes,
      travelTimeSource: allRouted ? "routed" : place.travelTimeSource,
    };
  });
}

export function computeContoursBbox(
  contours: ContourItem[]
): [number, number, number, number] {
  const fc = featureCollection(contours.map((c) => c.zone));
  const [minX, minY, maxX, maxY] = bbox(fc, { recompute: true });
  return [minX, minY, maxX, maxY];
}
