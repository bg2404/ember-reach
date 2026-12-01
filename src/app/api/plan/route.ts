import { NextResponse } from "next/server";
import { z } from "zod";
import { runNaturalLanguagePlanner } from "@/lib/ember/planner";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const OriginSchema = z.object({
  id: z.string().min(1).max(12),
  name: z.string().max(40).optional(),
  label: z.string().max(120),
  lat: z.number().min(-85).max(85),
  lng: z.number().min(-180).max(180),
  mode: z.enum(["pedestrian", "bicycle", "auto"]),
  minutes: z.number().int().min(3).max(60),
  reverse: z.boolean().optional(),
});

const RequestSchema = z.object({
  intent: z.enum(["search", "preset"]).default("search"),
  text: z.string().trim().min(1).max(1200),
  current: z.object({
    origins: z.array(OriginSchema).max(12),
    query: z.string().max(500).default(""),
    customThemes: z.array(z.string().max(40)).max(8).default([]),
    includeVision: z.boolean().optional(),
  }),
  mapCenter: z
    .object({
      lat: z.number().min(-85).max(85),
      lng: z.number().min(-180).max(180),
    })
    .optional(),
  useLocalCache: z.boolean().optional(),
  apiKeyOverride: z.string().optional(),
});

export async function POST(req: Request) {
  try {
    const parsed = RequestSchema.parse(await req.json());
    const result = await runNaturalLanguagePlanner(parsed);
    return NextResponse.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Invalid plan request";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
