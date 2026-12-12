import { NextRequest, NextResponse } from "next/server";
import {
  listLibraryState,
  recordWatchProgress,
  toggleFavorite,
} from "@/lib/services/library-service";

export async function GET() {
  return NextResponse.json(listLibraryState());
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      action?: "progress" | "favorite";
      assetId?: string;
      positionSeconds?: number;
      durationSeconds?: number | null;
    };

    if (!body.assetId) {
      return NextResponse.json({ error: "Missing assetId" }, { status: 400 });
    }

    if (body.action === "favorite") {
      const entry = toggleFavorite(body.assetId);
      return NextResponse.json({ entry });
    }

    const entry = recordWatchProgress({
      assetId: body.assetId,
      positionSeconds: body.positionSeconds,
      durationSeconds: body.durationSeconds,
    });
    return NextResponse.json({ entry });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Failed to update library state",
      },
      { status: 400 },
    );
  }
}
