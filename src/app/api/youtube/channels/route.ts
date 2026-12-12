import { NextRequest, NextResponse } from "next/server";
import {
  connectPublicYouTubeChannel,
  listPublicYouTubeChannels,
  removePublicYouTubeChannel,
  syncAllPublicYouTubeChannels,
} from "@/lib/services/youtube-public-service";

export async function GET() {
  return NextResponse.json({ channels: listPublicYouTubeChannels() });
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      channel?: string;
      action?: "sync_all";
    };

    if (body.action === "sync_all") {
      const synced = await syncAllPublicYouTubeChannels();
      return NextResponse.json({
        synced,
        channels: listPublicYouTubeChannels(),
      });
    }

    if (!body.channel?.trim()) {
      return NextResponse.json(
        { error: "Enter a YouTube @handle, channel URL, or UC... ID." },
        { status: 400 },
      );
    }

    const result = await connectPublicYouTubeChannel(body.channel);
    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Failed to connect YouTube channel",
      },
      { status: 400 },
    );
  }
}

export async function DELETE(req: NextRequest) {
  const channelId = req.nextUrl.searchParams.get("channelId") || "";
  if (!channelId) {
    return NextResponse.json({ error: "Missing channelId" }, { status: 400 });
  }
  const removed = removePublicYouTubeChannel(channelId);
  return NextResponse.json({ ok: removed });
}
