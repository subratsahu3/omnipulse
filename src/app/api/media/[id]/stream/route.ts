import fs from "node:fs";
import { Readable } from "node:stream";
import { NextRequest, NextResponse } from "next/server";
import {
  getMediaAssetById,
  resolveSafeVaultPath,
} from "@/lib/services/media-service";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const asset = getMediaAssetById(id);
  if (!asset) {
    return NextResponse.json({ error: "Media not found" }, { status: 404 });
  }

  if (
    (asset.sourceKind === "direct_url" ||
      asset.sourceKind === "instagram_graph") &&
    asset.remoteUrl
  ) {
    return NextResponse.redirect(asset.remoteUrl);
  }

  if (asset.sourceKind !== "vault_file" || !asset.fileName) {
    return NextResponse.json(
      { error: "Asset is not a direct file stream" },
      { status: 400 },
    );
  }

  const filePath = resolveSafeVaultPath(asset.fileName);
  if (!fs.existsSync(filePath)) {
    return NextResponse.json(
      { error: "Media file missing from vault" },
      { status: 404 },
    );
  }

  const stat = fs.statSync(filePath);
  const fileSize = stat.size;
  const mimeType = asset.mimeType || "video/mp4";
  const rangeHeader = req.headers.get("range");

  if (rangeHeader) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim());
    if (!match) {
      return new NextResponse(null, {
        status: 416,
        headers: { "Content-Range": `bytes */${fileSize}` },
      });
    }

    const start = match[1] ? Number(match[1]) : 0;
    const end = match[2]
      ? Math.min(Number(match[2]), fileSize - 1)
      : fileSize - 1;

    if (
      Number.isNaN(start) ||
      Number.isNaN(end) ||
      start > end ||
      start >= fileSize
    ) {
      return new NextResponse(null, {
        status: 416,
        headers: { "Content-Range": `bytes */${fileSize}` },
      });
    }

    const chunkSize = end - start + 1;
    const stream = fs.createReadStream(filePath, { start, end });
    const webStream = Readable.toWeb(stream) as ReadableStream<Uint8Array>;

    return new NextResponse(webStream, {
      status: 206,
      headers: {
        "Content-Range": `bytes ${start}-${end}/${fileSize}`,
        "Accept-Ranges": "bytes",
        "Content-Length": String(chunkSize),
        "Content-Type": mimeType,
        "Cache-Control": "private, max-age=3600",
      },
    });
  }

  const stream = fs.createReadStream(filePath);
  const webStream = Readable.toWeb(stream) as ReadableStream<Uint8Array>;
  return new NextResponse(webStream, {
    status: 200,
    headers: {
      "Content-Length": String(fileSize),
      "Accept-Ranges": "bytes",
      "Content-Type": mimeType,
      "Cache-Control": "private, max-age=3600",
    },
  });
}
