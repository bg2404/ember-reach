import { NextResponse } from "next/server";

const PHOTO_NAME_RE = /^places\/[A-Za-z0-9_-]{4,128}\/photos\/[A-Za-z0-9_-]{4,512}$/;

/**
 * Server-side Google Places photo proxy so GOOGLE_MAPS_API_KEY never appears
 * in client-rendered <img> URLs.
 */
export async function GET(req: Request) {
  const apiKey = process.env.GOOGLE_MAPS_API_KEY?.trim();
  if (!apiKey) {
    return NextResponse.json(
      { error: "GOOGLE_MAPS_API_KEY not set" },
      { status: 404 }
    );
  }

  const { searchParams } = new URL(req.url);
  const name = searchParams.get("name");
  if (!name || !PHOTO_NAME_RE.test(name)) {
    return NextResponse.json(
      { error: "Invalid photo resource name" },
      { status: 400 }
    );
  }

  const mediaUrl = `https://places.googleapis.com/v1/${name}/media?maxWidthPx=512&key=${encodeURIComponent(
    apiKey
  )}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const upstream = await fetch(mediaUrl, {
      redirect: "follow",
      signal: controller.signal,
      headers: { "User-Agent": "EmberReach/1.0" },
    });
    if (!upstream.ok) {
      return new NextResponse(null, { status: upstream.status });
    }
    const contentType = upstream.headers.get("content-type") || "image/jpeg";
    if (!contentType.toLowerCase().startsWith("image/")) {
      return new NextResponse(null, { status: 502 });
    }
    const bytes = await upstream.arrayBuffer();
    return new NextResponse(bytes, {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Cache-Control": "public, max-age=86400, s-maxage=86400",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return new NextResponse(null, { status: 502 });
  } finally {
    clearTimeout(timer);
  }
}
