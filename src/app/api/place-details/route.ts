import { NextResponse } from "next/server";
import { z } from "zod";

const RequestSchema = z.object({
  placeId: z.string().regex(/^[A-Za-z0-9_-]{3,256}$/),
  sessionToken: z.string().min(4).max(128).optional(),
  fallbackLabel: z.string().max(160).optional(),
});

/**
 * Terminates a Google Places Autocomplete session using Details Essentials
 * (`location,formattedAddress` only — 10,000 free/mo instead of 1,000/mo Pro SKU).
 */
export async function POST(req: Request) {
  try {
    const { placeId, sessionToken, fallbackLabel } = RequestSchema.parse(
      await req.json()
    );
    const googleKey = process.env.GOOGLE_MAPS_API_KEY?.trim();
    if (!googleKey) {
      return NextResponse.json(
        { error: "GOOGLE_MAPS_API_KEY not configured" },
        { status: 400 }
      );
    }

    const encodedId = encodeURIComponent(placeId);
    const qs = sessionToken
      ? `?sessionToken=${encodeURIComponent(sessionToken)}`
      : "";
    const url = `https://places.googleapis.com/v1/places/${encodedId}${qs}`;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    let res: Response;
    try {
      res = await fetch(url, {
        method: "GET",
        signal: controller.signal,
        headers: {
          "X-Goog-Api-Key": googleKey,
          // Strictly Essentials fields (no displayName) for 10K free monthly tier
          "X-Goog-FieldMask": "location,formattedAddress",
        },
      });
    } finally {
      clearTimeout(timer);
    }

    if (!res.ok) {
      return NextResponse.json(
        { error: `Google Place Details returned HTTP ${res.status}` },
        { status: 502 }
      );
    }

    const json = (await res.json()) as {
      location?: { latitude?: number; longitude?: number };
      formattedAddress?: string;
    };

    const lat = json.location?.latitude;
    const lng = json.location?.longitude;
    if (
      typeof lat !== "number" ||
      typeof lng !== "number" ||
      !Number.isFinite(lat) ||
      !Number.isFinite(lng)
    ) {
      return NextResponse.json(
        { error: "Place Details returned no valid coordinates" },
        { status: 422 }
      );
    }

    const address = json.formattedAddress || "";
    const label =
      fallbackLabel?.trim() || address.split(",")[0]?.trim() || "Selected place";

    return NextResponse.json(
      { label, address, lat, lng },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to resolve place details";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
