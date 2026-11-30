import { NextResponse } from "next/server";
import { z } from "zod";
import { SF_CURATED_PLACES } from "@/lib/data/sf-places";
import { fetchGooglePlacesInBbox, fetchOsmPlacesInBbox } from "@/lib/data/live-sources";
import { filterPlacesInZone } from "@/lib/geo/filter";
import type { IsochronePolygon, Place } from "@/lib/types";

const OriginSchema = z.object({
  id: z.enum(["A", "B"]),
  label: z.string(),
  lat: z.number(),
  lng: z.number(),
  mode: z.enum(["pedestrian", "bicycle", "auto"]),
  minutes: z.number(),
  reverse: z.boolean().optional(),
});

const RequestSchema = z.object({
  activeZone: z.any(),
  originA: OriginSchema,
  originB: OriginSchema.nullable().optional(),
  dataSource: z.enum(["sf-curated", "osm-live", "google-live"]).default("sf-curated"),
  query: z.string().optional(),
});

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = RequestSchema.parse(body);
    const zone = parsed.activeZone as IsochronePolygon;

    let candidates: Place[] = [];
    let resolvedSource = parsed.dataSource;
    let note: string | undefined;

    if (parsed.dataSource === "google-live") {
      const googleKey = process.env.GOOGLE_MAPS_API_KEY?.trim();
      if (!googleKey) {
        resolvedSource = "sf-curated";
        note = "GOOGLE_MAPS_API_KEY not set — fell back to curated SF showcase.";
        candidates = SF_CURATED_PLACES;
      } else {
        candidates = await fetchGooglePlacesInBbox(
          zone,
          parsed.query || "cafe restaurant bar",
          googleKey
        );
      }
    } else if (parsed.dataSource === "osm-live") {
      candidates = await fetchOsmPlacesInBbox(zone, 25);
      if (candidates.length === 0) {
        note = "Overpass returned 0 POIs in this zone (or timed out).";
      }
    } else {
      candidates = SF_CURATED_PLACES;
    }

    const inZone = filterPlacesInZone(
      candidates,
      zone,
      parsed.originA,
      parsed.originB ?? null
    );

    return NextResponse.json({
      places: inZone,
      totalInZone: inZone.length,
      source: resolvedSource,
      note,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to load places";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
