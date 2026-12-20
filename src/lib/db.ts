import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { seedMediaIfEmpty } from "./seed";

const globalForDb = globalThis as unknown as {
  __omnipulseDb?: DatabaseSync;
  __omnipulseDbPath?: string;
};

export function getDbPath(): string {
  if (process.env.OMNIPULSE_DB_PATH) {
    return process.env.OMNIPULSE_DB_PATH;
  }
  return path.join(process.cwd(), "data", "omnipulse.db");
}

function initSchema(db: DatabaseSync): void {
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS accounts (
      id TEXT PRIMARY KEY,
      platform TEXT NOT NULL UNIQUE,
      external_account_id TEXT NOT NULL,
      handle TEXT NOT NULL,
      display_name TEXT NOT NULL,
      avatar_url TEXT NOT NULL,
      follower_count INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'disconnected',
      scopes TEXT NOT NULL DEFAULT '[]',
      access_token_enc TEXT,
      refresh_token_enc TEXT,
      token_expires_at TEXT,
      last_synced_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS media_assets (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      author_name TEXT NOT NULL DEFAULT '',
      description TEXT NOT NULL DEFAULT '',
      platform TEXT NOT NULL,
      source_kind TEXT NOT NULL,
      media_kind TEXT NOT NULL,
      license_type TEXT NOT NULL,
      download_allowed INTEGER NOT NULL DEFAULT 0,
      file_name TEXT,
      mime_type TEXT,
      file_size INTEGER NOT NULL DEFAULT 0,
      duration_seconds REAL,
      width INTEGER,
      height INTEGER,
      remote_url TEXT,
      embed_id TEXT,
      embed_type TEXT,
      thumbnail_url TEXT,
      views INTEGER NOT NULL DEFAULT 0,
      is_live INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_media_created
      ON media_assets(created_at DESC);

    CREATE TABLE IF NOT EXISTS sync_logs (
      id TEXT PRIMARY KEY,
      platform TEXT NOT NULL,
      status TEXT NOT NULL,
      items_synced INTEGER NOT NULL DEFAULT 0,
      message TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS app_secrets (
      key TEXT PRIMARY KEY,
      value_enc TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS youtube_channels (
      id TEXT PRIMARY KEY,
      channel_id TEXT NOT NULL UNIQUE,
      handle TEXT NOT NULL,
      title TEXT NOT NULL,
      last_synced_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS watch_history (
      asset_id TEXT PRIMARY KEY,
      position_seconds REAL NOT NULL DEFAULT 0,
      duration_seconds REAL,
      is_favorite INTEGER NOT NULL DEFAULT 0,
      last_watched_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS m3u_playlists (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      source_url TEXT,
      channel_count INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS m3u_channels (
      id TEXT PRIMARY KEY,
      playlist_id TEXT NOT NULL,
      name TEXT NOT NULL,
      group_title TEXT NOT NULL DEFAULT 'General',
      logo_url TEXT,
      stream_url TEXT NOT NULL,
      tvg_id TEXT,
      is_favorite INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      FOREIGN KEY (playlist_id) REFERENCES m3u_playlists(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_m3u_playlist_group
      ON m3u_channels(playlist_id, group_title);

    CREATE TABLE IF NOT EXISTS visitor_events (
      id TEXT PRIMARY KEY,
      visitor_id TEXT NOT NULL,
      event_type TEXT NOT NULL,
      page_path TEXT NOT NULL DEFAULT '/',
      media_title TEXT NOT NULL DEFAULT '',
      media_id TEXT NOT NULL DEFAULT '',
      platform TEXT NOT NULL DEFAULT '',
      browser TEXT NOT NULL DEFAULT 'Unknown',
      os TEXT NOT NULL DEFAULT 'Unknown',
      device_type TEXT NOT NULL DEFAULT 'Desktop',
      screen_size TEXT NOT NULL DEFAULT '',
      timezone TEXT NOT NULL DEFAULT '',
      language TEXT NOT NULL DEFAULT '',
      referrer TEXT NOT NULL DEFAULT '',
      ip_masked TEXT NOT NULL DEFAULT '',
      source_host TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_visitor_events_created
      ON visitor_events(created_at DESC);

    CREATE INDEX IF NOT EXISTS idx_visitor_events_visitor
      ON visitor_events(visitor_id, created_at DESC);

    CREATE TABLE IF NOT EXISTS admin_users (
      id TEXT PRIMARY KEY,
      username TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'admin',
      session_version INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
  `);

  const cols = db
    .prepare("PRAGMA table_info(visitor_events)")
    .all() as Array<{ name: string }>;
  if (!cols.some((c) => c.name === "region")) {
    db.exec(
      "ALTER TABLE visitor_events ADD COLUMN region TEXT NOT NULL DEFAULT '';",
    );
  }
}

export function getDb(): DatabaseSync {
  const targetPath = getDbPath();
  if (
    globalForDb.__omnipulseDb &&
    globalForDb.__omnipulseDbPath === targetPath
  ) {
    return globalForDb.__omnipulseDb;
  }

  if (targetPath !== ":memory:") {
    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  }

  const db = new DatabaseSync(targetPath);
  initSchema(db);
  seedMediaIfEmpty(db);

  globalForDb.__omnipulseDb = db;
  globalForDb.__omnipulseDbPath = targetPath;
  return db;
}

export function resetDbForTests(): void {
  if (globalForDb.__omnipulseDb) {
    try {
      globalForDb.__omnipulseDb.close();
    } catch {
      // ignore close errors
    }
    globalForDb.__omnipulseDb = undefined;
    globalForDb.__omnipulseDbPath = undefined;
  }
}
