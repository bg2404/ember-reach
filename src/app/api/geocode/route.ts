import { NextResponse } from "next/server";
import { z } from "zod";

const RequestSchema = z.object({
  query: z.string().min(2).max(200),
});

export interface GeocodeResult {
  label: string;
  address: string;
  lat: number;
  lng: number;
}

/**
 * Worldwide location/address lookup for Origin A & Origin B.
 * Uses Google Places API (New) when GOOGLE_MAPS_API_KEY is set (same key,
 * no extra GCP API needed), with OpenStreetMap Nominatim as free fallback.
 */
export async function POST(req: Request) {
  try {
    const { query } = RequestSchema.parse(await req.json());
    const googleKey = process.env.GOOGLE_MAPS_API_KEY?.trim();

    if (googleKey) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);
      try {
        const res = await fetch(
          "https://places.googleapis.com/v1/places:searchText",
          {
            method: "POST",
            signal: controller.signal,
            headers: {
              "Content-Type": "application/json",
              "X-Goog-Api-Key": googleKey,
              "X-Goog-FieldMask":
                "places.displayName,places.formattedAddress,places.location",
            },
            body: JSON.stringify({
              textQuery: query,
              maxResultCount: 5,
            }),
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
          const results: GeocodeResult[] = (json.places ?? [])
            .filter((p) => p.location)
            .map((p) => ({
              label:
                p.displayName?.text ||
                p.formattedAddress?.split(",")[0] ||
                query,
              address: p.formattedAddress || "",
              lat: p.location!.latitude,
              lng: p.location!.longitude,
            }));
          if (results.length > 0) {
            return NextResponse.json({ results, provider: "google" });
          }
        }
      } catch {
        // Fall through to free Nominatim lookup on Google timeout/network error
      } finally {
        clearTimeout(timer);
      }
    }

    // Free worldwide fallback via OpenStreetMap Nominatim
    const nomUrl = `https://nominatim.openstreetmap.org/search?format=json&limit=5&q=${encodeURIComponent(
      query
    )}`;
    const nomRes = await fetch(nomUrl, {
      headers: { "User-Agent": "EmberReach-Hackathon/1.0" },
    });
    if (!nomRes.ok) {
      return NextResponse.json({ results: [], provider: "nominatim" });
    }
    const nomJson = (await nomRes.json()) as Array<{
      display_name: string;
      lat: string;
      lon: string;
    }>;

    const results: GeocodeResult[] = nomJson.map((item) => ({
      label: item.display_name.split(",")[0]?.trim() || query,
      address: item.display_name,
      lat: Number(item.lat),
      lng: Number(item.lon),
    }));

    return NextResponse.json({ results, provider: "nominatim" });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Geocode failed";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
