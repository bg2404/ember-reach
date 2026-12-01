import type { Feature, Polygon } from "geojson";
import type { IsochronePolygon, OriginPin, Place, TravelMode } from "@/lib/types";

const VALHALLA_URL = "https://valhalla1.openstreetmap.de/isochrone";
const VALHALLA_MATRIX_URL = "https://valhalla1.openstreetmap.de/sources_to_targets";

interface CacheEntry {
  polygon: IsochronePolygon;
  provider: "valhalla" | "fallback";
  expiresAt: number;
}

const isochroneCache = new Map<string, CacheEntry>();
const inFlightRequests = new Map<
  string,
  Promise<{ polygon: IsochronePolygon; provider: "valhalla" | "fallback" }>
>();

const LIVE_TTL_MS = 1000 * 60 * 30; // 30 minutes
const FALLBACK_TTL_MS = 1000 * 30; // 30 seconds so transient errors recover quickly
const MAX_CACHE_ENTRIES = 250;

// Application-wide gentle queue for the public Valhalla demo host (max 2 in-flight)
const MAX_CONCURRENT = 2;
const MIN_GAP_MS = 350;
let activeCount = 0;
let lastStartAt = 0;
let hostPausedUntil = 0;
const waitQueue: Array<() => void> = [];

function sleep(ms: number) {
  return new Promise<void>((resolve) => setTimeout(resolve, ms));
}

async function acquireSlot(): Promise<void> {
  if (activeCount >= MAX_CONCURRENT) {
    await new Promise<void>((resolve) => waitQueue.push(resolve));
  }
  activeCount += 1;

  const now = Date.now();
  const waitMs = Math.max(
    hostPausedUntil - now,
    lastStartAt + MIN_GAP_MS - now,
    0
  );
  if (waitMs > 0) {
    await sleep(Math.min(waitMs, 2500));
  }
  lastStartAt = Date.now();
}

function releaseSlot() {
  activeCount = Math.max(0, activeCount - 1);
  const next = waitQueue.shift();
  if (next) next();
}

const FALLBACK_SPEED_KMH: Record<TravelMode, number> = {
  pedestrian: 4.6,
  bicycle: 14.5,
  auto: 28.0,
};

function cacheKey(lat: number, lng: number, pin: OriginPin): string {
  return [
    "v2",
    lat.toFixed(4),
    lng.toFixed(4),
    pin.mode,
    pin.minutes,
    pin.reverse ? "rev" : "fwd",
  ].join(":");
}

function setCache(
  key: string,
  polygon: IsochronePolygon,
  provider: "valhalla" | "fallback"
) {
  if (isochroneCache.size >= MAX_CACHE_ENTRIES) {
    const oldest = isochroneCache.keys().next().value;
    if (oldest) isochroneCache.delete(oldest);
  }
  isochroneCache.set(key, {
    polygon,
    provider,
    expiresAt: Date.now() + (provider === "valhalla" ? LIVE_TTL_MS : FALLBACK_TTL_MS),
  });
}

