import { NextRequest, NextResponse } from "next/server";
import { getAdminSessionFromRequest } from "@/lib/services/admin-auth-service";
import {
  detectTelegramChatIdFromBot,
  sendTelegramMessage,
  sendTelegramVisitorDigest,
} from "@/lib/services/analytics-service";

export async function POST(req: NextRequest) {
  const admin = getAdminSessionFromRequest(req);
  if (!admin.authenticated) {
    return NextResponse.json(
      { ok: false, message: "Administrator sign-in required" },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }

  try {
    const body = (await req.json()) as {
      action?: string;
      botToken?: string;
    };

    if (body.action === "detect_chat") {
      const detected = await detectTelegramChatIdFromBot(body.botToken);
      return NextResponse.json(detected, {
        status: detected.ok ? 200 : 400,
        headers: { "Cache-Control": "no-store" },
      });
    }

    if (body.action === "test") {
      const res = await sendTelegramMessage(
        "<b>OmniPulse Private Monitor Connected</b>\nYou will receive private visitor updates and activity digests in this chat only.",
      );
      return NextResponse.json(res, {
        status: res.ok ? 200 : 400,
        headers: { "Cache-Control": "no-store" },
      });
    }

    // Default: send full current visitor list + recent activity history
    const digest = await sendTelegramVisitorDigest();
    return NextResponse.json(digest, {
      status: digest.ok ? 200 : 400,
      headers: { "Cache-Control": "no-store" },
    });
  } catch {
    return NextResponse.json(
      { ok: false, message: "Invalid request payload" },
      { status: 400 },
    );
  }
}
