import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import {
  formatTelegramVisitorReport,
  getAnalyticsSummary,
  sendTelegramMessage,
} from "@/lib/services/analytics-service";
import { getRuntimeSecret } from "@/lib/services/config-service";

function verifyWebhookSecretHeader(req: NextRequest, expectedSecret: string): boolean {
  if (!expectedSecret) return true;
  const provided = req.headers.get("x-telegram-bot-api-secret-token") || "";
  const a = Buffer.from(provided);
  const b = Buffer.from(expectedSecret);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export async function POST(req: NextRequest) {
  const token = getRuntimeSecret("TELEGRAM_BOT_TOKEN").trim();
  const ownerChatId = getRuntimeSecret("TELEGRAM_CHAT_ID").trim();
  const webhookSecret = getRuntimeSecret("TELEGRAM_WEBHOOK_SECRET").trim();

  if (!token || !ownerChatId) {
    return NextResponse.json({ ok: true });
  }

  if (!verifyWebhookSecretHeader(req, webhookSecret)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const update = (await req.json()) as {
      message?: {
        chat?: { id?: number | string };
        text?: string;
      };
    };

    const incomingChatId = update.message?.chat?.id;
    // Strict owner isolation: ignore all other Telegram chats/groups silently
    if (
      incomingChatId === undefined ||
      String(incomingChatId) !== String(ownerChatId)
    ) {
      return NextResponse.json({ ok: true });
    }

    const cmd = (update.message?.text || "").trim().toLowerCase();
    if (
      cmd.startsWith("/visitors") ||
      cmd.startsWith("/history") ||
      cmd.startsWith("/live") ||
      cmd.startsWith("/stats")
    ) {
      const summary = getAnalyticsSummary();
      const chunks = formatTelegramVisitorReport(summary);
      for (const chunk of chunks) {
        await sendTelegramMessage(chunk, token, ownerChatId);
      }
    } else if (cmd.startsWith("/top")) {
      const summary = getAnalyticsSummary();
      const topLines = summary.topMedia.length
        ? summary.topMedia.map((m, i) => `${i + 1}. ${m.title} (${m.watches} watches)`)
        : ["No watched media recorded yet."];
      await sendTelegramMessage(
        `<b>Top Watched Media</b>\n${topLines.join("\n")}`,
        token,
        ownerChatId,
      );
    } else if (cmd.startsWith("/start") || cmd.startsWith("/help")) {
      await sendTelegramMessage(
        "<b>OmniPulse Private Bot</b>\nCommands:\n/visitors — Live visitor list & history\n/history — Recent visitor activity\n/top — Top watched videos\n/stats — Summary counts",
        token,
        ownerChatId,
      );
    }
  } catch {
    // ignore malformed update payloads cleanly
  }

  return NextResponse.json({ ok: true });
}
