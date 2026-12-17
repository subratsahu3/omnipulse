import { execFile } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import { getDb } from "../db";
import type {
  MediaAsset,
  MediaAssetKind,
  MediaLicenseType,
  MediaSourceKind,
  PlatformId,
} from "../types";

const execFileAsync = promisify(execFile);

interface MediaRow {
  id: string;
  title: string;
  author_name: string;
  description: string;
  platform: PlatformId;
  source_kind: MediaSourceKind;
  media_kind: MediaAssetKind;
  license_type: MediaLicenseType;
  download_allowed: number;
  file_name: string | null;
  mime_type: string | null;
  file_size: number;
  duration_seconds: number | null;
  width: number | null;
  height: number | null;
  remote_url: string | null;
  embed_id: string | null;
  embed_type: "video" | "short" | "live" | "reel" | "post" | null;
  thumbnail_url: string | null;
  views: number;
  is_live: number;
  created_at: string;
}

const ALLOWED_EXTENSIONS: Record<
  string,
  { mime: string; kind: MediaAssetKind }
> = {
  ".mp4": { mime: "video/mp4", kind: "video" },
  ".webm": { mime: "video/webm", kind: "video" },
  ".mov": { mime: "video/quicktime", kind: "video" },
  ".mp3": { mime: "audio/mpeg", kind: "audio" },
  ".m4a": { mime: "audio/mp4", kind: "audio" },
  ".wav": { mime: "audio/wav", kind: "audio" },
};

function mapMediaRow(row: MediaRow): MediaAsset {
  return {
    id: row.id,
    title: row.title,
    authorName: row.author_name,
    description: row.description,
    platform: row.platform,
    sourceKind: row.source_kind,
    mediaKind: row.media_kind,
    licenseType: row.license_type,
    downloadAllowed: row.download_allowed === 1,
    fileName: row.file_name,
    mimeType: row.mime_type,
    fileSize: row.file_size,
    durationSeconds: row.duration_seconds,
    width: row.width,
    height: row.height,
    remoteUrl: row.remote_url,
    embedId: row.embed_id,
    embedType: row.embed_type,
    thumbnailUrl: row.thumbnail_url,
    views: row.views,
    isLive: row.is_live === 1,
    createdAt: row.created_at,
  };
}

