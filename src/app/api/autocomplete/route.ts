import { NextResponse } from "next/server";
import { z } from "zod";
import { searchLocalBayAreaIndex } from "@/lib/data/local-places-index";
import type { AutocompleteSuggestion } from "@/lib/types";

const RequestSchema = z.object({
  input: z.string().min(1).max(160),
  sessionToken: z.string().min(4).max(128).optional(),
  biasLat: z.number().min(-85).max(85).optional(),
  biasLng: z.number().min(-180).max(180).optional(),
});

/**
 * Live as-you-type autocomplete:
 * - When GOOGLE_MAPS_API_KEY is configured, calls Google Places API (New)
 *   `places:autocomplete` with sessionToken & minimal field mask (stays in free tier).
 * - Always merges or falls back cleanly to the instant local Bay Area index
 *   (never sends debounced keystrokes to public Nominatim, respecting OSM policy).
 */
export async function POST(req: Request) {
  try {
    const { input, sessionToken, biasLat, biasLng } = RequestSchema.parse(
      await req.json()
    );
    const trimmed = input.trim();
    if (!trimmed) {
      return NextResponse.json(
        { suggestions: [], provider: "local" },
        { headers: { "Cache-Control": "no-store" } }
      );
    }

    const googleKey = process.env.GOOGLE_MAPS_API_KEY?.trim();

    if (googleKey && trimmed.length >= 2) {
      const body: Record<string, unknown> = {
        input: trimmed,
        ...(sessionToken ? { sessionToken } : {}),
        locationBias: {
          circle: {
            center: {
              latitude: biasLat ?? 37.7749,
              longitude: biasLng ?? -122.4194,
            },
            radius: 40000.0,
          },
        },
      };

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 4500);
      try {
        const res = await fetch(
          "https://places.googleapis.com/v1/places:autocomplete",
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "X-Goog-Api-Key": googleKey,
              "X-Goog-FieldMask":
                "suggestions.placePrediction.placeId,suggestions.placePrediction.text.text,suggestions.placePrediction.structuredFormat.mainText.text,suggestions.placePrediction.structuredFormat.secondaryText.text",
            },
            body: JSON.stringify(body),
            signal: controller.signal,
          }
        );
        clearTimeout(timer);

        if (res.ok) {
          const json = (await res.json()) as {
            suggestions?: Array<{
              placePrediction?: {
                placeId?: string;
                text?: { text?: string };
                structuredFormat?: {
                  mainText?: { text?: string };
                  secondaryText?: { text?: string };
                };
              };
            }>;
          };

          const googleSuggestions: AutocompleteSuggestion[] = (
            json.suggestions ?? []
          )
            .map((s) => s.placePrediction)
            .filter(
              (p): p is NonNullable<typeof p> =>
                Boolean(p?.placeId && (p.structuredFormat?.mainText?.text || p.text?.text))
            )
            .slice(0, 5)
            .map((p) => {
              const main =
                p.structuredFormat?.mainText?.text ||
                p.text?.text?.split(",")[0] ||
                trimmed;
              const secondary =
                p.structuredFormat?.secondaryText?.text ||
                p.text?.text ||
                "";
              return {
                id: `gp-ac-${p.placeId}`,
                label: main,
                secondaryText: secondary,
                source: "google" as const,
                placeId: p.placeId!,
              };
            });

          if (googleSuggestions.length > 0) {
            return NextResponse.json(
              { suggestions: googleSuggestions, provider: "google" },
              { headers: { "Cache-Control": "no-store" } }
            );
          }
        }
      } catch {
        clearTimeout(timer);
      }
    }

    const localSuggestions = searchLocalBayAreaIndex(trimmed, 5);
    return NextResponse.json(
      { suggestions: localSuggestions, provider: "local" },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Invalid autocomplete request";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
