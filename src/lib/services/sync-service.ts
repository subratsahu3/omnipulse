import crypto from "node:crypto";
import { getAdapter } from "../adapters/registry";
import { getDb } from "../db";
import { PLATFORM_ORDER } from "../platforms";
import type { PlatformId, SyncLog } from "../types";
import { getAccountWithContext } from "./accounts-service";
import {
  listPublicYouTubeChannels,
  syncAllPublicYouTubeChannels,
} from "./youtube-public-service";

export interface PlatformSyncSummary {
  platform: PlatformId;
  ok: boolean;
  itemsSynced: number;
  message: string;
}

export async function syncPlatform(
  platform: PlatformId,
): Promise<PlatformSyncSummary> {
  const db = getDb();
  const resolved = getAccountWithContext(platform);
  if (!resolved) {
    if (platform === "youtube" && listPublicYouTubeChannels().length > 0) {
      const count = await syncAllPublicYouTubeChannels();
      return {
        platform,
        ok: true,
        itemsSynced: count,
        message: `Synced ${count} videos from connected public YouTube channels`,
      };
    }
    return {
      platform,
      ok: false,
      itemsSynced: 0,
      message: `${platform} is not connected`,
    };
  }

  const adapter = getAdapter(platform);
  const now = new Date().toISOString();

  try {
    const items = await adapter.syncMedia(resolved.context);

    const upsert = db.prepare(`
      INSERT INTO media_assets (
        id, title, author_name, description, platform, source_kind, media_kind,
        license_type, download_allowed, file_name, mime_type, file_size,
        duration_seconds, width, height, remote_url, embed_id, embed_type,
        thumbnail_url, views, is_live, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, 0, NULL, NULL, NULL, ?, ?, ?, ?, 1, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        title = excluded.title,
        description = excluded.description,
        remote_url = excluded.remote_url,
        thumbnail_url = excluded.thumbnail_url,
        is_live = excluded.is_live
    `);

    for (const item of items) {
      upsert.run(
        item.id,
        item.title,
        item.authorName,
        item.description,
        item.platform,
        item.sourceKind,
        item.mediaKind,
        item.licenseType,
        item.downloadAllowed ? 1 : 0,
        item.mimeType,
        item.remoteUrl,
        item.embedId,
        item.embedType,
        item.thumbnailUrl,
        item.isLive ? 1 : 0,
        item.publishedAt || now,
      );
    }

    db.prepare(
      "UPDATE accounts SET last_synced_at = ?, updated_at = ? WHERE id = ?",
    ).run(now, now, resolved.account.id);

    const message = `Synced ${items.length} live ${platform} item(s)`;
    db.prepare(
      "INSERT INTO sync_logs (id, platform, status, items_synced, message, created_at) VALUES (?, ?, 'success', ?, ?, ?)",
    ).run(
      `log_${crypto.randomBytes(5).toString("hex")}`,
      platform,
      items.length,
      message,
      now,
    );

    return {
      platform,
      ok: true,
      itemsSynced: items.length,
      message,
    };
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : "Unknown sync error";
    db.prepare(
      "INSERT INTO sync_logs (id, platform, status, items_synced, message, created_at) VALUES (?, ?, 'error', 0, ?, ?)",
    ).run(
      `log_${crypto.randomBytes(5).toString("hex")}`,
      platform,
      errMsg,
      now,
    );

    return {
      platform,
      ok: false,
      itemsSynced: 0,
      message: errMsg,
    };
  }
}

export async function syncAllConnectedPlatforms(): Promise<
  PlatformSyncSummary[]
> {
  return Promise.all(PLATFORM_ORDER.map((platform) => syncPlatform(platform)));
}

export function listRecentSyncLogs(limit = 10): SyncLog[] {
  const db = getDb();
  const rows = db
    .prepare(
      "SELECT id, platform, status, items_synced, message, created_at FROM sync_logs ORDER BY created_at DESC LIMIT ?",
    )
    .all(limit) as Array<{
    id: string;
    platform: PlatformId;
    status: "success" | "error";
    items_synced: number;
    message: string;
    created_at: string;
  }>;

  return rows.map((r) => ({
    id: r.id,
    platform: r.platform,
    status: r.status,
    itemsSynced: r.items_synced,
    message: r.message,
    createdAt: r.created_at,
  }));
}
