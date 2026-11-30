import type { Feature, Polygon } from "geojson";
import type { IsochronePolygon, OriginPin, TravelMode } from "@/lib/types";

const VALHALLA_URL = "https://valhalla1.openstreetmap.de/isochrone";

// In-memory cache keyed by rounded coordinates + mode + minutes + reverse
const isochroneCache = new Map<
  string,
  { polygon: IsochronePolygon; provider: "valhalla" | "fallback"; ts: number }
>();

const CACHE_TTL_MS = 1000 * 60 * 30; // 30 minutes

const FALLBACK_SPEED_KMH: Record<TravelMode, number> = {
  pedestrian: 4.6,
  bicycle: 14.5,
  auto: 28.0,
};

function cacheKey(pin: OriginPin): string {
  return [
    pin.lat.toFixed(4),
    pin.lng.toFixed(4),
    pin.mode,
    pin.minutes,
    pin.reverse ? "rev" : "fwd",
  ].join(":");
}

/**
 * Generates an approximate organic road-network fallback polygon only if the
 * public Valhalla server is unreachable or times out.
 */
function buildFallbackPolygon(pin: OriginPin): Feature<Polygon> {
  const speedKmh = FALLBACK_SPEED_KMH[pin.mode];
  // Urban road detours shrink effective radius ~0.72x vs straight-line speed
  const radiusKm = ((speedKmh * pin.minutes) / 60) * 0.72;
  const latDegPerKm = 1 / 111.32;
  const lngDegPerKm = 1 / (111.32 * Math.cos((pin.lat * Math.PI) / 180));

  const steps = 48;
  const ring: [number, number][] = [];
  for (let i = 0; i <= steps; i++) {
    const theta = (i / steps) * Math.PI * 2;
    // Slight deterministic urban-grid diamond modulation
    const gridFactor = 0.88 + 0.12 * Math.abs(Math.cos(2 * theta));
    const r = radiusKm * gridFactor;
    const lng = pin.lng + Math.cos(theta) * r * lngDegPerKm;
    const lat = pin.lat + Math.sin(theta) * r * latDegPerKm;
    ring.push([Number(lng.toFixed(6)), Number(lat.toFixed(6))]);
  }

  return {
    type: "Feature",
    properties: {
      contour: pin.minutes,
      metric: "time",
      fallback: true,
    },
    geometry: {
      type: "Polygon",
      coordinates: [ring],
    },
  };
}

export async function fetchValhallaIsochrone(pin: OriginPin): Promise<{
  polygon: IsochronePolygon;
  provider: "valhalla" | "fallback";
}> {
  const key = cacheKey(pin);
  const cached = isochroneCache.get(key);
  if (cached && Date.now() - cached.ts < CACHE_TTL_MS) {
    return { polygon: cached.polygon, provider: cached.provider };
  }

  const payload = {
    locations: [{ lat: pin.lat, lon: pin.lng }],
    costing: pin.mode,
    contours: [{ time: pin.minutes }],
    polygons: true,
    denoise: 0.3,
    generalize: 35,
    ...(pin.reverse ? { reverse: true } : {}),
  };

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7500);

    const res = await fetch(VALHALLA_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "User-Agent": "EmberReach-Hackathon/1.0",
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (!res.ok) {
      throw new Error(`Valhalla HTTP ${res.status}`);
    }

    const fc = (await res.json()) as {
      features?: Array<Feature<Polygon>>;
    };

    const feature = fc.features?.[0];
    if (!feature || !feature.geometry) {
      throw new Error("Valhalla returned no polygon feature");
    }

    isochroneCache.set(key, { polygon: feature, provider: "valhalla", ts: Date.now() });
    return { polygon: feature, provider: "valhalla" };
  } catch {
    const fallback = buildFallbackPolygon(pin);
    isochroneCache.set(key, { polygon: fallback, provider: "fallback", ts: Date.now() });
    return { polygon: fallback, provider: "fallback" };
  }
}
