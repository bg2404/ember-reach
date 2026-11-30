import { NextResponse } from "next/server";
import { z } from "zod";
import { fetchValhallaIsochrone } from "@/lib/geo/valhalla";
import { computeActiveZone, computeBbox } from "@/lib/geo/filter";
import type { IsochroneResponse } from "@/lib/types";

const OriginSchema = z.object({
  id: z.enum(["A", "B"]),
  label: z.string().min(1),
  lat: z.number().min(-85).max(85),
  lng: z.number().min(-180).max(180),
  mode: z.enum(["pedestrian", "bicycle", "auto"]),
  minutes: z.number().int().min(3).max(60),
  reverse: z.boolean().optional(),
});

const RequestSchema = z.object({
  originA: OriginSchema,
  originB: OriginSchema.nullable().optional(),
});

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = RequestSchema.parse(body);

    const [resA, resB] = await Promise.all([
      fetchValhallaIsochrone(parsed.originA),
      parsed.originB ? fetchValhallaIsochrone(parsed.originB) : Promise.resolve(null),
    ]);

    const { activeZone, hasOverlap } = computeActiveZone(
      resA.polygon,
      resB ? resB.polygon : null
    );

    const payload: IsochroneResponse = {
      polygonA: resA.polygon,
      polygonB: resB ? resB.polygon : null,
      activeZone,
      hasOverlap,
      provider:
        resA.provider === "valhalla" && (!resB || resB.provider === "valhalla")
          ? "valhalla"
          : "fallback",
      bbox: computeBbox(resA.polygon, resB ? resB.polygon : null),
    };

    return NextResponse.json(payload);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Invalid isochrone request";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
