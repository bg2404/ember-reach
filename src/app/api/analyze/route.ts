import { z } from "zod";
import { runEmberPlacePipeline } from "@/lib/ember/pipeline";
import type { OriginPin, Place } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const OriginSchema = z.object({
  id: z.string().min(1),
  name: z.string().max(40).optional(),
  label: z.string().min(1),
  lat: z.number(),
  lng: z.number(),
  mode: z.enum(["pedestrian", "bicycle", "auto"]),
  minutes: z.number(),
  reverse: z.boolean().optional(),
});

const RequestSchema = z.object({
  places: z.array(z.any()).max(200),
  query: z.string().min(1).max(400),
  customThemes: z.array(z.string().max(40)).max(8).default([]),
  origins: z.array(OriginSchema).min(1).max(12).optional(),
  originA: OriginSchema.optional(),
  originB: OriginSchema.nullable().optional(),
  includeVision: z.boolean().default(true),
  useLocalCache: z.boolean().default(true),
  apiKeyOverride: z.string().optional(),
});

export async function POST(req: Request) {
  let parsed: z.infer<typeof RequestSchema>;
  try {
    const body = await req.json();
    parsed = RequestSchema.parse(body);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Invalid analyze payload";
    return new Response(JSON.stringify({ error: msg }), {
      status: 400,
      headers: { "Content-Type": "application/json" },
    });
  }

  const origins: OriginPin[] =
    parsed.origins && parsed.origins.length > 0
      ? parsed.origins
      : parsed.originA
        ? [parsed.originA, ...(parsed.originB ? [parsed.originB] : [])]
        : [];

  if (origins.length === 0) {
    return new Response(
      JSON.stringify({ error: "At least one origin is required" }),
      { status: 400, headers: { "Content-Type": "application/json" } }
    );
  }

  const encoder = new TextEncoder();
  let streamClosed = false;

  const stream = new ReadableStream({
    async start(controller) {
      const send = (payload: unknown) => {
        if (streamClosed || req.signal.aborted) return;
        try {
          controller.enqueue(
            encoder.encode(`data: ${JSON.stringify(payload)}\n\n`)
          );
        } catch {
          streamClosed = true;
        }
      };

      const onAbort = () => {
        streamClosed = true;
      };
      req.signal.addEventListener("abort", onAbort, { once: true });

      try {
        await runEmberPlacePipeline({
          places: parsed.places as Place[],
          query: parsed.query,
          customThemes: parsed.customThemes,
          origins,
          includeVision: parsed.includeVision,
          useLocalCache: parsed.useLocalCache,
          apiKeyOverride: parsed.apiKeyOverride,
          onProgress: (ev) => send(ev),
        });
      } catch (err) {
        const message =
          err instanceof Error ? err.message : "Muse Ember pipeline failed";
        send({ type: "error", message });
      } finally {
        req.signal.removeEventListener("abort", onAbort);
        if (!streamClosed) {
          streamClosed = true;
          try {
            controller.close();
          } catch {
            // already closed by client disconnect
          }
        }
      }
    },
    cancel() {
      streamClosed = true;
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
