import crypto from "node:crypto";
import { getDb } from "../db";

export interface PublicYouTubeChannel {
  id: string;
  channelId: string;
  handle: string;
  title: string;
  lastSyncedAt: string | null;
  createdAt: string;
}

interface ParsedFeedEntry {
  videoId: string;
  title: string;
  description: string;
  authorName: string;
  thumbnailUrl: string;
  publishedAt: string;
}

function decodeXmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

function extractTag(block: string, tag: string): string {
  const regex = new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`, "i");
  const match = regex.exec(block);
  return match ? decodeXmlEntities(match[1].trim()) : "";
}

export function parseYouTubeAtomFeed(xml: string): {
  channelTitle: string;
  entries: ParsedFeedEntry[];
} {
  const channelTitle =
    extractTag(xml.split("<entry>")[0] || xml, "title") || "YouTube Channel";
  const entries: ParsedFeedEntry[] = [];
  const entryMatches = xml.match(/<entry>[\s\S]*?<\/entry>/g) || [];

  for (const entry of entryMatches.slice(0, 12)) {
    const videoId = extractTag(entry, "yt:videoId");
    if (!videoId) continue;
    const title = extractTag(entry, "title") || "YouTube Video";
    const description = extractTag(entry, "media:description");
    const authorName = extractTag(entry, "name") || channelTitle;
    const publishedAt = extractTag(entry, "published") || new Date().toISOString();
    const thumbMatch = /<media:thumbnail[^>]+url="([^"]+)"/i.exec(entry);
    const thumbnailUrl =
      thumbMatch?.[1] || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;

    entries.push({
      videoId,
      title,
      description,
      authorName,
      thumbnailUrl,
      publishedAt,
    });
  }

  return { channelTitle, entries };
}

export async function resolveYouTubeChannelId(
  handleOrUrl: string,
): Promise<{ channelId: string; handle: string }> {
  const raw = handleOrUrl.trim();
  if (!raw) {
    throw new Error("Enter a YouTube @handle, channel URL, or UC... channel ID.");
  }

  // Direct UC... channel ID
  if (/^UC[A-Za-z0-9_-]{20,}$/.test(raw)) {
    return { channelId: raw, handle: raw };
  }

  let targetUrl: string;
  let displayHandle = raw;

  if (/^@[A-Za-z0-9._-]+$/.test(raw)) {
    targetUrl = `https://www.youtube.com/${raw}`;
  } else {
    let parsed: URL;
    try {
      parsed = new URL(raw.startsWith("http") ? raw : `https://${raw}`);
    } catch {
      throw new Error("Invalid YouTube handle or channel URL.");
    }
    const host = parsed.hostname.replace(/^www\./, "").toLowerCase();
    if (host !== "youtube.com" && host !== "m.youtube.com") {
      throw new Error("URL must be a youtube.com channel or @handle.");
    }
    if (parsed.pathname.startsWith("/channel/")) {
      const id = parsed.pathname.split("/")[2];
      if (id && /^UC[A-Za-z0-9_-]{20,}$/.test(id)) {
        return { channelId: id, handle: id };
      }
    }
    targetUrl = parsed.toString();
    displayHandle = parsed.pathname.replace(/^\//, "") || raw;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(targetUrl, { signal: controller.signal });
    if (!res.ok) {
      throw new Error(`Could not find YouTube channel (${res.status}).`);
    }
    const html = await res.text();
    const match =
      /channel_id=([A-Za-z0-9_-]{20,})/.exec(html) ||
      /"channelId":"(UC[A-Za-z0-9_-]{20,})"/.exec(html);
    if (!match?.[1]) {
      throw new Error(
        "Could not resolve channel ID from that YouTube URL. Try pasting the UC... channel ID directly.",
      );
    }
    return { channelId: match[1], handle: displayHandle };
  } finally {
    clearTimeout(timer);
  }
}

export function listPublicYouTubeChannels(): PublicYouTubeChannel[] {
  const db = getDb();
  const rows = db
    .prepare("SELECT * FROM youtube_channels ORDER BY created_at DESC")
    .all() as Array<{
    id: string;
    channel_id: string;
    handle: string;
    title: string;
    last_synced_at: string | null;
    created_at: string;
  }>;
  return rows.map((r) => ({
    id: r.id,
    channelId: r.channel_id,
    handle: r.handle,
    title: r.title,
    lastSyncedAt: r.last_synced_at,
    createdAt: r.created_at,
  }));
}