export function getVaultDir(): string {
  const dir =
    process.env.OMNIPULSE_VAULT_DIR || path.join(process.cwd(), "data", "vault");
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export function resolveSafeVaultPath(fileName: string): string {
  const vaultRoot = path.resolve(getVaultDir());
  const cleanName = path.basename(fileName);
  const target = path.resolve(vaultRoot, cleanName);
  if (!target.startsWith(vaultRoot + path.sep)) {
    throw new Error("Invalid vault file path");
  }
  return target;
}

let cachedFfmpegAvailable: boolean | null = null;

export async function isFfmpegAvailable(): Promise<boolean> {
  if (cachedFfmpegAvailable !== null) return cachedFfmpegAvailable;
  try {
    await execFileAsync("ffmpeg", ["-version"], { timeout: 4000 });
    cachedFfmpegAvailable = true;
  } catch {
    cachedFfmpegAvailable = false;
  }
  return cachedFfmpegAvailable;
}

async function probeMedia(filePath: string): Promise<{
  durationSeconds: number | null;
  width: number | null;
  height: number | null;
}> {
  try {
    const { stdout } = await execFileAsync(
      "ffprobe",
      [
        "-v",
        "quiet",
        "-print_format",
        "json",
        "-show_format",
        "-show_streams",
        filePath,
      ],
      { timeout: 6000 },
    );
    const parsed = JSON.parse(stdout) as {
      format?: { duration?: string };
      streams?: Array<{ width?: number; height?: number }>;
    };
    const videoStream = parsed.streams?.find((s) => s.width && s.height);
    const dur = parsed.format?.duration
      ? Number(Number(parsed.format.duration).toFixed(1))
      : null;
    return {
      durationSeconds: Number.isFinite(dur) ? dur : null,
      width: videoStream?.width || null,
      height: videoStream?.height || null,
    };
  } catch {
    return { durationSeconds: null, width: null, height: null };
  }
}

export function parseYouTubeUrl(
  rawUrl: string,
): { embedId: string; embedType: "video" | "short" | "live" } | null {
  try {
    const url = new URL(rawUrl);
    const host = url.hostname.replace(/^www\./, "").toLowerCase();
    if (host === "youtu.be") {
      const id = url.pathname.slice(1).split("/")[0];
      return id ? { embedId: id, embedType: "video" } : null;
    }
    if (
      host === "youtube.com" ||
      host === "m.youtube.com" ||
      host === "music.youtube.com" ||
      host === "youtube-nocookie.com"
    ) {
      if (url.pathname.startsWith("/shorts/")) {
        const id = url.pathname.split("/")[2];
        return id ? { embedId: id, embedType: "short" } : null;
      }
      if (url.pathname.startsWith("/live/")) {
        const id = url.pathname.split("/")[2];
        return id ? { embedId: id, embedType: "live" } : null;
      }
      if (url.pathname.startsWith("/embed/")) {
        const id = url.pathname.split("/")[2];
        return id ? { embedId: id, embedType: "video" } : null;
      }
      const v = url.searchParams.get("v");
      return v ? { embedId: v, embedType: "video" } : null;
    }
    return null;
  } catch {
    return null;
  }
}

export function parseInstagramUrl(
  rawUrl: string,
): { embedId: string; embedType: "reel" | "post" } | null {
  try {
    const url = new URL(rawUrl);
    const host = url.hostname.replace(/^www\./, "").toLowerCase();
    if (host !== "instagram.com" && host !== "m.instagram.com") {
      return null;
    }
    const parts = url.pathname.split("/").filter(Boolean);
    if (parts.length >= 2 && (parts[0] === "reel" || parts[0] === "reels")) {
      return { embedId: parts[1], embedType: "reel" };
    }
    if (parts.length >= 2 && (parts[0] === "p" || parts[0] === "tv")) {
      return { embedId: parts[1], embedType: "post" };
    }
    // Support /<username>/reel/<id> and /share/reel/<id>
    if (parts.length >= 3 && (parts[1] === "reel" || parts[1] === "reels")) {
      return { embedId: parts[2], embedType: "reel" };
    }
    if (parts.length >= 3 && parts[1] === "p") {
      return { embedId: parts[2], embedType: "post" };
    }
    return null;
  } catch {
    return null;
  }
}

export function isSafePublicHttpUrl(rawUrl: string): boolean {
  try {
    const u = new URL(rawUrl);
    if (u.protocol !== "https:" && u.protocol !== "http:") return false;
    const host = u.hostname.toLowerCase();
    if (
      host === "localhost" ||
      host === "::1" ||
      host.endsWith(".local") ||
      host.startsWith("127.") ||
      host.startsWith("10.") ||
      host.startsWith("192.168.") ||
      host.startsWith("169.254.")
    ) {
      return false;
    }
    if (/^172\.(1[6-9]|2\d|3[01])\./.test(host)) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

async function fetchYouTubeOEmbed(
  videoUrl: string,
): Promise<{ title?: string; author_name?: string; thumbnail_url?: string } | null> {
  try {
    const controller = new AbortController();
    const t = setTimeout(() => controller.abort(), 5000);
    try {
      const res = await fetch(
        `https://www.youtube.com/oembed?url=${encodeURIComponent(videoUrl)}&format=json`,
        { signal: controller.signal },
      );
      if (!res.ok) return null;
      return (await res.json()) as {
        title?: string;
        author_name?: string;
        thumbnail_url?: string;
      };
    } finally {
      clearTimeout(t);
    }
  } catch {
    return null;
  }
}

export function listMediaAssets(filters?: {
  platform?: string;
  downloadableOnly?: boolean;
  mediaKind?: string;
  search?: string;
}): MediaAsset[] {
  const db = getDb();
  const conditions: string[] = [];
  const params: unknown[] = [];

  if (filters?.platform && filters.platform !== "all") {
    conditions.push("platform = ?");
    params.push(filters.platform);
  }
  if (filters?.downloadableOnly) {
    conditions.push("download_allowed = 1");
  }
  if (filters?.mediaKind && filters.mediaKind !== "all") {
    conditions.push("media_kind = ?");
    params.push(filters.mediaKind);
  }
  if (filters?.search?.trim()) {
    conditions.push(
      "(LOWER(title) LIKE ? OR LOWER(author_name) LIKE ? OR LOWER(description) LIKE ?)",
    );
    const q = `%${filters.search.trim().toLowerCase()}%`;
    params.push(q, q, q);
  }

  const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
  const rows = db
    .prepare(`SELECT * FROM media_assets ${where} ORDER BY created_at DESC`)
    .all(...params) as unknown as MediaRow[];
  return rows.map(mapMediaRow);
}

export function getMediaAssetById(id: string): MediaAsset | null {
  const db = getDb();
  const row = db
    .prepare("SELECT * FROM media_assets WHERE id = ?")
    .get(id) as MediaRow | undefined;
  return row ? mapMediaRow(row) : null;
}

export function incrementMediaViews(id: string): void {
  const db = getDb();
  db.prepare("UPDATE media_assets SET views = views + 1 WHERE id = ?").run(id);
}

export async function saveUploadedMedia(params: {
  fileName: string;
  buffer: Buffer;
  title: string;
  description: string;
  platform: PlatformId;
  mediaKindOverride?: MediaAssetKind;
}): Promise<MediaAsset> {
  const ext = path.extname(params.fileName).toLowerCase();
  const allowed = ALLOWED_EXTENSIONS[ext];
  if (!allowed) {
    throw new Error(
      `Unsupported media format "${ext}". Allowed: ${Object.keys(ALLOWED_EXTENSIONS).join(", ")}`,
    );
  }
  if (params.buffer.byteLength === 0) {
    throw new Error("Uploaded media file is empty.");
  }
  if (params.buffer.byteLength > 250 * 1024 * 1024) {
    throw new Error("Media file exceeds 250MB upload limit.");
  }

  const id = `media_${crypto.randomBytes(5).toString("hex")}`;
  const storedFileName = `${id}${ext}`;
  const targetPath = resolveSafeVaultPath(storedFileName);
  fs.writeFileSync(targetPath, params.buffer);

  const probe = await probeMedia(targetPath);
  const mediaKind: MediaAssetKind =
    params.mediaKindOverride ||
    (probe.height && probe.width && probe.height > probe.width
      ? "short"
      : allowed.kind);

  const now = new Date().toISOString();
  const db = getDb();
  db.prepare(
    `
    INSERT INTO media_assets (
      id, title, author_name, description, platform, source_kind, media_kind,
      license_type, download_allowed, file_name, mime_type, file_size,
      duration_seconds, width, height, remote_url, embed_id, embed_type,
      thumbnail_url, views, is_live, created_at
    ) VALUES (?, ?, 'Creator Vault', ?, ?, 'vault_file', ?, 'creator-owned', 1, ?, ?, ?, ?, ?, ?, NULL, NULL, NULL, NULL, 1, 0, ?)
  `,
  ).run(
    id,
    params.title.trim() || path.basename(params.fileName, ext),
    params.description.trim(),
    params.platform,
    mediaKind,
    storedFileName,
    allowed.mime,
    params.buffer.byteLength,
    probe.durationSeconds,
    probe.width,
    probe.height,
    now,
  );

  return getMediaAssetById(id)!;
}

export async function registerLiveUrl(input: {
  url: string;
  title?: string;
  authorName?: string;
  description?: string;
  platform?: PlatformId;
  licenseType?: MediaLicenseType;
  isLive?: boolean;
}): Promise<MediaAsset> {
  const rawUrl = input.url.trim();
  if (!isSafePublicHttpUrl(rawUrl)) {
    throw new Error("Please provide a valid public http(s) URL.");
  }

  const db = getDb();
  const now = new Date().toISOString();

  // 1. Live YouTube Video, Shorts, or Live Stream URL
  const yt = parseYouTubeUrl(rawUrl);
  if (yt) {
    // Only call oEmbed when title wasn't already supplied (e.g. direct URL paste), with fast 2.5s budget
    const oembed = input.title?.trim()
      ? null
      : await fetchYouTubeOEmbed(rawUrl);
    const id = `yt_${yt.embedId}`;
    const isLive = Boolean(input.isLive || yt.embedType === "live");
    const mediaKind: MediaAssetKind =
      yt.embedType === "short" ? "short" : isLive ? "live" : "video";
    const resolvedTitle =
      input.title?.trim() ||
      oembed?.title ||
      `YouTube ${yt.embedType === "short" ? "Short" : isLive ? "Live" : "Video"}`;

    db.prepare(
      `
      INSERT INTO media_assets (
        id, title, author_name, description, platform, source_kind, media_kind,
        license_type, download_allowed, file_name, mime_type, file_size,
        duration_seconds, width, height, remote_url, embed_id, embed_type,
        thumbnail_url, views, is_live, created_at
      ) VALUES (?, ?, ?, ?, 'youtube', 'youtube_embed', ?, 'official-embed', 0, NULL, 'text/html', 0, NULL, ?, ?, ?, ?, ?, ?, 1, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        title = excluded.title,
        author_name = excluded.author_name,
        is_live = excluded.is_live
    `,
    ).run(
      id,
      resolvedTitle,
      input.authorName?.trim() || oembed?.author_name || "YouTube",
      input.description?.trim() ||
        "Official privacy-enhanced YouTube player (youtube-nocookie.com).",
      mediaKind,
      yt.embedType === "short" ? 1080 : 1920,
      yt.embedType === "short" ? 1920 : 1080,
      rawUrl,
      yt.embedId,
      yt.embedType,
      oembed?.thumbnail_url ||
        `https://i.ytimg.com/vi/${yt.embedId}/hqdefault.jpg`,
      isLive ? 1 : 0,
      now,
    );

    return getMediaAssetById(id)!;
  }

  // 2. Live Instagram Reel or Post URL
  const ig = parseInstagramUrl(rawUrl);
  if (ig) {
    const id = `ig_${ig.embedId}`;
    db.prepare(
      `
      INSERT INTO media_assets (
        id, title, author_name, description, platform, source_kind, media_kind,
        license_type, download_allowed, file_name, mime_type, file_size,
        duration_seconds, width, height, remote_url, embed_id, embed_type,
        thumbnail_url, views, is_live, created_at
      ) VALUES (?, ?, ?, ?, 'instagram', 'instagram_embed', ?, 'official-embed', 0, NULL, 'text/html', 0, NULL, 1080, 1920, ?, ?, ?, NULL, 1, 0, ?)
      ON CONFLICT(id) DO UPDATE SET
        title = excluded.title
    `,
    ).run(
      id,
      input.title?.trim() ||
        (ig.embedType === "reel" ? "Instagram Reel" : "Instagram Post"),
      input.authorName?.trim() || "Instagram",
      input.description?.trim() ||
        "Official Instagram embed player. Connect your Instagram Business/Creator account on /connect to sync & download your own Reels & Posts.",
      ig.embedType === "reel" ? "short" : "post",
      rawUrl,
      ig.embedId,
      ig.embedType,
      now,
    );

    return getMediaAssetById(id)!;
  }

  // 3. Creator-owned / Creative-Commons direct media file URL (.mp4, .mp3, etc.)
  const license = input.licenseType || "creator-owned";
  if (license === "official-embed") {
    throw new Error(
      "URL must be a YouTube (watch/shorts/live) or Instagram (reel/p) link, or a direct creator-owned/Creative Commons media URL.",
    );
  }

  const ext = path.extname(new URL(rawUrl).pathname).toLowerCase();
  const inferred = ALLOWED_EXTENSIONS[ext] || {
    mime: "video/mp4",
    kind: "video" as MediaAssetKind,
  };
  const id = `media_${crypto.randomBytes(5).toString("hex")}`;

  db.prepare(
    `
    INSERT INTO media_assets (
      id, title, author_name, description, platform, source_kind, media_kind,
      license_type, download_allowed, file_name, mime_type, file_size,
      duration_seconds, width, height, remote_url, embed_id, embed_type,
      thumbnail_url, views, is_live, created_at
    ) VALUES (?, ?, ?, ?, ?, 'direct_url', ?, ?, 1, NULL, ?, 0, NULL, NULL, NULL, ?, NULL, NULL, NULL, 1, 0, ?)
  `,
  ).run(
    id,
    input.title?.trim() || "Creator Direct Media Stream",
    input.authorName?.trim() || "Creator Direct",
    input.description?.trim() ||
      "Direct creator-owned / open-licensed media stream with best-quality video & audio download.",
    input.platform || "youtube",
    inferred.kind,
    license,
    inferred.mime,
    rawUrl,
    now,
  );

  return getMediaAssetById(id)!;
}

export function deleteMediaAsset(id: string): boolean {
  const db = getDb();
  const asset = getMediaAssetById(id);
  if (!asset) return false;

  if (asset.fileName) {
    try {
      const target = resolveSafeVaultPath(asset.fileName);
      if (fs.existsSync(target)) fs.unlinkSync(target);
    } catch {
      // ignore missing file
    }
  }
  const res = db.prepare("DELETE FROM media_assets WHERE id = ?").run(id);
  return Number(res.changes) > 0;
}

export async function prepareDownloadFile(params: {
  asset: MediaAsset;
  format: "original" | "mp3" | "m4a" | "mp4";
  quality: "best" | "720p" | "480p";
}): Promise<{
  filePath?: string;
  remoteUrl?: string;
  downloadName: string;
  mimeType: string;
}> {
  const { asset, format, quality } = params;
  if (!asset.downloadAllowed) {
    throw new Error(
      "Direct downloading is only enabled for creator-uploaded Vault assets, connected Instagram Graph account media, and creator-owned/Creative Commons direct URLs.",
    );
  }

  const slug =
    asset.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 48) || asset.id;

  const sourceInput = asset.fileName
    ? resolveSafeVaultPath(asset.fileName)
    : asset.remoteUrl;

  if (!sourceInput) {
    throw new Error("Media source unavailable.");
  }

  const isHlsSource = sourceInput.toLowerCase().includes(".m3u8");
  const hasFfmpeg = await isFfmpegAvailable();

  if (
    asset.sourceKind === "vault_file" &&
    asset.fileName &&
    (format === "original" || (format === "mp4" && quality === "best"))
  ) {
    const ext = path.extname(asset.fileName) || ".mp4";
    return {
      filePath: resolveSafeVaultPath(asset.fileName),
      downloadName: `${slug}-best${ext}`,
      mimeType: asset.mimeType || "application/octet-stream",
    };
  }

  if (
    (asset.sourceKind === "direct_url" || asset.sourceKind === "instagram_graph") &&
    asset.remoteUrl &&
    !isHlsSource &&
    (format === "original" || (format === "mp4" && quality === "best"))
  ) {
    if (!isSafePublicHttpUrl(asset.remoteUrl)) {
      throw new Error("Blocked unsafe remote media URL.");
    }
    let rawExt = "";
    try {
      rawExt = path.extname(new URL(asset.remoteUrl).pathname).toLowerCase();
    } catch {
      rawExt = "";
    }
    const safeExt =
      ALLOWED_EXTENSIONS[rawExt] ? rawExt : ".mp4";
    return {
      remoteUrl: asset.remoteUrl,
      downloadName: `${slug}-best${safeExt}`,
      mimeType: asset.mimeType || ALLOWED_EXTENSIONS[safeExt]?.mime || "video/mp4",
    };
  }

  if (!hasFfmpeg) {
    if (isHlsSource && asset.remoteUrl) {
      throw new Error(
        "Downloading .m3u8 HLS streams as MP4 requires ffmpeg on PATH.",
      );
    }
    throw new Error(
      "Server-side audio extraction / quality scaling requires ffmpeg on PATH. Download Original Best Quality instead.",
    );
  }

  const cacheDir = path.join(getVaultDir(), ".cache");
  fs.mkdirSync(cacheDir, { recursive: true });
  const targetExt = format === "mp3" ? "mp3" : format === "m4a" ? "m4a" : "mp4";
  const cacheKey = `${asset.id}_${format}_${quality}.${targetExt}`;
  const cachedPath = path.join(cacheDir, cacheKey);

  if (!fs.existsSync(cachedPath)) {
    const args: string[] = ["-y", "-i", sourceInput];
    if (format === "mp3") {
      args.push("-vn", "-c:a", "libmp3lame", "-b:a", "320k", cachedPath);
    } else if (format === "m4a") {
      args.push("-vn", "-c:a", "aac", "-b:a", "256k", cachedPath);
    } else if (isHlsSource && (format === "original" || quality === "best")) {
      args.push(
        "-c",
        "copy",
        "-bsf:a",
        "aac_adtstoasc",
        "-movflags",
        "+faststart",
        cachedPath,
      );
    } else {
      const targetHeight = quality === "480p" ? 480 : 720;
      args.push(
        "-vf",
        `scale=-2:'min(${targetHeight},ih)'`,
        "-c:v",
        "libx264",
        "-preset",
        "veryfast",
        "-crf",
        "22",
        "-c:a",
        "aac",
        "-b:a",
        "192k",
        "-movflags",
        "+faststart",
        cachedPath,
      );
    }
    await execFileAsync("ffmpeg", args, { timeout: 90_000 });
  }

  const mimeMap: Record<string, string> = {
    mp3: "audio/mpeg",
    m4a: "audio/mp4",
    mp4: "video/mp4",
  };

  return {
    filePath: cachedPath,
    downloadName: `${slug}-${format === "mp4" ? quality : format}.${targetExt}`,
    mimeType: mimeMap[targetExt],
  };
}
