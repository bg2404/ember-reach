import { searchLocalBayAreaIndex } from "@/lib/data/local-places-index";

export interface ResolvedLocation {
  label: string;
  address: string;
  lat: number;
  lng: number;
  provider: "local" | "google" | "nominatim";
}

interface CacheEntry {
  value: ResolvedLocation | null;
  expiresAt: number;
}

const CACHE = new Map<string, CacheEntry>();
const TTL_MS = 30 * 60 * 1000;
const MAX_CACHE_ENTRIES = 500;

function cacheSet(key: string, value: ResolvedLocation | null, ttlMs = TTL_MS) {
  if (CACHE.has(key)) {
    CACHE.delete(key);
  } else if (CACHE.size >= MAX_CACHE_ENTRIES) {
    const oldest = CACHE.keys().next().value;
    if (oldest) CACHE.delete(oldest);
  }
  CACHE.set(key, { value, expiresAt: Date.now() + ttlMs });
}

function normalize(s: string): string {
  const cleaned = s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned || s.trim().toLowerCase();
}

/**
 * Resolves a natural-language location query (e.g. "South Beach", "Little Havana",
 * "Wynwood", "SoHo NYC") to coordinates:
 * 1. Instant local Miami + Bay Area hub/venue index (zero latency, zero cost)
 * 2. Google Places API (New) searchText biased to current centroid (worldwide)
 * 3. OpenStreetMap Nominatim free worldwide fallback
 */
export async function resolveLocationQuery(
  rawQuery: string,
  biasLat = 25.7743,
  biasLng = -80.1937
): Promise<ResolvedLocation | null> {
  const query = rawQuery.trim();
  if (query.length < 2) return null;

  const cacheKey = `${normalize(query)}|${biasLat.toFixed(1)},${biasLng.toFixed(1)}`;
  const cached = CACHE.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.value;
  }

  // 1. Instant local match when the query strongly matches one of our Miami/SF hubs
  const normQ = normalize(query);
  const localHits = searchLocalBayAreaIndex(query, 8);
  if (localHits.length > 0) {
    // Prefer exact canonical label match, then proximity to bias center, then hubs over venues
    const ranked = [...localHits]
      .filter((h) => h.lat != null && h.lng != null)
      .sort((a, b) => {
        const aExact = normalize(a.label) === normQ ? 1 : 0;
        const bExact = normalize(b.label) === normQ ? 1 : 0;
        if (aExact !== bExact) return bExact - aExact;
        const aDist = Math.hypot((a.lat! - biasLat) * 111, (a.lng! - biasLng) * 95);
        const bDist = Math.hypot((b.lat! - biasLat) * 111, (b.lng! - biasLng) * 95);
        const aNear = aDist < 80 ? 1 : 0;
        const bNear = bDist < 80 ? 1 : 0;
        if (aNear !== bNear) return bNear - aNear;
        const aHub = a.id.startsWith("hub-") ? 1 : 0;
        const bHub = b.id.startsWith("hub-") ? 1 : 0;
        if (aHub !== bHub) return bHub - aHub;
        return aDist - bDist;
      });
    const top = ranked[0];
    if (top) {
      const distKm = Math.hypot((top.lat! - biasLat) * 111, (top.lng! - biasLng) * 95);
      const explicitFlorida = /\b(miami|fl|florida|beach|brickell|wynwood|gables|biscayne|aventura|doral|hialeah|lauderdale|homestead)\b/i.test(
        query
      );
      const normLabel = normalize(top.label);
      const normSecondary = normalize(top.secondaryText);
      const strongLocal =
        (distKm < 150 || explicitFlorida) &&
        (normLabel === normQ ||
          normLabel.startsWith(normQ) ||
          normQ.startsWith(normLabel) ||
          `${normLabel} ${normSecondary}`.includes(normQ) ||
          (top.id.startsWith("hub-") &&
            normQ
              .split(" ")
              .every((w) => `${normLabel} ${normSecondary}`.includes(w))));
      if (strongLocal) {
        const hit: ResolvedLocation = {
          label: top.label,
          address: top.secondaryText,
          lat: top.lat!,
          lng: top.lng!,
          provider: "local",
        };
        cacheSet(cacheKey, hit);
        return hit;
      }
    }
  }

  // 2. Google Places API (New) searchText (biassed to current viewport/centroid)
  const googleKey = process.env.GOOGLE_MAPS_API_KEY?.trim();
  if (googleKey) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      const res = await fetch(
        "https://places.googleapis.com/v1/places:searchText",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Goog-Api-Key": googleKey,
            "X-Goog-FieldMask":
              "places.displayName,places.formattedAddress,places.location",
          },
          body: JSON.stringify({
            textQuery: query,
            maxResultCount: 1,
            locationBias: {
              circle: {
                center: { latitude: biasLat, longitude: biasLng },
                radius: 35000.0,
              },
            },
          }),
          signal: controller.signal,
        }
      );
      if (res.ok) {
        const json = (await res.json()) as {
          places?: Array<{
            displayName?: { text: string };
            formattedAddress?: string;
            location?: { latitude: number; longitude: number };
          }>;
        };
        const first = json.places?.[0];
        if (first?.location) {
          const hit: ResolvedLocation = {
            label:
              first.displayName?.text ||
              first.formattedAddress?.split(",")[0] ||
              query,
            address: first.formattedAddress || "",
            lat: first.location.latitude,
            lng: first.location.longitude,
            provider: "google",
          };
          cacheSet(cacheKey, hit);
          return hit;
        }
      }
    } catch {
      // fall through to Nominatim / local
    } finally {
      clearTimeout(timer);
    }
  }

  // 3. Fallback to first local hit if any (handles zero-key offline/fuzzy Miami queries)
  if (localHits.length > 0 && localHits[0].lat != null && localHits[0].lng != null) {
    const top = localHits[0];
    const hit: ResolvedLocation = {
      label: top.label,
      address: top.secondaryText,
      lat: top.lat!,
      lng: top.lng!,
      provider: "local",
    };
    CACHE.set(cacheKey, { value: hit, expiresAt: Date.now() + TTL_MS });
    return hit;
  }

  // 4. Free worldwide Nominatim fallback
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const nomUrl = `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(
      query
    )}`;
    const nomRes = await fetch(nomUrl, {
      headers: { "User-Agent": "EmberReach-Hackathon/1.0" },
      signal: controller.signal,
    });
    if (nomRes.ok) {
      const items = (await nomRes.json()) as Array<{
        display_name: string;
        lat: string;
        lon: string;
      }>;
      const first = items[0];
      if (first) {
        const hit: ResolvedLocation = {
          label: first.display_name.split(",")[0]?.trim() || query,
          address: first.display_name,
          lat: Number(first.lat),
          lng: Number(first.lon),
          provider: "nominatim",
        };
        cacheSet(cacheKey, hit);
        return hit;
      }
    }
  } catch {
    // ignore
  } finally {
    clearTimeout(timer);
  }

  cacheSet(cacheKey, null, 60_000);
  return null;
}
