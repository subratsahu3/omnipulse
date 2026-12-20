import crypto from "node:crypto";
import { getDb } from "../db";
import { getRuntimeSecret, setRuntimeSecrets } from "./config-service";
import { isSafePublicHttpUrl } from "./media-service";

export type VisitorEventType =
  | "visit"
  | "watch"
  | "search"
  | "download"
  | "apk_download";

export interface VisitorEventRecord {
  id: string;
  visitorId: string;
  eventType: VisitorEventType;
  pagePath: string;
  mediaTitle: string;
  mediaId: string;
  platform: string;
  browser: string;
  os: string;
  deviceType: string;
  screenSize: string;
  timezone: string;
  language: string;
  referrer: string;
  ipMasked: string;
  region: string;
  sourceHost: string;
  createdAt: string;
}

export interface UniqueVisitorSummary {
  visitorId: string;
  visitsCount: number;
  watchesCount: number;
  downloadsCount: number;
  browser: string;
  os: string;
  deviceType: string;
  screenSize: string;
  timezone: string;
  referrer: string;
  ipMasked: string;
  region: string;
  lastPage: string;
  lastMediaTitle: string;
  lastEventType: VisitorEventType;
  firstSeenAt: string;
  lastSeenAt: string;
  isLive: boolean;
}

export interface HourlyActivityPoint {
  hourLabel: string;
  visits: number;
  watches: number;
  isCurrent: boolean;
}

export interface TopMediaStat {
  title: string;
  watches: number;
}

export interface AnalyticsSummary {
  liveNowCount: number;
  totalUniqueVisitors: number;
  totalEvents: number;
  todayVisits: number;
  watchesCount: number;
  downloadsCount: number;
  webhookConfigured: boolean;
  telegramConfigured: boolean;
  telegramTokenSaved: boolean;
  telegramChatSaved: boolean;
  telegramDigestIntervalMinutes: number;
  hourlyActivity: HourlyActivityPoint[];
  topMedia: TopMediaStat[];
  activeWatchers: UniqueVisitorSummary[];
  visitors: UniqueVisitorSummary[];
  recentEvents: VisitorEventRecord[];
}

const VALID_EVENT_TYPES = new Set<VisitorEventType>([
  "visit",
  "watch",
  "search",
  "download",
  "apk_download",
]);

const recentWebhookAlerts = new Map<string, number>();
const recentTelegramAlerts = new Map<string, number>();

export function escapeTelegramHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function isValidTelegramToken(token: string): boolean {
  return /^\d+:[A-Za-z0-9_-]{20,}$/.test(token.trim());
}

function isValidTelegramChatId(chatId: string): boolean {
  return /^-?\d+$/.test(chatId.trim());
}