function buildFallbackPolygon(
  lat: number,
  lng: number,
  pin: OriginPin
): Feature<Polygon> {
  const speedKmh = FALLBACK_SPEED_KMH[pin.mode];
  const radiusKm = ((speedKmh * pin.minutes) / 60) * 0.72;
  const latDegPerKm = 1 / 111.32;
  const lngDegPerKm = 1 / (111.32 * Math.cos((lat * Math.PI) / 180));

  const steps = 48;
  const ring: [number, number][] = [];
  for (let i = 0; i <= steps; i++) {
    const theta = (i / steps) * Math.PI * 2;
    const gridFactor = 0.88 + 0.12 * Math.abs(Math.cos(2 * theta));
    const r = radiusKm * gridFactor;
    const x = lng + Math.cos(theta) * r * lngDegPerKm;
    const y = lat + Math.sin(theta) * r * latDegPerKm;
    ring.push([Number(x.toFixed(6)), Number(y.toFixed(6))]);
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

function isValidPolygonFeature(f: unknown): f is IsochronePolygon {
  if (!f || typeof f !== "object") return false;
  const feat = f as IsochronePolygon;
  if (feat.type !== "Feature" || !feat.geometry) return false;
  if (feat.geometry.type === "Polygon") {
    const outer = feat.geometry.coordinates?.[0];
    return Array.isArray(outer) && outer.length >= 4;
  }
  if (feat.geometry.type === "MultiPolygon") {
    return (
      Array.isArray(feat.geometry.coordinates) &&
      feat.geometry.coordinates.length > 0
    );
  }
  return false;
}

async function fetchUpstreamWithRetry(
  lat: number,
  lng: number,
  pin: OriginPin
): Promise<{ polygon: IsochronePolygon; provider: "valhalla" | "fallback" }> {
  const payload = {
    locations: [{ lat, lon: lng }],
    costing: pin.mode,
    contours: [{ time: pin.minutes }],
    polygons: true,
    denoise: 0.3,
    generalize: 35,
    ...(pin.reverse ? { reverse: true } : {}),
  };

  for (let attempt = 0; attempt < 2; attempt++) {
    await acquireSlot();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7500);
    try {
      const res = await fetch(VALHALLA_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "User-Agent": "EmberReach-Hackathon/1.0",
          "X-Client-Id": "ember-reach-hackathon",
        },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });

      if (res.status === 429 && attempt === 0) {
        const retryAfter = Number(res.headers.get("Retry-After") || "1");
        hostPausedUntil =
          Date.now() + Math.min(2500, Math.max(800, retryAfter * 1000));
        continue;
      }

      if (!res.ok) {
        throw new Error(`Valhalla HTTP ${res.status}`);
      }

      const fc = (await res.json()) as {
        features?: Array<Feature<Polygon>>;
      };

      const feature =
        fc.features?.find(
          (f) => Number(f.properties?.contour) === pin.minutes
        ) ?? fc.features?.[0];

      if (!isValidPolygonFeature(feature)) {
        throw new Error("Valhalla returned invalid polygon feature");
      }

      // Strip any untrusted upstream bbox so downstream recomputes cleanly
      const clean: IsochronePolygon = {
        type: "Feature",
        properties: feature.properties ?? { contour: pin.minutes },
        geometry: feature.geometry,
      };
      return { polygon: clean, provider: "valhalla" };
    } catch {
      if (attempt === 1) break;
    } finally {
      clearTimeout(timer);
      releaseSlot();
    }
  }

  return {
    polygon: buildFallbackPolygon(lat, lng, pin),
    provider: "fallback",
  };
}

export async function fetchValhallaIsochrone(pin: OriginPin): Promise<{
  polygon: IsochronePolygon;
  provider: "valhalla" | "fallback";
}> {
  // Quantize to 4 decimals (~11m) and send those same coordinates upstream
  const lat = Number(pin.lat.toFixed(4));
  const lng = Number(pin.lng.toFixed(4));
  const key = cacheKey(lat, lng, pin);

  const cached = isochroneCache.get(key);
  if (cached && Date.now() < cached.expiresAt) {
    return { polygon: cached.polygon, provider: cached.provider };
  }

  const existing = inFlightRequests.get(key);
  if (existing) return existing;

  const promise = fetchUpstreamWithRetry(lat, lng, pin)
    .then((res) => {
      setCache(key, res.polygon, res.provider);
      return res;
    })
    .finally(() => {
      inFlightRequests.delete(key);
    });

  inFlightRequests.set(key, promise);
  return promise;
}

interface MatrixCacheEntry {
  minutesByPlaceId: Map<string, number>;
  expiresAt: number;
}

const matrixCache = new Map<string, MatrixCacheEntry>();
const MAX_MATRIX_TARGETS = 50;

/**
 * Fetches exact road-network travel minutes from Valhalla /sources_to_targets
 * so displayed per-person travel times match the Valhalla isochrone boundaries.
 * Returns a map of placeId -> { [originId]: minutes } or null if unavailable.
 */
