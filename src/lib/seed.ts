import type { DatabaseSync } from "node:sqlite";

export function seedMediaIfEmpty(db: DatabaseSync): void {
  const existing = db
    .prepare("SELECT COUNT(*) as count FROM media_assets")
    .get() as { count: number } | undefined;
  if (existing && existing.count > 0) {
    return;
  }

  const now = new Date().toISOString();
  const insert = db.prepare(`
    INSERT OR IGNORE INTO media_assets (
      id, title, author_name, description, platform, source_kind, media_kind,
      license_type, download_allowed, file_name, mime_type, file_size,
      duration_seconds, width, height, remote_url, embed_id, embed_type,
      thumbnail_url, views, is_live, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, 0, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  // Clean real public YouTube embeds (no fake color bars or mock profiles)
  const items = [
    {
      id: "yt_vid_bbb",
      title: "Big Buck Bunny 60fps 4K — Official Blender Foundation YouTube",
      authorName: "Blender Foundation",
      description:
        "Official Blender Foundation YouTube stream played inside the distraction-free youtube-nocookie.com player.",
      platform: "youtube",
      sourceKind: "youtube_embed",
      mediaKind: "video",
      licenseType: "official-embed",
      downloadAllowed: 0,
      mimeType: "text/html",
      width: 1920,
      height: 1080,
      remoteUrl: "https://www.youtube.com/watch?v=aqz-KE-bpKQ",
      embedId: "aqz-KE-bpKQ",
      embedType: "video",
      thumbnailUrl: "https://i.ytimg.com/vi/aqz-KE-bpKQ/hqdefault.jpg",
      views: 1,
      isLive: 0,
    },
    {
      id: "yt_vid_nextjs",
      title: "Blender Open Movie — Tears of Steel (4K Official YouTube)",
      authorName: "Blender Foundation",
      description:
        "Official Blender Foundation YouTube stream played via privacy-enhanced youtube-nocookie.com embed.",
      platform: "youtube",
      sourceKind: "youtube_embed",
      mediaKind: "video",
      licenseType: "official-embed",
      downloadAllowed: 0,
      mimeType: "text/html",
      width: 1920,
      height: 1080,
      remoteUrl: "https://www.youtube.com/watch?v=R6MlUcmOul8",
      embedId: "R6MlUcmOul8",
      embedType: "video",
      thumbnailUrl: "https://i.ytimg.com/vi/R6MlUcmOul8/hqdefault.jpg",
      views: 1,
      isLive: 0,
    },
  ];

  for (const item of items) {
    insert.run(
      item.id,
      item.title,
      item.authorName,
      item.description,
      item.platform,
      item.sourceKind,
      item.mediaKind,
      item.licenseType,
      item.downloadAllowed,
      item.mimeType,
      item.width,
      item.height,
      item.remoteUrl,
      item.embedId,
      item.embedType,
      item.thumbnailUrl,
      item.views,
      item.isLive,
      now,
    );
  }
}
