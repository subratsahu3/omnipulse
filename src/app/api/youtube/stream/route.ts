import { NextRequest, NextResponse } from "next/server";
import { getYouTubeAdapter } from "@/lib/adapters/registry";

export async function GET(req: NextRequest) {
  const videoId = req.nextUrl.searchParams.get("v")?.trim() || "";
  if (!/^[A-Za-z0-9_-]{11}$/.test(videoId)) {
    return NextResponse.json(
      { error: "Valid 11-character YouTube videoId (?v=...) is required." },
      { status: 400 },
    );
  }

  const yt = getYouTubeAdapter();
  const resolved = await yt.resolvePlayableStream(videoId);

  return NextResponse.json({
    ...resolved,
    youtubeEmbedUrl: `https://www.youtube.com/embed/${videoId}?rel=0&playsinline=1&autoplay=1`,
    nocookieEmbedUrl: `https://www.youtube-nocookie.com/embed/${videoId}?rel=0&playsinline=1&autoplay=1`,
  });
}
