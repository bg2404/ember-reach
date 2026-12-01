import { NextResponse } from "next/server";
import { z } from "zod";
import { SF_CURATED_PLACES } from "@/lib/data/sf-places";
import {
  fetchGooglePlacesInBbox,
  fetchOsmPlacesInBbox,
} from "@/lib/data/live-sources";
import { applyRoutedTravelTimes, filterPlacesInZone } from "@/lib/geo/filter";
import { fetchValhallaTravelMatrix } from "@/lib/geo/valhalla";
import type { IsochronePolygon, OriginPin, Place } from "@/lib/types";

const OriginSchema = z.object({
  id: z.string().min(1),
  name: z.string().max(40).optional(),
  label: z.string(),
  lat: z.number(),
  lng: z.number(),
  mode: z.enum(["pedestrian", "bicycle", "auto"]),
  minutes: z.number(),
  reverse: z.boolean().optional(),
});

const RequestSchema = z.object({
  activeZone: z.object({
    type: z.literal("Feature"),
    geometry: z.object({
      type: z.enum(["Polygon", "MultiPolygon"]),
      coordinates: z.any(),
    }),
    properties: z.any().optional(),
  }),
  origins: z.array(OriginSchema).min(1).max(12).optional(),
  originA: OriginSchema.optional(),
  originB: OriginSchema.nullable().optional(),
  dataSource: z
    .enum(["sf-curated", "osm-live", "google-live"])
    .default("sf-curated"),
  query: z.string().optional(),
});

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = RequestSchema.parse(body);
    const zone = parsed.activeZone as IsochronePolygon;
    const origins: OriginPin[] =
      parsed.origins && parsed.origins.length > 0
        ? parsed.origins
        : parsed.originA
          ? [parsed.originA, ...(parsed.originB ? [parsed.originB] : [])]
          : [];

    if (origins.length === 0) {
      return NextResponse.json(
        { error: "At least one origin is required" },
        { status: 400 }
      );
    }

    let candidates: Place[] = [];
    let resolvedSource = parsed.dataSource;
    let note: string | undefined;
    const googleKey = process.env.GOOGLE_MAPS_API_KEY?.trim();

    if (parsed.dataSource === "google-live") {
      if (!googleKey) {
        resolvedSource = "sf-curated";
        candidates = SF_CURATED_PLACES;
        const inBay = filterPlacesInZone(candidates, zone, origins);
        if (inBay.length === 0) {
          resolvedSource = "osm-live";
          note = "Using live OpenStreetMap places outside the Miami showcase.";
          candidates = await fetchOsmPlacesInBbox(zone, 25);
        }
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
        note = "OpenStreetMap returned 0 places in this boundary.";
      }
    } else {
      candidates = SF_CURATED_PLACES;
      const inBay = filterPlacesInZone(candidates, zone, origins);
      if (inBay.length === 0) {
        if (googleKey) {
          resolvedSource = "google-live";
          note = "Outside curated showcase — using Live Google Places.";
          candidates = await fetchGooglePlacesInBbox(
            zone,
            parsed.query || "cafe restaurant bar",
            googleKey
          );
        } else {
          resolvedSource = "osm-live";
          note = "Outside curated showcase — using Live OpenStreetMap.";
          candidates = await fetchOsmPlacesInBbox(zone, 25);
        }
      }
    }

    const filtered = filterPlacesInZone(candidates, zone, origins);
    const routedMatrix = await fetchValhallaTravelMatrix(origins, filtered);
    const inZone = applyRoutedTravelTimes(filtered, origins, routedMatrix);

    return NextResponse.json({
      places: inZone,
      totalInZone: inZone.length,
      source: resolvedSource,
      note,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to load places";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
