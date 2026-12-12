import crypto from "node:crypto";
import { getDb } from "../db";
import type { M3uChannel, M3uPlaylist } from "../types";
import { isSafePublicHttpUrl } from "./media-service";

export interface ParsedM3uChannel {
  name: string;
  groupTitle: string;
  logoUrl: string | null;
  streamUrl: string;
  tvgId: string | null;
}

function extractAttr(line: string, attr: string): string | null {
  const re = new RegExp(`${attr}="([^"]*)"`, "i");
  const m = re.exec(line);
  return m?.[1]?.trim() || null;
}

export function parseM3uPlaylist(rawText: string): ParsedM3uChannel[] {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const channels: ParsedM3uChannel[] = [];
  let pendingMeta: {
    name: string;
    groupTitle: string;
    logoUrl: string | null;
    tvgId: string | null;
  } | null = null;

  for (const line of lines) {
    if (line.startsWith("#EXTM3U")) continue;

    if (line.startsWith("#EXTINF")) {
      const commaIdx = line.indexOf(",");
      const name =
        commaIdx >= 0 ? line.slice(commaIdx + 1).trim() : "Live Channel";
      pendingMeta = {
        name: name || "Live Channel",
        groupTitle: extractAttr(line, "group-title") || "General",
        logoUrl: extractAttr(line, "tvg-logo"),
        tvgId: extractAttr(line, "tvg-id"),
      };
      continue;
    }

    if (line.startsWith("#")) continue;

    if (isSafePublicHttpUrl(line)) {
      channels.push({
        name: pendingMeta?.name || line.split("/").pop() || "Live Stream",
        groupTitle: pendingMeta?.groupTitle || "General",
        logoUrl: pendingMeta?.logoUrl || null,
        streamUrl: line,
        tvgId: pendingMeta?.tvgId || null,
      });
    }
    pendingMeta = null;
  }

  return channels.slice(0, 500);
}

export async function importM3uPlaylist(params: {
  name: string;
  url?: string;
  rawText?: string;
}): Promise<{ playlist: M3uPlaylist; channels: M3uChannel[] }> {
  let content = params.rawText?.trim() || "";
  const sourceUrl = params.url?.trim() || null;

  if (!content && sourceUrl) {
    if (!isSafePublicHttpUrl(sourceUrl)) {
      throw new Error("Please enter a valid public http(s) M3U URL.");
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10_000);
    try {
      const res = await fetch(sourceUrl, { signal: controller.signal });
      if (!res.ok) {
        throw new Error(`Failed to fetch M3U playlist (${res.status}).`);
      }
      content = await res.text();
    } finally {
      clearTimeout(timer);
    }
  }

  if (!content) {
    throw new Error("Provide an M3U playlist URL or paste #EXTM3U text.");
  }

  const parsed = parseM3uPlaylist(content);
  if (parsed.length === 0) {
    throw new Error("No valid http(s) streams found in the M3U playlist.");
  }

  const db = getDb();
  const playlistId = `m3u_${crypto.randomBytes(5).toString("hex")}`;
  const now = new Date().toISOString();
  const title = params.name.trim() || "Live TV Playlist";

  db.prepare(
    `
    INSERT INTO m3u_playlists (id, name, source_url, channel_count, created_at)
    VALUES (?, ?, ?, ?, ?)
  `,
  ).run(playlistId, title, sourceUrl, parsed.length, now);

  const insertChannel = db.prepare(`
    INSERT INTO m3u_channels (
      id, playlist_id, name, group_title, logo_url, stream_url, tvg_id,
      is_favorite, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)
  `);

  for (let i = 0; i < parsed.length; i++) {
    const ch = parsed[i];
    insertChannel.run(
      `ch_${playlistId}_${i}`,
      playlistId,
      ch.name,
      ch.groupTitle,
      ch.logoUrl,
      ch.streamUrl,
      ch.tvgId,
      now,
    );
  }

  const playlists = listM3uPlaylists();
  const playlist = playlists.find((p) => p.id === playlistId)!;
  const channels = listM3uChannels({ playlistId });
  return { playlist, channels };
}

export function listM3uPlaylists(): M3uPlaylist[] {
  const db = getDb();
  const rows = db
    .prepare("SELECT * FROM m3u_playlists ORDER BY created_at DESC")
    .all() as Array<{
    id: string;
    name: string;
    source_url: string | null;
    channel_count: number;
    created_at: string;
  }>;
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    sourceUrl: r.source_url,
    channelCount: r.channel_count,
    createdAt: r.created_at,
  }));
}

export function listM3uChannels(filters?: {
  playlistId?: string;
  group?: string;
  search?: string;
}): M3uChannel[] {
  const db = getDb();
  const conditions: string[] = [];
  const params: unknown[] = [];

  if (filters?.playlistId && filters.playlistId !== "all") {
    conditions.push("playlist_id = ?");
    params.push(filters.playlistId);
  }
  if (filters?.group && filters.group !== "all") {
    conditions.push("group_title = ?");
    params.push(filters.group);
  }
  if (filters?.search?.trim()) {
    conditions.push("(LOWER(name) LIKE ? OR LOWER(group_title) LIKE ?)");
    const q = `%${filters.search.trim().toLowerCase()}%`;
    params.push(q, q);
  }

  const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
  const rows = db
    .prepare(
      `SELECT * FROM m3u_channels ${where} ORDER BY is_favorite DESC, name ASC LIMIT 300`,
    )
    .all(...params) as Array<{
    id: string;
    playlist_id: string;
    name: string;
    group_title: string;
    logo_url: string | null;
    stream_url: string;
    tvg_id: string | null;
    is_favorite: number;
    created_at: string;
  }>;

  return rows.map((r) => ({
    id: r.id,
    playlistId: r.playlist_id,
    name: r.name,
    groupTitle: r.group_title,
    logoUrl: r.logo_url,
    streamUrl: r.stream_url,
    tvgId: r.tvg_id,
    isFavorite: r.is_favorite === 1,
    createdAt: r.created_at,
  }));
}

export function toggleM3uFavorite(id: string): M3uChannel | null {
  const db = getDb();
  db.prepare(
    "UPDATE m3u_channels SET is_favorite = CASE WHEN is_favorite = 1 THEN 0 ELSE 1 END WHERE id = ?",
  ).run(id);
  const channels = listM3uChannels();
  return channels.find((c) => c.id === id) || null;
}

export function deleteM3uPlaylist(id: string): boolean {
  const db = getDb();
  const res = db.prepare("DELETE FROM m3u_playlists WHERE id = ?").run(id);
  return Number(res.changes) > 0;
}