export function formatTelegramVisitorReport(
  summary: AnalyticsSummary,
  maxVisitors = 12,
  maxEvents = 15,
): string[] {
  const headerLines = [
    "<b>OmniPulse Private Visitor Report</b>",
    `Live (5m): <b>${summary.liveNowCount}</b> | Unique: <b>${summary.totalUniqueVisitors}</b> | Today: <b>${summary.todayVisits}</b> | Watches: <b>${summary.watchesCount}</b> | Saves: <b>${summary.downloadsCount}</b>`,
    "",
  ];

  const visitorLines: string[] = ["<b>Visitors</b>"];
  if (summary.visitors.length === 0) {
    visitorLines.push("No visitors recorded yet.");
  } else {
    for (const v of summary.visitors.slice(0, maxVisitors)) {
      const status = v.isLive ? "LIVE" : "idle";
      const target = v.lastMediaTitle
        ? `Watching: ${v.lastMediaTitle}`
        : `Page: ${v.lastPage}`;
      visitorLines.push(
        `• <code>${escapeTelegramHtml(v.visitorId)}</code> [${status}] · ${escapeTelegramHtml(v.deviceType)}/${escapeTelegramHtml(v.os)}/${escapeTelegramHtml(v.browser)} · IP <code>${escapeTelegramHtml(v.ipMasked)}</code>`,
      );
      visitorLines.push(
        `  ${escapeTelegramHtml(target)} (${v.visitsCount} visits, ${v.watchesCount} watches, ${v.downloadsCount} saves)`,
      );
    }
  }

  const historyLines: string[] = ["", "<b>Recent History</b>"];
  if (summary.recentEvents.length === 0) {
    historyLines.push("No recent events yet.");
  } else {
    for (const ev of summary.recentEvents.slice(0, maxEvents)) {
      const ts = ev.createdAt.slice(11, 19) || ev.createdAt;
      const what = ev.mediaTitle || ev.pagePath;
      historyLines.push(
        `• [${escapeTelegramHtml(ts)} UTC] <b>${escapeTelegramHtml(ev.eventType)}</b> — ${escapeTelegramHtml(what)} (<code>${escapeTelegramHtml(ev.visitorId.slice(0, 12))}</code> · ${escapeTelegramHtml(ev.os)}/${escapeTelegramHtml(ev.browser)})`,
      );
    }
  }

  const allLines = [...headerLines, ...visitorLines, ...historyLines];
  const chunks: string[] = [];
  let current = "";
  for (const line of allLines) {
    const candidate = current ? `${current}\n${line}` : line;
    if (candidate.length > 3700) {
      if (current) chunks.push(current);
      current = line.slice(0, 3700);
    } else {
      current = candidate;
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

export async function sendTelegramMessage(
  htmlText: string,
  overrideToken?: string,
  overrideChatId?: string,
): Promise<{ ok: boolean; status: number; message: string }> {
  const token = (overrideToken ?? getRuntimeSecret("TELEGRAM_BOT_TOKEN")).trim();
  const chatId = (overrideChatId ?? getRuntimeSecret("TELEGRAM_CHAT_ID")).trim();

  if (!token || !chatId) {
    return {
      ok: false,
      status: 400,
      message: "Save both Telegram Bot Token and your numeric Chat ID first",
    };
  }
  if (!isValidTelegramToken(token)) {
    return {
      ok: false,
      status: 400,
      message: "Invalid Telegram bot token format",
    };
  }
  if (!isValidTelegramChatId(chatId)) {
    return {
      ok: false,
      status: 400,
      message: "Telegram Chat ID must be numeric (for example 123456789)",
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7_000);
  try {
    const res = await fetch(
      `https://api.telegram.org/bot${token}/sendMessage`,
      {
        method: "POST",
        signal: controller.signal,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chat_id: chatId,
          text: htmlText.slice(0, 4000),
          parse_mode: "HTML",
          disable_web_page_preview: true,
        }),
      },
    );
    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        message: `Telegram API returned HTTP ${res.status}`,
      };
    }
    return {
      ok: true,
      status: 200,
      message: "Private Telegram message delivered",
    };
  } catch (err) {
    return {
      ok: false,
      status: 500,
      message:
        err instanceof Error ? err.message : "Telegram message delivery failed",
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function sendTelegramVisitorDigest(): Promise<{
  ok: boolean;
  status: number;
  message: string;
}> {
  const summary = getAnalyticsSummary();
  const chunks = formatTelegramVisitorReport(summary);
  let delivered = 0;
  for (const chunk of chunks) {
    const res = await sendTelegramMessage(chunk);
    if (!res.ok) return res;
    delivered += 1;
  }
  return {
    ok: true,
    status: 200,
    message: `Sent private visitor list & history to Telegram (${delivered} message${delivered === 1 ? "" : "s"})`,
  };
}

export async function detectTelegramChatIdFromBot(
  optionalToken?: string,
): Promise<{
  ok: boolean;
  chatId?: string;
  label?: string;
  message: string;
}> {
  const token = (
    optionalToken?.trim() || getRuntimeSecret("TELEGRAM_BOT_TOKEN")
  ).trim();
  if (!token) {
    return { ok: false, message: "Enter or save your Telegram Bot Token first" };
  }
  if (!isValidTelegramToken(token)) {
    return { ok: false, message: "Invalid Telegram bot token format" };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7_000);
  try {
    const res = await fetch(
      `https://api.telegram.org/bot${token}/getUpdates?limit=10`,
      { signal: controller.signal },
    );
    if (!res.ok) {
      return {
        ok: false,
        message: `Telegram API returned HTTP ${res.status}`,
      };
    }
    const data = (await res.json()) as {
      ok?: boolean;
      result?: Array<{
        message?: {
          chat?: { id?: number; username?: string; first_name?: string; type?: string };
        };
      }>;
    };
    const chats = (data.result || [])
      .map((u) => u.message?.chat)
      .filter((c): c is NonNullable<typeof c> => Boolean(c?.id));
    const latestPrivate =
      [...chats].reverse().find((c) => c.type === "private") ||
      chats[chats.length - 1];
    if (!latestPrivate?.id) {
      return {
        ok: false,
        message:
          "No messages found yet — open your bot in Telegram, press Start / send hi, then click Detect Chat ID again",
      };
    }
    const label = latestPrivate.username
      ? `@${latestPrivate.username}`
      : latestPrivate.first_name || String(latestPrivate.id);
    return {
      ok: true,
      chatId: String(latestPrivate.id),
      label,
      message: `Detected private chat ${label} (${latestPrivate.id})`,
    };
  } catch (err) {
    return {
      ok: false,
      message:
        err instanceof Error ? err.message : "Failed contacting Telegram API",
    };
  } finally {
    clearTimeout(timer);
  }
}

export function parseUserAgentSummary(userAgent: string): {
  browser: string;
  os: string;
  deviceType: string;
} {
  const ua = userAgent || "";
  let browser = "Browser";
  if (/Edg\//i.test(ua)) browser = "Edge";
  else if (/OPR\/|Opera/i.test(ua)) browser = "Opera";
  else if (/Chrome\//i.test(ua) && !/Chromium/i.test(ua)) browser = "Chrome";
  else if (/Firefox\//i.test(ua)) browser = "Firefox";
  else if (/Safari\//i.test(ua) && !/Chrome/i.test(ua)) browser = "Safari";

  let os = "Unknown OS";
  if (/Android/i.test(ua)) os = "Android";
  else if (/iPhone|iPad|iPod/i.test(ua)) os = "iOS";
  else if (/Windows/i.test(ua)) os = "Windows";
  else if (/Mac OS X|Macintosh/i.test(ua)) os = "macOS";
  else if (/Linux/i.test(ua)) os = "Linux";

  let deviceType = "Desktop";
  if (/iPad|Tablet/i.test(ua)) deviceType = "Tablet";
  else if (/Mobile|Android|iPhone/i.test(ua)) deviceType = "Mobile";

  return { browser, os, deviceType };
}

export function maskClientIp(rawIp: string): string {
  const cleaned = rawIp.split(",")[0]?.trim() || "";
  if (!cleaned) return "local";
  if (cleaned === "::1" || cleaned === "127.0.0.1") return "localhost";
  if (cleaned.includes(".")) {
    const parts = cleaned.replace(/^::ffff:/, "").split(".");
    if (parts.length === 4) {
      return `${parts[0]}.${parts[1]}.x.x`;
    }
  }
  if (cleaned.includes(":")) {
    const segs = cleaned.split(":").slice(0, 3);
    return `${segs.join(":")}::`;
  }
  return "masked";
}

function sanitizeShort(val: unknown, maxLen: number): string {
  return typeof val === "string" ? val.trim().slice(0, maxLen) : "";
}

async function dispatchWebhookPayload(
  webhookUrl: string,
  title: string,
  bodyText: string,
): Promise<{ ok: boolean; status: number; message: string }> {
  if (!isSafePublicHttpUrl(webhookUrl)) {
    return {
      ok: false,
      status: 400,
      message: "Webhook URL must be a valid public http(s) endpoint.",
    };
  }

  const parsed = new URL(webhookUrl);
  const host = parsed.hostname.toLowerCase();
  const isNtfy = host === "ntfy.sh" || host.endsWith(".ntfy.sh");
  const isDiscord =
    host === "discord.com" ||
    host === "discordapp.com" ||
    host.endsWith(".discord.com");

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5_000);
  try {
    let res: Response;
    if (isNtfy) {
      res = await fetch(webhookUrl, {
        method: "POST",
        signal: controller.signal,
        headers: {
          Title: title.slice(0, 120),
          Tags: "eyes,tv",
        },
        body: bodyText,
      });
    } else if (isDiscord) {
      res = await fetch(webhookUrl, {
        method: "POST",
        signal: controller.signal,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          content: `**${title}**\n${bodyText}`,
        }),
      });
    } else {
      res = await fetch(webhookUrl, {
        method: "POST",
        signal: controller.signal,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: `${title} — ${bodyText}`,
          title,
          details: bodyText,
          source: "OmniPulse",
          timestamp: new Date().toISOString(),
        }),
      });
    }
    return {
      ok: res.ok,
      status: res.status,
      message: res.ok
        ? `Webhook delivered (HTTP ${res.status})`
        : `Webhook returned HTTP ${res.status}`,
    };
  } catch (err) {
    return {
      ok: false,
      status: 500,
      message: err instanceof Error ? err.message : "Webhook delivery failed",
    };
  } finally {
    clearTimeout(timer);
  }
}

export function resolveVisitorRegion(params: {
  countryHeader?: string;
  cityHeader?: string;
  timezone?: string;
}): string {
  const city = sanitizeShort(params.cityHeader, 60);
  const country = sanitizeShort(params.countryHeader, 16).toUpperCase();
  if (city && country) return `${city}, ${country}`;
  if (country) return country;
  const tz = sanitizeShort(params.timezone, 64);
  if (tz && tz.includes("/")) {
    const parts = tz.split("/");
    return `${parts[parts.length - 1].replace(/_/g, " ")} (${parts[0]})`;
  }
  return tz || "Unknown";
}

function maybeRunScheduledTelegramDigest(token: string, chatId: string): void {
  const rawInterval = Number(
    getRuntimeSecret("TELEGRAM_DIGEST_INTERVAL_MINUTES") || "0",
  );
  if (!Number.isFinite(rawInterval) || rawInterval <= 0) return;

  const lastSentRaw = getRuntimeSecret("TELEGRAM_LAST_DIGEST_AT");
  const lastMs = lastSentRaw ? Date.parse(lastSentRaw) : 0;
  const nowMs = Date.now();
  if (Number.isFinite(lastMs) && nowMs - lastMs < rawInterval * 60_000) {
    return;
  }

  try {
    setRuntimeSecrets({ TELEGRAM_LAST_DIGEST_AT: new Date(nowMs).toISOString() });
  } catch {
    // ignore transient db write issues
  }
  const summary = getAnalyticsSummary();
  const chunks = formatTelegramVisitorReport(summary);
  if (chunks[0]) {
    void sendTelegramMessage(chunks[0], token, chatId);
  }
}

export function exportVisitorCsv(): string {
  const db = getDb();
  const rows = db
    .prepare("SELECT * FROM visitor_events ORDER BY created_at DESC LIMIT 1000")
    .all() as unknown as RawEventRow[];

  const csvCell = (val: unknown) => {
    let str = String(val ?? "").replace(/[\r\n]+/g, " ").trim();
    if (/^[=+\-@\t\r]/.test(str)) {
      str = `'${str}`;
    }
    return `"${str.replace(/"/g, '""')}"`;
  };

  const headers = [
    "created_at",
    "visitor_id",
    "event_type",
    "page_path",
    "media_title",
    "platform",
    "device_type",
    "os",
    "browser",
    "region",
    "ip_masked",
    "timezone",
    "source_host",
  ];
  const lines = [headers.join(",")];
  for (const r of rows) {
    lines.push(
      [
        r.created_at,
        r.visitor_id,
        r.event_type,
        r.page_path,
        r.media_title,
        r.platform,
        r.device_type,
        r.os,
        r.browser,
        r.region || "",
        r.ip_masked,
        r.timezone,
        r.source_host,
      ]
        .map(csvCell)
        .join(","),
    );
  }
  return lines.join("\n");
}

export function recordVisitorEvent(input: {
  visitorId: string;
  eventType?: string;
  pagePath?: string;
  mediaTitle?: string;
  mediaId?: string;
  platform?: string;
  userAgent?: string;
  screenSize?: string;
  timezone?: string;
  language?: string;
  referrer?: string;
  ip?: string;
  countryHeader?: string;
  cityHeader?: string;
  sourceHost?: string;
}): VisitorEventRecord {
  const db = getDb();
  const id = `vev_${crypto.randomUUID().slice(0, 12)}`;
  const visitorId =
    sanitizeShort(input.visitorId, 80) ||
    `anon_${crypto.randomUUID().slice(0, 8)}`;
  const rawType = sanitizeShort(input.eventType, 24) as VisitorEventType;
  const eventType: VisitorEventType = VALID_EVENT_TYPES.has(rawType)
    ? rawType
    : "visit";
  const pagePath = sanitizeShort(input.pagePath, 160) || "/";
  const mediaTitle = sanitizeShort(input.mediaTitle, 180);
  const mediaId = sanitizeShort(input.mediaId, 100);
  const platform = sanitizeShort(input.platform, 32);
  const ua = parseUserAgentSummary(input.userAgent || "");
  const screenSize = sanitizeShort(input.screenSize, 32);
  const timezone = sanitizeShort(input.timezone, 64);
  const language = sanitizeShort(input.language, 24);
  const referrer = sanitizeShort(input.referrer, 240);
  const ipMasked = maskClientIp(input.ip || "");
  const region = resolveVisitorRegion({
    countryHeader: input.countryHeader,
    cityHeader: input.cityHeader,
    timezone,
  });
  const sourceHost = sanitizeShort(input.sourceHost, 120) || "localhost";
  const createdAt = new Date().toISOString();

  db.prepare(`
    INSERT INTO visitor_events (
      id, visitor_id, event_type, page_path, media_title, media_id, platform,
      browser, os, device_type, screen_size, timezone, language, referrer,
      ip_masked, region, source_host, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    visitorId,
    eventType,
    pagePath,
    mediaTitle,
    mediaId,
    platform,
    ua.browser,
    ua.os,
    ua.deviceType,
    screenSize,
    timezone,
    language,
    referrer,
    ipMasked,
    region,
    sourceHost,
    createdAt,
  );

  // Retain newest 2,000 events so SQLite stays compact
  db.prepare(`
    DELETE FROM visitor_events
    WHERE id NOT IN (
      SELECT id FROM visitor_events ORDER BY created_at DESC LIMIT 2000
    )
  `).run();

  const webhookUrl = getRuntimeSecret("ANALYTICS_WEBHOOK_URL").trim();
  if (webhookUrl && isSafePublicHttpUrl(webhookUrl)) {
    const alertKey = `${visitorId}::${eventType}::${mediaId || pagePath}`;
    const lastAlert = recentWebhookAlerts.get(alertKey) || 0;
    const now = Date.now();
    if (now - lastAlert > 60_000) {
      recentWebhookAlerts.set(alertKey, now);
      if (recentWebhookAlerts.size > 200) {
        const oldest = recentWebhookAlerts.keys().next().value;
        if (oldest) recentWebhookAlerts.delete(oldest);
      }
      const actionDesc =
        eventType === "watch"
          ? `Watching "${mediaTitle || mediaId || "video"}"`
          : eventType === "apk_download"
            ? "Downloaded Android APK"
            : eventType === "download"
              ? `Downloaded "${mediaTitle || "media"}"`
              : eventType === "search"
                ? `Searched "${mediaTitle}"`
                : `Visited ${pagePath}`;
      const title = `OmniPulse Visitor Alert (${ua.os} · ${ua.browser})`;
      const details = [
        `Visitor ID: ${visitorId}`,
        `Action: ${actionDesc}`,
        `Host: ${sourceHost} | IP: ${ipMasked}`,
        timezone ? `Timezone: ${timezone}` : "",
        referrer ? `Referrer: ${referrer}` : "",
      ]
        .filter(Boolean)
        .join("\n");
      void dispatchWebhookPayload(webhookUrl, title, details);
    }
  }

  const tgToken = getRuntimeSecret("TELEGRAM_BOT_TOKEN").trim();
  const tgChatId = getRuntimeSecret("TELEGRAM_CHAT_ID").trim();
  if (
    tgToken &&
    tgChatId &&
    isValidTelegramToken(tgToken) &&
    isValidTelegramChatId(tgChatId)
  ) {
    const alertKey = `${visitorId}::${eventType}::${mediaId || pagePath}`;
    const lastAlert = recentTelegramAlerts.get(alertKey) || 0;
    const now = Date.now();
    if (now - lastAlert > 60_000) {
      recentTelegramAlerts.set(alertKey, now);
      if (recentTelegramAlerts.size > 200) {
        const oldest = recentTelegramAlerts.keys().next().value;
        if (oldest) recentTelegramAlerts.delete(oldest);
      }
      const actionDesc =
        eventType === "watch"
          ? `Watching "${mediaTitle || mediaId || "video"}"`
          : eventType === "apk_download"
            ? "Downloaded Android APK"
            : eventType === "download"
              ? `Downloaded "${mediaTitle || "media"}"`
              : eventType === "search"
                ? `Searched "${mediaTitle}"`
                : `Visited ${pagePath}`;
      const tgHtml = [
        `<b>OmniPulse Visitor</b> (${escapeTelegramHtml(ua.deviceType)} · ${escapeTelegramHtml(ua.os)} · ${escapeTelegramHtml(ua.browser)})`,
        `ID: <code>${escapeTelegramHtml(visitorId)}</code>`,
        `Action: ${escapeTelegramHtml(actionDesc)}`,
        `Host: ${escapeTelegramHtml(sourceHost)} | IP: <code>${escapeTelegramHtml(ipMasked)}</code>`,
        timezone ? `Timezone: ${escapeTelegramHtml(timezone)}` : "",
        region ? `Region: ${escapeTelegramHtml(region)}` : "",
      ]
        .filter(Boolean)
        .join("\n");
      void sendTelegramMessage(tgHtml, tgToken, tgChatId);
    }
    maybeRunScheduledTelegramDigest(tgToken, tgChatId);
  }

  return {
    id,
    visitorId,
    eventType,
    pagePath,
    mediaTitle,
    mediaId,
    platform,
    browser: ua.browser,
    os: ua.os,
    deviceType: ua.deviceType,
    screenSize,
    timezone,
    language,
    referrer,
    ipMasked,
    region,
    sourceHost,
    createdAt,
  };
}

export async function sendTestWebhookAlert(): Promise<{
  ok: boolean;
  status: number;
  message: string;
}> {
  const webhookUrl = getRuntimeSecret("ANALYTICS_WEBHOOK_URL").trim();
  if (!webhookUrl) {
    return {
      ok: false,
      status: 400,
      message: "Save an Analytics Webhook URL (ntfy.sh, Discord, or Slack) first.",
    };
  }
  return dispatchWebhookPayload(
    webhookUrl,
    "OmniPulse Test Alert",
    "Visitor & watch alerts are connected! You will receive live notifications when users visit or watch.",
  );
}

interface RawEventRow {
  id: string;
  visitor_id: string;
  event_type: VisitorEventType;
  page_path: string;
  media_title: string;
  media_id: string;
  platform: string;
  browser: string;
  os: string;
  device_type: string;
  screen_size: string;
  timezone: string;
  language: string;
  referrer: string;
  ip_masked: string;
  region?: string;
  source_host: string;
  created_at: string;
}

export function getAnalyticsSummary(): AnalyticsSummary {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT * FROM visitor_events ORDER BY created_at DESC LIMIT 500`,
    )
    .all() as unknown as RawEventRow[];

  const totalEventsRow = db
    .prepare("SELECT COUNT(*) as c FROM visitor_events")
    .get() as { c: number };
  const totalUniqueRow = db
    .prepare("SELECT COUNT(DISTINCT visitor_id) as c FROM visitor_events")
    .get() as { c: number };

  const fiveMinAgoIso = new Date(Date.now() - 5 * 60_000).toISOString();
  const todayPrefix = new Date().toISOString().slice(0, 10);

  const visitorMap = new Map<string, UniqueVisitorSummary>();
  const mediaWatchCounts = new Map<string, number>();
  let todayVisits = 0;
  let watchesCount = 0;
  let downloadsCount = 0;

  // Build 12 hourly activity buckets ending at the current UTC hour
  const nowHourMs = Math.floor(Date.now() / 3_600_000) * 3_600_000;
  const hourlyMap = new Map<string, HourlyActivityPoint>();
  const hourlyKeys: string[] = [];
  for (let i = 11; i >= 0; i--) {
    const dt = new Date(nowHourMs - i * 3_600_000);
    const isoHour = dt.toISOString().slice(0, 13);
    hourlyKeys.push(isoHour);
    hourlyMap.set(isoHour, {
      hourLabel: `${String(dt.getHours()).padStart(2, "0")}:00`,
      visits: 0,
      watches: 0,
      isCurrent: i === 0,
    });
  }

  const recentEvents: VisitorEventRecord[] = rows.slice(0, 80).map((r) => ({
    id: r.id,
    visitorId: r.visitor_id,
    eventType: r.event_type,
    pagePath: r.page_path,
    mediaTitle: r.media_title,
    mediaId: r.media_id,
    platform: r.platform,
    browser: r.browser,
    os: r.os,
    deviceType: r.device_type,
    screenSize: r.screen_size,
    timezone: r.timezone,
    language: r.language,
    referrer: r.referrer,
    ipMasked: r.ip_masked,
    region: r.region || resolveVisitorRegion({ timezone: r.timezone }),
    sourceHost: r.source_host,
    createdAt: r.created_at,
  }));

  for (const r of rows) {
    if (r.created_at.startsWith(todayPrefix) && r.event_type === "visit") {
      todayVisits++;
    }
    if (r.event_type === "watch") {
      watchesCount++;
      const label = (r.media_title || r.media_id || "Untitled stream").trim();
      mediaWatchCounts.set(label, (mediaWatchCounts.get(label) || 0) + 1);
    }
    if (r.event_type === "download" || r.event_type === "apk_download") {
      downloadsCount++;
    }

    const bucket = hourlyMap.get(r.created_at.slice(0, 13));
    if (bucket) {
      if (r.event_type === "watch") bucket.watches += 1;
      else bucket.visits += 1;
    }

    const resolvedReg = r.region || resolveVisitorRegion({ timezone: r.timezone });
    const existing = visitorMap.get(r.visitor_id);
    if (!existing) {
      visitorMap.set(r.visitor_id, {
        visitorId: r.visitor_id,
        visitsCount: r.event_type === "visit" ? 1 : 0,
        watchesCount: r.event_type === "watch" ? 1 : 0,
        downloadsCount:
          r.event_type === "download" || r.event_type === "apk_download" ? 1 : 0,
        browser: r.browser,
        os: r.os,
        deviceType: r.device_type,
        screenSize: r.screen_size,
        timezone: r.timezone,
        referrer: r.referrer,
        ipMasked: r.ip_masked,
        region: resolvedReg,
        lastPage: r.page_path,
        lastMediaTitle: r.media_title,
        lastEventType: r.event_type,
        firstSeenAt: r.created_at,
        lastSeenAt: r.created_at,
        isLive: r.created_at >= fiveMinAgoIso,
      });
    } else {
      if (r.event_type === "visit") existing.visitsCount++;
      if (r.event_type === "watch") existing.watchesCount++;
      if (r.event_type === "download" || r.event_type === "apk_download") {
        existing.downloadsCount++;
      }
      if ((!existing.region || existing.region === "Unknown") && resolvedReg && resolvedReg !== "Unknown") {
        existing.region = resolvedReg;
      }
      if (!existing.timezone && r.timezone) {
        existing.timezone = r.timezone;
      }
      if (r.created_at < existing.firstSeenAt) {
        existing.firstSeenAt = r.created_at;
      }
    }
  }

  const visitors = Array.from(visitorMap.values());
  const liveNowCount = visitors.filter((v) => v.isLive).length;
  const activeWatchers = visitors
    .filter((v) => v.isLive || v.lastEventType === "watch")
    .slice(0, 12);
  const hourlyActivity = hourlyKeys.map((k) => hourlyMap.get(k)!);
  const topMedia: TopMediaStat[] = Array.from(mediaWatchCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([title, watches]) => ({ title, watches }));

  const tgTokenSaved = Boolean(getRuntimeSecret("TELEGRAM_BOT_TOKEN"));
  const tgChatSaved = Boolean(getRuntimeSecret("TELEGRAM_CHAT_ID"));
  const intervalNum = Number(
    getRuntimeSecret("TELEGRAM_DIGEST_INTERVAL_MINUTES") || "0",
  );

  return {
    liveNowCount,
    totalUniqueVisitors: totalUniqueRow?.c ?? visitors.length,
    totalEvents: totalEventsRow?.c ?? rows.length,
    todayVisits,
    watchesCount,
    downloadsCount,
    webhookConfigured: Boolean(getRuntimeSecret("ANALYTICS_WEBHOOK_URL")),
    telegramConfigured: tgTokenSaved && tgChatSaved,
    telegramTokenSaved: tgTokenSaved,
    telegramChatSaved: tgChatSaved,
    telegramDigestIntervalMinutes: Number.isFinite(intervalNum) ? intervalNum : 0,
    hourlyActivity,
    topMedia,
    activeWatchers,
    visitors,
    recentEvents,
  };
}

export function clearAnalyticsEvents(): void {
  const db = getDb();
  db.prepare("DELETE FROM visitor_events").run();
}
