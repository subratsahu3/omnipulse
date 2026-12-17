import fs from "node:fs";
import { Readable } from "node:stream";
import { NextRequest, NextResponse } from "next/server";
import {
  getMediaAssetById,
  prepareDownloadFile,
} from "@/lib/services/media-service";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const asset = getMediaAssetById(id);
    if (!asset) {
      return NextResponse.json({ error: "Media not found" }, { status: 404 });
    }

    if (!asset.downloadAllowed) {
      return NextResponse.json(
        {
          error:
            "Downloads are disabled for official third-party embeds to respect platform Terms of Service.",
        },
        { status: 403 },
      );
    }

    const rawFormat = req.nextUrl.searchParams.get("format") || "original";
    const rawQuality = req.nextUrl.searchParams.get("quality") || "best";

    const format =
      rawFormat === "mp3" ||
      rawFormat === "m4a" ||
      rawFormat === "mp4" ||
      rawFormat === "original"
        ? rawFormat
        : "original";
    const quality =
      rawQuality === "720p" || rawQuality === "480p" || rawQuality === "best"
        ? rawQuality
        : "best";

    const prepared = await prepareDownloadFile({
      asset,
      format,
      quality,
    });

    if (prepared.filePath) {
      const stat = fs.statSync(prepared.filePath);
      const stream = fs.createReadStream(prepared.filePath);
      const webStream = Readable.toWeb(stream) as ReadableStream<Uint8Array>;
      return new NextResponse(webStream, {
        status: 200,
        headers: {
          "Content-Type": prepared.mimeType,
          "Content-Length": String(stat.size),
          "Content-Disposition": `attachment; filename="${prepared.downloadName}"`,
          "Cache-Control": "no-store",
          "X-Content-Type-Options": "nosniff",
        },
      });
    }

    if (prepared.remoteUrl) {
      const upstream = await fetch(prepared.remoteUrl);
      if (!upstream.ok || !upstream.body) {
        return NextResponse.json(
          { error: `Upstream media fetch failed (${upstream.status})` },
          { status: 502 },
        );
      }
      const headers = new Headers({
        "Content-Type": prepared.mimeType,
        "Content-Disposition": `attachment; filename="${prepared.downloadName}"`,
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      });
      const len = upstream.headers.get("content-length");
      if (len) headers.set("Content-Length", len);
      return new NextResponse(upstream.body, { status: 200, headers });
    }

    return NextResponse.json(
      { error: "Unable to resolve media stream" },
      { status: 500 },
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Download failed" },
      { status: 400 },
    );
  }
}
