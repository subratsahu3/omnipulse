import { decryptToken, encryptToken } from "../crypto";
import { getDb } from "../db";

export type SecretKeyName =
  | "YOUTUBE_CLIENT_ID"
  | "YOUTUBE_CLIENT_SECRET"
  | "YOUTUBE_API_KEY"
  | "META_APP_ID"
  | "META_APP_SECRET"
  | "OPEN_SOURCE_SEARCH_ENABLED"
  | "INVIDIOUS_INSTANCE_URL"
  | "ANALYTICS_WEBHOOK_URL"
  | "TELEGRAM_BOT_TOKEN"
  | "TELEGRAM_CHAT_ID"
  | "TELEGRAM_WEBHOOK_SECRET"
  | "TELEGRAM_DIGEST_INTERVAL_MINUTES"
  | "TELEGRAM_LAST_DIGEST_AT";

const ALLOWED_KEYS: SecretKeyName[] = [
  "YOUTUBE_CLIENT_ID",
  "YOUTUBE_CLIENT_SECRET",
  "YOUTUBE_API_KEY",
  "META_APP_ID",
  "META_APP_SECRET",
  "OPEN_SOURCE_SEARCH_ENABLED",
  "INVIDIOUS_INSTANCE_URL",
  "ANALYTICS_WEBHOOK_URL",
  "TELEGRAM_BOT_TOKEN",
  "TELEGRAM_CHAT_ID",
  "TELEGRAM_WEBHOOK_SECRET",
  "TELEGRAM_DIGEST_INTERVAL_MINUTES",
  "TELEGRAM_LAST_DIGEST_AT",
];

export function isAllowedSecretKey(key: string): key is SecretKeyName {
  return (ALLOWED_KEYS as string[]).includes(key);
}

export function getRuntimeSecret(key: SecretKeyName): string {
  const envVal = process.env[key]?.trim();
  if (envVal) return envVal;

  const db = getDb();
  const row = db
    .prepare("SELECT value_enc FROM app_secrets WHERE key = ?")
    .get(key) as { value_enc: string } | undefined;
  if (!row) return "";
  try {
    return decryptToken(row.value_enc).trim();
  } catch {
    return "";
  }
}

export function setRuntimeSecrets(
  entries: Partial<Record<SecretKeyName, string>>,
): void {
  const db = getDb();
  const now = new Date().toISOString();

  const upsert = db.prepare(`
    INSERT INTO app_secrets (key, value_enc, updated_at)
    VALUES (?, ?, ?)
    ON CONFLICT(key) DO UPDATE SET
      value_enc = excluded.value_enc,
      updated_at = excluded.updated_at
  `);
  const del = db.prepare("DELETE FROM app_secrets WHERE key = ?");

  for (const [k, v] of Object.entries(entries)) {
    if (!isAllowedSecretKey(k) || v === undefined) continue;
    const trimmed = v.trim();
    if (!trimmed) {
      del.run(k);
    } else {
      upsert.run(k, encryptToken(trimmed), now);
    }
  }
}

export function isOpenSourceSearchEnabled(): boolean {
  const raw = getRuntimeSecret("OPEN_SOURCE_SEARCH_ENABLED");
  return raw !== "false";
}

export function getConfigStatus(): Record<SecretKeyName, boolean> {
  return {
    YOUTUBE_CLIENT_ID: Boolean(getRuntimeSecret("YOUTUBE_CLIENT_ID")),
    YOUTUBE_CLIENT_SECRET: Boolean(getRuntimeSecret("YOUTUBE_CLIENT_SECRET")),
    YOUTUBE_API_KEY: Boolean(getRuntimeSecret("YOUTUBE_API_KEY")),
    META_APP_ID: Boolean(getRuntimeSecret("META_APP_ID")),
    META_APP_SECRET: Boolean(getRuntimeSecret("META_APP_SECRET")),
    OPEN_SOURCE_SEARCH_ENABLED: isOpenSourceSearchEnabled(),
    INVIDIOUS_INSTANCE_URL: Boolean(getRuntimeSecret("INVIDIOUS_INSTANCE_URL")),
    ANALYTICS_WEBHOOK_URL: Boolean(getRuntimeSecret("ANALYTICS_WEBHOOK_URL")),
    TELEGRAM_BOT_TOKEN: Boolean(getRuntimeSecret("TELEGRAM_BOT_TOKEN")),
    TELEGRAM_CHAT_ID: Boolean(getRuntimeSecret("TELEGRAM_CHAT_ID")),
    TELEGRAM_WEBHOOK_SECRET: Boolean(getRuntimeSecret("TELEGRAM_WEBHOOK_SECRET")),
    TELEGRAM_DIGEST_INTERVAL_MINUTES: Boolean(
      getRuntimeSecret("TELEGRAM_DIGEST_INTERVAL_MINUTES"),
    ),
    TELEGRAM_LAST_DIGEST_AT: Boolean(
      getRuntimeSecret("TELEGRAM_LAST_DIGEST_AT"),
    ),
  };
}