export async function fetchValhallaTravelMatrix(
  origins: OriginPin[],
  places: Place[]
): Promise<Map<string, Record<string, number>> | null> {
  if (origins.length === 0 || places.length === 0) return null;

  const targetSlice = places.slice(0, MAX_MATRIX_TARGETS);
  const byMode = new Map<TravelMode, OriginPin[]>();
  for (const o of origins) {
    const arr = byMode.get(o.mode) ?? [];
    arr.push(o);
    byMode.set(o.mode, arr);
  }

  const combined = new Map<string, Record<string, number>>();
  let anyRouted = false;

  const modeEntries = Array.from(byMode.entries());
  await Promise.all(
    modeEntries.map(async ([mode, modeOrigins]) => {
      const targetSig = targetSlice.map((p) => p.id).join(",");
      const uncachedOrigins: OriginPin[] = [];

      for (const o of modeOrigins) {
        const mKey = `${o.lat.toFixed(4)}:${o.lng.toFixed(4)}:${mode}:${targetSig}`;
        const hit = matrixCache.get(mKey);
        if (hit && Date.now() < hit.expiresAt) {
          anyRouted = true;
          for (const [placeId, mins] of hit.minutesByPlaceId.entries()) {
            const rec = combined.get(placeId) ?? {};
            rec[o.id] = mins;
            combined.set(placeId, rec);
          }
        } else {
          uncachedOrigins.push(o);
        }
      }

      if (uncachedOrigins.length === 0) return;

      await acquireSlot();
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 4500);
      try {
        const res = await fetch(VALHALLA_MATRIX_URL, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "User-Agent": "EmberReach-Hackathon/1.0",
            "X-Client-Id": "ember-reach-hackathon",
          },
          body: JSON.stringify({
            sources: uncachedOrigins.map((o) => ({
              lat: Number(o.lat.toFixed(4)),
              lon: Number(o.lng.toFixed(4)),
            })),
            targets: targetSlice.map((p) => ({
              lat: Number(p.lat.toFixed(5)),
              lon: Number(p.lng.toFixed(5)),
            })),
            costing: mode,
          }),
          signal: controller.signal,
        });

        if (!res.ok) return;
        const json = (await res.json()) as {
          sources_to_targets?: Array<
            Array<{ from_index: number; to_index: number; time: number | null }>
          >;
        };
        const rows = json.sources_to_targets;
        if (!Array.isArray(rows)) return;

        rows.forEach((row, srcIdx) => {
          const origin = uncachedOrigins[srcIdx];
          if (!origin || !Array.isArray(row)) return;
          const perOriginMap = new Map<string, number>();

          for (const cell of row) {
            const target = targetSlice[cell.to_index];
            if (!target || typeof cell.time !== "number" || !Number.isFinite(cell.time)) {
              continue;
            }
            const mins = cell.time < 45 ? 1 : Math.max(1, Math.round(cell.time / 60));
            perOriginMap.set(target.id, mins);
            const rec = combined.get(target.id) ?? {};
            rec[origin.id] = mins;
            combined.set(target.id, rec);
            anyRouted = true;
          }

          if (perOriginMap.size > 0) {
            const mKey = `${origin.lat.toFixed(4)}:${origin.lng.toFixed(4)}:${mode}:${targetSig}`;
            if (matrixCache.size >= MAX_CACHE_ENTRIES) {
              const oldest = matrixCache.keys().next().value;
              if (oldest) matrixCache.delete(oldest);
            }
            matrixCache.set(mKey, {
              minutesByPlaceId: perOriginMap,
              expiresAt: Date.now() + LIVE_TTL_MS,
            });
          }
        });
      } catch {
        // Fallback to calibrated Haversine estimates on timeout/network failure
      } finally {
        clearTimeout(timer);
        releaseSlot();
      }
    })
  );

  return anyRouted ? combined : null;
}
