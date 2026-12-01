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
  pedestrian: 4.5,
  bicycle: 14.0,
  auto: 25.0,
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

  // 2. Full overlap is empty — find exact maximum-cardinality overlapping subset (for N <= 8)
  const allIds = contours.map((c) => c.originId);
  const capped = contours.slice(0, 8);
  const byId = new Map(capped.map((c) => [c.originId, c.zone]));
  const ids = capped.map((c) => c.originId);
  const memo = new Map<string, IsochronePolygon | null>();

  for (const id of ids) {
    memo.set(id, byId.get(id) ?? null);
  }

  const getSubsetZone = (subset: string[]): IsochronePolygon | null => {
    const key = subset.join("|");
    if (memo.has(key)) return memo.get(key) ?? null;
    const parent = getSubsetZone(subset.slice(0, -1));
    if (!parent) {
      memo.set(key, null);
      return null;
    }
    const lastZone = byId.get(subset[subset.length - 1]);
    const res = lastZone ? safeIntersect(parent, lastZone) : null;
    memo.set(key, res);
    return res;
  };

  const combosOfSize = (k: number): string[][] => {
    const out: string[][] = [];
    const cur: string[] = [];
    const dfs = (start: number) => {
      if (cur.length === k) {
        out.push([...cur]);
        return;
      }
      for (let i = start; i <= ids.length - (k - cur.length); i++) {
        cur.push(ids[i]);
        dfs(i + 1);
        cur.pop();
      }
    };
    dfs(0);
    return out;
  };

  for (let k = ids.length - 1; k >= 2; k--) {
    for (const subset of combosOfSize(k)) {
      const hit = getSubsetZone(subset);
      if (hit) {
        const incSet = new Set(subset);
        return {
          hasFullOverlap: false,
          activeZone: null,
          partialZone: hit,
          includedOriginIds: subset,
          missingOriginIds: allIds.filter((id) => !incSet.has(id)),
          overlapCount: subset.length,
        };
      }
    }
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

export function computeContoursBbox(
  contours: ContourItem[]
): [number, number, number, number] {
  const fc = featureCollection(contours.map((c) => c.zone));
  const [minX, minY, maxX, maxY] = bbox(fc, { recompute: true });
  return [minX, minY, maxX, maxY];
}
