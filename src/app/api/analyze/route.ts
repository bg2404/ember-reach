import { z } from "zod";
import { runEmberPlacePipeline } from "@/lib/ember/pipeline";
import type { OriginPin, Place } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const RequestSchema = z.object({
  places: z.array(z.any()).max(40),
  query: z.string().min(1).max(400),
  customThemes: z.array(z.string().max(40)).max(8).default([]),
  originA: z.any(),
  originB: z.any().nullable().optional(),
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

  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      const send = (payload: unknown) => {
        controller.enqueue(
          encoder.encode(`data: ${JSON.stringify(payload)}\n\n`)
        );
      };

      try {
        await runEmberPlacePipeline({
          places: parsed.places as Place[],
          query: parsed.query,
          customThemes: parsed.customThemes,
          originA: parsed.originA as OriginPin,
          originB: (parsed.originB as OriginPin | null) ?? null,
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
        controller.close();
      }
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
