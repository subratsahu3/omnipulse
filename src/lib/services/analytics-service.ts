import crypto from "node:crypto";
import { getDb } from "../db";
import { getRuntimeSecret } from "./config-service";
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
  lastPage: string;
  lastMediaTitle: string;
  lastEventType: VisitorEventType;
  firstSeenAt: string;
  lastSeenAt: string;
  isLive: boolean;
}

export interface AnalyticsSummary {
  liveNowCount: number;
  totalUniqueVisitors: number;
  totalEvents: number;
  todayVisits: number;
  watchesCount: number;
  downloadsCount: number;
  webhookConfigured: boolean;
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
  const sourceHost = sanitizeShort(input.sourceHost, 120) || "localhost";
  const createdAt = new Date().toISOString();

  db.prepare(`
    INSERT INTO visitor_events (
      id, visitor_id, event_type, page_path, media_title, media_id, platform,
      browser, os, device_type, screen_size, timezone, language, referrer,
      ip_masked, source_host, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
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
  let todayVisits = 0;
  let watchesCount = 0;
  let downloadsCount = 0;

  const recentEvents: VisitorEventRecord[] = rows.slice(0, 50).map((r) => ({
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
    sourceHost: r.source_host,
    createdAt: r.created_at,
  }));

  for (const r of rows) {
    if (r.created_at.startsWith(todayPrefix) && r.event_type === "visit") {
      todayVisits++;
    }
    if (r.event_type === "watch") watchesCount++;
    if (r.event_type === "download" || r.event_type === "apk_download") {
      downloadsCount++;
    }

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

  return {
    liveNowCount,
    totalUniqueVisitors: totalUniqueRow?.c ?? visitors.length,
    totalEvents: totalEventsRow?.c ?? rows.length,
    todayVisits,
    watchesCount,
    downloadsCount,
    webhookConfigured: Boolean(getRuntimeSecret("ANALYTICS_WEBHOOK_URL")),
    activeWatchers,
    visitors,
    recentEvents,
  };
}

export function clearAnalyticsEvents(): void {
  const db = getDb();
  db.prepare("DELETE FROM visitor_events").run();
}
