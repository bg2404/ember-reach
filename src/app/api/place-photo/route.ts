import { NextResponse } from "next/server";

/**
 * Server-side Google Places photo proxy so GOOGLE_MAPS_API_KEY never appears
 * in client-rendered <img> URLs.
 */
export async function GET(req: Request) {
  const apiKey = process.env.GOOGLE_MAPS_API_KEY?.trim();
  if (!apiKey) {
    return NextResponse.json({ error: "GOOGLE_MAPS_API_KEY not set" }, { status: 404 });
  }

  const { searchParams } = new URL(req.url);
  const name = searchParams.get("name");
  if (!name || !/^places\/[^/]+\/photos\/[^/]+$/.test(name)) {
    return NextResponse.json({ error: "Invalid photo resource name" }, { status: 400 });
  }

  const mediaUrl = `https://places.googleapis.com/v1/${name}/media?maxWidthPx=512&key=${encodeURIComponent(
    apiKey
  )}`;

  try {
    const upstream = await fetch(mediaUrl, {
      redirect: "follow",
      headers: { "User-Agent": "EmberReach-Hackathon/1.0" },
    });
    if (!upstream.ok) {
      return new NextResponse(null, { status: upstream.status });
    }
    const contentType = upstream.headers.get("content-type") || "image/jpeg";
    const bytes = await upstream.arrayBuffer();
    return new NextResponse(bytes, {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Cache-Control": "public, max-age=86400",
      },
    });
  } catch {
    return new NextResponse(null, { status: 502 });
  }
}
