import { NextRequest, NextResponse } from "next/server";
import { getAdminSessionFromRequest } from "@/lib/services/admin-auth-service";
import {
  getConfigStatus,
  isAllowedSecretKey,
  setRuntimeSecrets,
  type SecretKeyName,
} from "@/lib/services/config-service";

export async function GET() {
  return NextResponse.json({ status: getConfigStatus() });
}

const ADMIN_ONLY_KEYS = new Set<SecretKeyName>([
  "ANALYTICS_WEBHOOK_URL",
  "TELEGRAM_BOT_TOKEN",
  "TELEGRAM_CHAT_ID",
  "TELEGRAM_WEBHOOK_SECRET",
  "TELEGRAM_DIGEST_INTERVAL_MINUTES",
  "TELEGRAM_LAST_DIGEST_AT",
]);

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as Record<string, unknown>;
    const updates: Partial<Record<SecretKeyName, string>> = {};
    for (const [k, v] of Object.entries(body)) {
      if (isAllowedSecretKey(k) && typeof v === "string") {
        if (ADMIN_ONLY_KEYS.has(k)) {
          const admin = getAdminSessionFromRequest(req);
          if (!admin.authenticated) {
            return NextResponse.json(
              { error: "Administrator sign-in required for private alert settings" },
              { status: 401 },
            );
          }
        }
        updates[k] = v;
      }
    }
    setRuntimeSecrets(updates);
    return NextResponse.json({ status: getConfigStatus() });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to save keys" },
      { status: 400 },
    );
  }
}
