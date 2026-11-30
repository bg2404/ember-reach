import bbox from "@turf/bbox";
import booleanPointInPolygon from "@turf/boolean-point-in-polygon";
import { featureCollection, point } from "@turf/helpers";
import intersect from "@turf/intersect";
import type { IsochronePolygon, OriginPin, Place, TravelMode } from "@/lib/types";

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

export function estimateTravelMinutes(
  origin: OriginPin,
  targetLat: number,
  targetLng: number
): number {
  // Street grid detour multiplier ~1.28x straight-line distance
  const roadKm = haversineKm(origin.lat, origin.lng, targetLat, targetLng) * 1.28;
  const mins = (roadKm / EFFECTIVE_KMH[origin.mode]) * 60;
  return Math.max(1, Math.min(origin.minutes, Math.round(mins)));
}

export function computeActiveZone(
  polygonA: IsochronePolygon,
  polygonB: IsochronePolygon | null
): { activeZone: IsochronePolygon; hasOverlap: boolean } {
  if (!polygonB) {
    return { activeZone: polygonA, hasOverlap: true };
  }

  try {
    const overlap = intersect(featureCollection([polygonA, polygonB]));
    if (overlap && overlap.geometry) {
      return { activeZone: overlap as IsochronePolygon, hasOverlap: true };
    }
  } catch {
    // Fall through to no-overlap handling
  }
  return { activeZone: polygonA, hasOverlap: false };
}

export function filterPlacesInZone(
  places: Place[],
  zone: IsochronePolygon,
  originA: OriginPin,
  originB: OriginPin | null
): Place[] {
  const matched: Place[] = [];
  for (const place of places) {
    const pt = point([place.lng, place.lat]);
    if (booleanPointInPolygon(pt, zone)) {
      matched.push({
        ...place,
        travelMinutesA: estimateTravelMinutes(originA, place.lat, place.lng),
        travelMinutesB: originB
          ? estimateTravelMinutes(originB, place.lat, place.lng)
          : undefined,
      });
    }
  }
  return matched;
}

export function computeBbox(
  polygonA: IsochronePolygon,
  polygonB: IsochronePolygon | null
): [number, number, number, number] {
  const fc = polygonB
    ? featureCollection([polygonA, polygonB])
    : featureCollection([polygonA]);
  const [minX, minY, maxX, maxY] = bbox(fc);
  return [minX, minY, maxX, maxY];
}
