"use client";

import {
  CheckCircle2,
  Download,
  Film,
  Link as LinkIcon,
  Music2,
  ShieldCheck,
  Trash2,
  Upload,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { PlatformBadge } from "@/components/PlatformIcon";
import { formatRelativeTime } from "@/lib/format";
import type { MediaAsset, MediaLicenseType, PlatformId } from "@/lib/types";

function formatBytes(bytes: number): string {
  if (!bytes) return "Direct Stream";
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.round(bytes / 1024)} KB`;
}

export default function DownloadsPage() {
  const [assets, setAssets] = useState<MediaAsset[]>([]);
  const [ffmpegAvailable, setFfmpegAvailable] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState("");
  const [platform, setPlatform] = useState<PlatformId>("youtube");
  const [directUrl, setDirectUrl] = useState("");
  const [directTitle, setDirectTitle] = useState("");
  const [directLicense, setDirectLicense] =
    useState<MediaLicenseType>("creator-owned");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ type: "ok" | "err"; text: string } | null>(
    null,
  );

  const loadDownloadable = useCallback(async () => {
    const res = await fetch("/api/media?downloadableOnly=1", {
      cache: "no-store",
    });
    if (res.ok) {
      const data = (await res.json()) as {
        assets: MediaAsset[];
        ffmpegAvailable: boolean;
      };
      setAssets(data.assets);
      setFfmpegAvailable(data.ffmpegAvailable);
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetch("/api/media?downloadableOnly=1", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then(
        (data: { assets: MediaAsset[]; ffmpegAvailable: boolean } | null) => {
          if (!active || !data) return;
          setAssets(data.assets);
          setFfmpegAvailable(data.ffmpegAvailable);
        },
      );
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const handler = () => loadDownloadable();
    window.addEventListener("omnipulse:synced", handler);
    return () => window.removeEventListener("omnipulse:synced", handler);
  }, [loadDownloadable]);

  async function handleUpload(e: React.FormEvent) {
    e.preventDefault();
    if (!file) return;
    setBusy(true);
    setNotice(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("title", title || file.name);
      fd.append("platform", platform);
      const res = await fetch("/api/media", { method: "POST", body: fd });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setNotice({ type: "err", text: data.error || "Upload failed." });
        return;
      }
      setFile(null);
      setTitle("");
      setNotice({
        type: "ok",
        text: "Uploaded! Best Video, 720p, MP3 & M4A downloads ready.",
      });
      await loadDownloadable();
    } finally {
      setBusy(false);
    }
  }

  async function handleDirectAdd(e: React.FormEvent) {
    e.preventDefault();
    if (!directUrl.trim()) return;
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch("/api/media", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          url: directUrl.trim(),
          title: directTitle.trim(),
          platform,
          licenseType: directLicense,
        }),
      });
      const data = (await res.json()) as { asset?: MediaAsset; error?: string };
      if (!res.ok) {
        setNotice({ type: "err", text: data.error || "Failed to add URL." });
        return;
      }
      setDirectUrl("");
      setDirectTitle("");
      if (data.asset && !data.asset.downloadAllowed) {
        setNotice({
          type: "err",
          text: "Added to Live Watch as an official embed. Third-party YouTube/Instagram URLs cannot be downloaded directly.",
        });
      } else {
        setNotice({ type: "ok", text: "Added direct media to Downloads." });
      }
      await loadDownloadable();
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete(id: string) {
    const res = await fetch(`/api/media/${id}`, { method: "DELETE" });
    if (res.ok) await loadDownloadable();
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-white">
            Video & Audio Downloads
          </h1>
          <p className="mt-1 text-sm text-zinc-400">
            Download your connected Instagram Graph Reels, uploaded Creator
            Vault masters, and permitted direct streams at best quality or
            extract MP3 / M4A audio.
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs text-emerald-300">
          <ShieldCheck className="h-3.5 w-3.5" />
          {ffmpegAvailable
            ? "ffmpeg Active (Best / 720p / MP3 320k / M4A)"
            : "Original Quality Direct Downloads"}
        </span>
      </div>

      {notice && (
        <div
          className={`flex items-center justify-between rounded-xl border px-4 py-2.5 text-xs ${
            notice.type === "ok"
              ? "border-emerald-500/30 bg-emerald-500/15 text-emerald-200"
              : "border-amber-500/30 bg-amber-500/15 text-amber-200"
          }`}
        >
          <span>{notice.text}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="text-zinc-400 hover:text-white"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Upload & Direct URL Forms */}
      <div className="grid gap-5 lg:grid-cols-2">
        <form
          onSubmit={handleUpload}
          className="space-y-3 rounded-2xl border border-white/10 bg-zinc-900/60 p-5"
        >
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <Upload className="h-4 w-4 text-indigo-400" />
            Upload Video or Audio to Convert & Download
          </div>
          <input
            type="file"
            accept=".mp4,.webm,.mov,.mp3,.m4a,.wav"
            onChange={(e) => setFile(e.target.files?.[0] || null)}
            required
            className="w-full rounded-xl border border-white/10 bg-zinc-950 p-2.5 text-xs text-zinc-300"
          />
          <div className="grid grid-cols-2 gap-2.5">
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Title (optional)"
              className="rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-xs text-white"
            />
            <select
              value={platform}
              onChange={(e) => setPlatform(e.target.value as PlatformId)}
              className="rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-xs text-zinc-200"
            >
              <option value="youtube">YouTube</option>
              <option value="instagram">Instagram</option>
            </select>
          </div>
          <button
            type="submit"
            disabled={busy || !file}
            className="w-full rounded-xl bg-indigo-600 py-2.5 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-40"
          >
            {busy ? "Processing..." : "Upload & Prepare Downloads"}
          </button>
        </form>

        <form
          onSubmit={handleDirectAdd}
          className="space-y-3 rounded-2xl border border-white/10 bg-zinc-900/60 p-5"
        >
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <LinkIcon className="h-4 w-4 text-emerald-400" />
            Add Creator-Owned / Open-Licensed Direct Media URL
          </div>
          <input
            type="url"
            value={directUrl}
            onChange={(e) => setDirectUrl(e.target.value)}
            placeholder="https://your-cdn.example.com/reel.mp4"
            required
            className="w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2.5 text-xs text-white"
          />
          <div className="grid grid-cols-2 gap-2.5">
            <input
              type="text"
              value={directTitle}
              onChange={(e) => setDirectTitle(e.target.value)}
              placeholder="Media title"
              className="rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-xs text-white"
            />
            <select
              value={directLicense}
              onChange={(e) =>
                setDirectLicense(e.target.value as MediaLicenseType)
              }
              className="rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-xs text-zinc-200"
            >
              <option value="creator-owned">Creator-Owned</option>
              <option value="creative-commons">Creative Commons</option>
            </select>
          </div>
          <button
            type="submit"
            disabled={busy || !directUrl.trim()}
            className="w-full rounded-xl border border-emerald-500/40 bg-emerald-500/20 py-2.5 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/30 disabled:opacity-40"
          >
            {busy ? "Adding..." : "Add to Download Queue"}
          </button>
        </form>
      </div>

      {/* Downloadable Assets List */}
      <div className="rounded-2xl border border-white/10 bg-zinc-900/60 p-5">
        <h2 className="mb-4 text-sm font-semibold text-white">
          Available Downloads ({assets.length})
        </h2>

        {assets.length === 0 ? (
          <div className="rounded-xl border border-dashed border-white/10 p-10 text-center text-xs text-zinc-400">
            No downloadable media yet. Connect your live Instagram account on{" "}
            <strong className="text-zinc-200">/connect</strong> to sync your
            own Reels MP4s, or upload a video/audio file above to export Best
            Video, 720p, MP3, and M4A.
          </div>
        ) : (
          <div className="space-y-3">
            {assets.map((item) => (
              <div
                key={item.id}
                className="flex flex-col gap-3 rounded-xl border border-white/10 bg-zinc-950/75 p-4 lg:flex-row lg:items-center lg:justify-between"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <PlatformBadge platform={item.platform} />
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-medium text-emerald-300">
                      <CheckCircle2 className="h-3 w-3" />
                      {item.sourceKind === "instagram_graph"
                        ? "Live Instagram Account"
                        : item.licenseType}
                    </span>
                    <span className="font-mono text-[11px] text-zinc-400">
                      {formatBytes(item.fileSize)}
                    </span>
                    <span className="text-[11px] text-zinc-500">
                      {formatRelativeTime(item.createdAt)}
                    </span>
                  </div>
                  <div className="truncate text-sm font-semibold text-white">
                    {item.title}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <a
                    href={`/api/media/${item.id}/download?format=original&quality=best`}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-500"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Best Video
                  </a>
                  {ffmpegAvailable && item.mediaKind !== "audio" && (
                    <>
                      <a
                        href={`/api/media/${item.id}/download?format=mp4&quality=720p`}
                        className="inline-flex items-center gap-1 rounded-xl border border-white/15 bg-zinc-900 px-2.5 py-2 text-xs font-medium text-zinc-200 hover:bg-zinc-800"
                      >
                        <Film className="h-3.5 w-3.5 text-indigo-400" />
                        720p
                      </a>
                      <a
                        href={`/api/media/${item.id}/download?format=mp4&quality=480p`}
                        className="inline-flex items-center gap-1 rounded-xl border border-white/15 bg-zinc-900 px-2.5 py-2 text-xs font-medium text-zinc-200 hover:bg-zinc-800"
                      >
                        480p
                      </a>
                    </>
                  )}
                  {ffmpegAvailable && (
                    <>
                      <a
                        href={`/api/media/${item.id}/download?format=mp3`}
                        className="inline-flex items-center gap-1 rounded-xl border border-indigo-500/40 bg-indigo-500/15 px-2.5 py-2 text-xs font-medium text-indigo-200 hover:bg-indigo-500/25"
                      >
                        <Music2 className="h-3.5 w-3.5" />
                        MP3 320k
                      </a>
                      <a
                        href={`/api/media/${item.id}/download?format=m4a`}
                        className="inline-flex items-center gap-1 rounded-xl border border-white/15 bg-zinc-900 px-2.5 py-2 text-xs font-medium text-zinc-200 hover:bg-zinc-800"
                      >
                        M4A
                      </a>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => handleDelete(item.id)}
                    className="rounded-lg border border-white/10 p-2 text-zinc-400 hover:border-rose-500/40 hover:text-rose-400"
                    title="Delete"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
