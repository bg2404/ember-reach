import { NextResponse } from "next/server";
import { z } from "zod";
import { fetchValhallaIsochrone } from "@/lib/geo/valhalla";
import { computeContoursBbox, computeNWayOverlap } from "@/lib/geo/filter";
import type { ContourItem, IsochroneResponse, OriginPin } from "@/lib/types";

const OriginSchema = z.object({
  id: z.string().min(1).max(12),
  name: z.string().max(40).optional(),
  label: z.string().min(1).max(120),
  lat: z.number().min(-85).max(85),
  lng: z.number().min(-180).max(180),
  mode: z.enum(["pedestrian", "bicycle", "auto"]),
  minutes: z.number().int().min(3).max(60),
  reverse: z.boolean().optional(),
});

const RequestSchema = z
  .object({
    origins: z.array(OriginSchema).min(1).max(12).optional(),
    // Backwards-compatible legacy fields
    originA: OriginSchema.optional(),
    originB: OriginSchema.nullable().optional(),
  })
  .refine(
    (d) => (d.origins && d.origins.length > 0) || Boolean(d.originA),
    "At least one origin is required"
  );

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = RequestSchema.parse(body);

    const origins: OriginPin[] =
      parsed.origins && parsed.origins.length > 0
        ? parsed.origins
        : [parsed.originA!, ...(parsed.originB ? [parsed.originB] : [])];

    const settled = await Promise.all(
      origins.map(async (origin): Promise<ContourItem> => {
        const res = await fetchValhallaIsochrone(origin);
        return {
          originId: origin.id,
          zone: res.polygon,
          provider: res.provider,
        };
      })
    );

    const overlap = computeNWayOverlap(settled);

    const payload: IsochroneResponse = {
      contours: settled,
      hasFullOverlap: overlap.hasFullOverlap,
      activeZone: overlap.activeZone,
      partialZone: overlap.partialZone,
      includedOriginIds: overlap.includedOriginIds,
      missingOriginIds: overlap.missingOriginIds,
      overlapCount: overlap.overlapCount,
      provider: settled.every((c) => c.provider === "valhalla")
        ? "valhalla"
        : "fallback",
      bbox: computeContoursBbox(settled),
    };

    return NextResponse.json(payload);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Invalid isochrone request";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
