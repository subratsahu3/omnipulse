import { NextRequest, NextResponse } from "next/server";
import { isPlatformId } from "@/lib/platforms";
import {
  listRecentSyncLogs,
  syncAllConnectedPlatforms,
  syncPlatform,
} from "@/lib/services/sync-service";

export async function GET() {
  return NextResponse.json({ logs: listRecentSyncLogs(20) });
}

export async function POST(req: NextRequest) {
  try {
    let platform: string | undefined;
    try {
      const body = (await req.json()) as { platform?: string };
      platform = body.platform;
    } catch {
      platform = undefined;
    }

    if (platform && platform !== "all") {
      if (!isPlatformId(platform)) {
        return NextResponse.json(
          { error: "Unsupported platform" },
          { status: 400 },
        );
      }
      const result = await syncPlatform(platform);
      return NextResponse.json({ results: [result] });
    }

    const results = await syncAllConnectedPlatforms();
    return NextResponse.json({ results });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Sync failed" },
      { status: 500 },
    );
  }
}
