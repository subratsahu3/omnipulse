import { NextRequest, NextResponse } from "next/server";
import {
  deleteMediaAsset,
  getMediaAssetById,
  incrementMediaViews,
} from "@/lib/services/media-service";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const asset = getMediaAssetById(id);
  if (!asset) {
    return NextResponse.json({ error: "Media not found" }, { status: 404 });
  }
  incrementMediaViews(id);
  return NextResponse.json({ asset });
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const deleted = deleteMediaAsset(id);
  if (!deleted) {
    return NextResponse.json({ error: "Media not found" }, { status: 404 });
  }
  return NextResponse.json({ ok: true });
}
