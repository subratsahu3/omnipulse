import { NextRequest, NextResponse } from "next/server";
import { isPlatformId } from "@/lib/platforms";
import {
  isFfmpegAvailable,
  listMediaAssets,
  registerLiveUrl,
  saveUploadedMedia,
} from "@/lib/services/media-service";
import type { MediaAssetKind, MediaLicenseType } from "@/lib/types";

export async function GET(req: NextRequest) {
  const { searchParams } = req.nextUrl;
  const assets = listMediaAssets({
    platform: searchParams.get("platform") || "all",
    downloadableOnly: searchParams.get("downloadableOnly") === "1",
    mediaKind: searchParams.get("mediaKind") || "all",
    search: searchParams.get("search") || "",
  });
  const ffmpegAvailable = await isFfmpegAvailable();
  return NextResponse.json({ assets, ffmpegAvailable });
}

export async function POST(req: NextRequest) {
  try {
    const contentType = req.headers.get("content-type") || "";
    if (contentType.includes("multipart/form-data")) {
      const formData = await req.formData();
      const file = formData.get("file");
      if (!(file instanceof File)) {
        return NextResponse.json(
          { error: "Missing media file upload." },
          { status: 400 },
        );
      }

      const rawPlatform = String(formData.get("platform") || "youtube");
      const platform = isPlatformId(rawPlatform) ? rawPlatform : "youtube";
      const title = String(formData.get("title") || "");
      const description = String(formData.get("description") || "");
      const rawKind = String(formData.get("mediaKind") || "");
      const mediaKindOverride =
        rawKind === "video" || rawKind === "short" || rawKind === "audio"
          ? (rawKind as MediaAssetKind)
          : undefined;

      const arrayBuffer = await file.arrayBuffer();
      const asset = await saveUploadedMedia({
        fileName: file.name,
        buffer: Buffer.from(arrayBuffer),
        title,
        description,
        platform,
        mediaKindOverride,
      });
      return NextResponse.json({ asset }, { status: 201 });
    }

    const body = (await req.json()) as {
      url?: string;
      title?: string;
      authorName?: string;
      description?: string;
      platform?: string;
      licenseType?: MediaLicenseType;
      isLive?: boolean;
    };

    if (!body.url) {
      return NextResponse.json(
        { error: "Missing YouTube, Instagram, or media URL." },
        { status: 400 },
      );
    }

    const platform =
      body.platform && isPlatformId(body.platform) ? body.platform : undefined;

    const asset = await registerLiveUrl({
      url: body.url,
      title: body.title,
      authorName: body.authorName,
      description: body.description,
      platform,
      licenseType: body.licenseType,
      isLive: body.isLive,
    });
    return NextResponse.json({ asset }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to save media" },
      { status: 400 },
    );
  }
}