export async function syncOnePublicChannel(
  channelId: string,
  handle?: string,
): Promise<{ channel: PublicYouTubeChannel; syncedCount: number }> {
  const feedUrl = `https://www.youtube.com/feeds/videos.xml?channel_id=${encodeURIComponent(channelId)}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  let xml = "";
  try {
    const res = await fetch(feedUrl, { signal: controller.signal });
    if (!res.ok) {
      throw new Error(`Failed to fetch YouTube feed (${res.status}).`);
    }
    xml = await res.text();
  } finally {
    clearTimeout(timer);
  }

  const parsed = parseYouTubeAtomFeed(xml);
  const db = getDb();
  const now = new Date().toISOString();
  const id = `ytch_${channelId}`;
  const cleanHandle = handle || parsed.channelTitle;

  db.prepare(
    `
    INSERT INTO youtube_channels (id, channel_id, handle, title, last_synced_at, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(channel_id) DO UPDATE SET
      title = excluded.title,
      last_synced_at = excluded.last_synced_at
  `,
  ).run(id, channelId, cleanHandle, parsed.channelTitle, now, now);

  const upsertMedia = db.prepare(`
    INSERT INTO media_assets (
      id, title, author_name, description, platform, source_kind, media_kind,
      license_type, download_allowed, file_name, mime_type, file_size,
      duration_seconds, width, height, remote_url, embed_id, embed_type,
      thumbnail_url, views, is_live, created_at
    ) VALUES (?, ?, ?, ?, 'youtube', 'youtube_embed', ?, 'official-embed', 0, NULL, 'text/html', 0, NULL, ?, ?, ?, ?, ?, ?, 1, 0, ?)
    ON CONFLICT(id) DO UPDATE SET
      title = excluded.title,
      author_name = excluded.author_name,
      description = excluded.description,
      media_kind = excluded.media_kind,
      embed_type = excluded.embed_type,
      thumbnail_url = excluded.thumbnail_url
  `);

  for (const item of parsed.entries) {
    const isShort =
      /#shorts?\b/i.test(item.title) || /#shorts?\b/i.test(item.description);
    upsertMedia.run(
      `yt_${item.videoId}`,
      item.title,
      item.authorName,
      item.description.slice(0, 400),
      isShort ? "short" : "video",
      isShort ? 1080 : 1920,
      isShort ? 1920 : 1080,
      isShort
        ? `https://www.youtube.com/shorts/${item.videoId}`
        : `https://www.youtube.com/watch?v=${item.videoId}`,
      item.videoId,
      isShort ? "short" : "video",
      item.thumbnailUrl,
      item.publishedAt,
    );
  }

  // Ensure YouTube account row reflects active public feed connection if OAuth isn't set
  db.prepare(
    `
    INSERT INTO accounts (
      id, platform, external_account_id, handle, display_name, avatar_url,
      follower_count, status, scopes, last_synced_at, created_at, updated_at
    ) VALUES ('acc_youtube', 'youtube', ?, ?, ?, '', 0, 'connected', '["public_feed"]', ?, ?, ?)
    ON CONFLICT(platform) DO UPDATE SET
      status = 'connected',
      handle = CASE WHEN access_token_enc IS NULL THEN excluded.handle ELSE accounts.handle END,
      display_name = CASE WHEN access_token_enc IS NULL THEN excluded.display_name ELSE accounts.display_name END,
      last_synced_at = excluded.last_synced_at,
      updated_at = excluded.updated_at
  `,
  ).run(channelId, cleanHandle, parsed.channelTitle, now, now, now);

  db.prepare(
    "INSERT INTO sync_logs (id, platform, status, items_synced, message, created_at) VALUES (?, 'youtube', 'success', ?, ?, ?)",
  ).run(
    `log_${crypto.randomBytes(5).toString("hex")}`,
    parsed.entries.length,
    `Synced ${parsed.entries.length} videos from ${parsed.channelTitle}`,
    now,
  );

  const saved = db
    .prepare("SELECT * FROM youtube_channels WHERE channel_id = ?")
    .get(channelId) as {
    id: string;
    channel_id: string;
    handle: string;
    title: string;
    last_synced_at: string | null;
    created_at: string;
  };

  return {
    channel: {
      id: saved.id,
      channelId: saved.channel_id,
      handle: saved.handle,
      title: saved.title,
      lastSyncedAt: saved.last_synced_at,
      createdAt: saved.created_at,
    },
    syncedCount: parsed.entries.length,
  };
}

export async function connectPublicYouTubeChannel(handleOrUrl: string) {
  const { channelId, handle } = await resolveYouTubeChannelId(handleOrUrl);
  return syncOnePublicChannel(channelId, handle);
}

export async function syncAllPublicYouTubeChannels(): Promise<number> {
  const channels = listPublicYouTubeChannels();
  let total = 0;
  for (const ch of channels) {
    try {
      const res = await syncOnePublicChannel(ch.channelId, ch.handle);
      total += res.syncedCount;
    } catch {
      // continue syncing remaining channels
    }
  }
  return total;
}

export function removePublicYouTubeChannel(channelId: string): boolean {
  const db = getDb();
  const res = db
    .prepare("DELETE FROM youtube_channels WHERE channel_id = ?")
    .run(channelId);
  return Number(res.changes) > 0;
}
