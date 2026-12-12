import { getDb } from "../db";
import type { MediaAsset, WatchHistoryEntry } from "../types";
import { listMediaAssets } from "./media-service";

export function recordWatchProgress(params: {
  assetId: string;
  positionSeconds?: number;
  durationSeconds?: number | null;
}): WatchHistoryEntry {
  const db = getDb();
  const now = new Date().toISOString();
  const pos = Math.max(0, Number(params.positionSeconds || 0));
  const dur =
    params.durationSeconds !== undefined && params.durationSeconds !== null
      ? Math.max(0, Number(params.durationSeconds))
      : null;

  db.prepare(
    `
    INSERT INTO watch_history (asset_id, position_seconds, duration_seconds, is_favorite, last_watched_at)
    VALUES (?, ?, ?, 0, ?)
    ON CONFLICT(asset_id) DO UPDATE SET
      position_seconds = excluded.position_seconds,
      duration_seconds = COALESCE(excluded.duration_seconds, watch_history.duration_seconds),
      last_watched_at = excluded.last_watched_at
  `,
  ).run(params.assetId, pos, dur, now);

  return getWatchHistoryEntry(params.assetId)!;
}

export function toggleFavorite(assetId: string): WatchHistoryEntry {
  const db = getDb();
  const now = new Date().toISOString();
  const existing = getWatchHistoryEntry(assetId);
  if (!existing) {
    db.prepare(
      `
      INSERT INTO watch_history (asset_id, position_seconds, duration_seconds, is_favorite, last_watched_at)
      VALUES (?, 0, NULL, 1, ?)
    `,
    ).run(assetId, now);
  } else {
    db.prepare(
      `
      UPDATE watch_history
      SET is_favorite = CASE WHEN is_favorite = 1 THEN 0 ELSE 1 END
      WHERE asset_id = ?
    `,
    ).run(assetId);
  }
  return getWatchHistoryEntry(assetId)!;
}

export function getWatchHistoryEntry(assetId: string): WatchHistoryEntry | null {
  const db = getDb();
  const row = db
    .prepare("SELECT * FROM watch_history WHERE asset_id = ?")
    .get(assetId) as
    | {
        asset_id: string;
        position_seconds: number;
        duration_seconds: number | null;
        is_favorite: number;
        last_watched_at: string;
      }
    | undefined;
  if (!row) return null;
  return {
    assetId: row.asset_id,
    positionSeconds: row.position_seconds,
    durationSeconds: row.duration_seconds,
    isFavorite: row.is_favorite === 1,
    lastWatchedAt: row.last_watched_at,
  };
}

export function listLibraryState(): {
  history: Array<WatchHistoryEntry & { asset: MediaAsset }>;
  favorites: Array<WatchHistoryEntry & { asset: MediaAsset }>;
  favoriteIds: string[];
} {
  const db = getDb();
  const rows = db
    .prepare("SELECT * FROM watch_history ORDER BY last_watched_at DESC")
    .all() as Array<{
    asset_id: string;
    position_seconds: number;
    duration_seconds: number | null;
    is_favorite: number;
    last_watched_at: string;
  }>;

  const allAssets = listMediaAssets();
  const byId = new Map(allAssets.map((a) => [a.id, a]));

  const joined: Array<WatchHistoryEntry & { asset: MediaAsset }> = [];
  for (const r of rows) {
    const asset = byId.get(r.asset_id);
    if (!asset) continue;
    joined.push({
      assetId: r.asset_id,
      positionSeconds: r.position_seconds,
      durationSeconds: r.duration_seconds,
      isFavorite: r.is_favorite === 1,
      lastWatchedAt: r.last_watched_at,
      asset,
    });
  }

  const favorites = joined.filter((j) => j.isFavorite);
  return {
    history: joined.slice(0, 30),
    favorites,
    favoriteIds: favorites.map((f) => f.assetId),
  };
}
