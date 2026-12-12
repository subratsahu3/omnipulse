import { NextRequest, NextResponse } from "next/server";
import {
  deleteM3uPlaylist,
  importM3uPlaylist,
  listM3uChannels,
  listM3uPlaylists,
  toggleM3uFavorite,
} from "@/lib/services/m3u-service";

export async function GET(req: NextRequest) {
  const { searchParams } = req.nextUrl;
  const playlistId = searchParams.get("playlistId") || "all";
  const group = searchParams.get("group") || "all";
  const search = searchParams.get("search") || "";

  const playlists = listM3uPlaylists();
  const channels = listM3uChannels({ playlistId, group, search });
  const groups = Array.from(new Set(channels.map((c) => c.groupTitle))).sort();

  return NextResponse.json({ playlists, channels, groups });
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      action?: "import" | "toggle_favorite";
      id?: string;
      name?: string;
      url?: string;
      rawText?: string;
    };

    if (body.action === "toggle_favorite" && body.id) {
      const channel = toggleM3uFavorite(body.id);
      if (!channel) {
        return NextResponse.json(
          { error: "Channel not found" },
          { status: 404 },
        );
      }
      return NextResponse.json({ channel });
    }

    const result = await importM3uPlaylist({
      name: body.name || "Live TV Playlist",
      url: body.url,
      rawText: body.rawText,
    });
    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Failed to import M3U playlist",
      },
      { status: 400 },
    );
  }
}

export async function DELETE(req: NextRequest) {
  const id = req.nextUrl.searchParams.get("id") || "";
  if (!id) {
    return NextResponse.json({ error: "Missing playlist id" }, { status: 400 });
  }
  const ok = deleteM3uPlaylist(id);
  return NextResponse.json({ ok });
}
