import { NextRequest, NextResponse } from "next/server";
import { isPlatformId } from "@/lib/platforms";
import {
  disconnectAccount,
  listAccounts,
} from "@/lib/services/accounts-service";

export async function GET() {
  const accounts = listAccounts();
  return NextResponse.json({ accounts });
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      platform?: string;
      action?: "disconnect";
    };

    if (!body.platform || !isPlatformId(body.platform)) {
      return NextResponse.json(
        { error: "Invalid or unsupported platform (only youtube & instagram)." },
        { status: 400 },
      );
    }

    if (body.action === "disconnect") {
      const account = disconnectAccount(body.platform);
      return NextResponse.json({ account });
    }

    return NextResponse.json(
      { error: "Use /api/oauth/[platform]/authorize to connect a live account." },
      { status: 400 },
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Account update failed" },
      { status: 500 },
    );
  }
}
