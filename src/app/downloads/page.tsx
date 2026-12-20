"use client";

import {
  CheckCircle2,
  Download,
  Film,
  Link2,
  ListChecks,
  Music2,
  Plus,
  ShieldCheck,
  Trash2,
  Upload,
} from "lucide-react";
import { motion } from "motion/react";
import { useCallback, useEffect, useState } from "react";
import { PlatformBadge } from "@/components/PlatformIcon";
import {
  clearCompletedDownloadJobs,
  enqueueDownloadJob,
  getDownloadQueue,
  removeDownloadJob,
  updateDownloadJobStatus,
  type DownloadQueueItem,
} from "@/lib/download-queue";
import { formatRelativeTime } from "@/lib/format";
import type { MediaAsset, MediaLicenseType, PlatformId } from "@/lib/types";

function formatBytes(bytes: number): string {
  if (!bytes) return "Direct stream";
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
  const [queue, setQueue] = useState<DownloadQueueItem[]>([]);
  const [runningBatch, setRunningBatch] = useState(false);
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
    const syncQueue = () => setQueue(getDownloadQueue());
    syncQueue();
    const handler = () => loadDownloadable();
    window.addEventListener("omnipulse:synced", handler);
    window.addEventListener("omnipulse:dl-queue-changed", syncQueue);
    return () => {
      window.removeEventListener("omnipulse:synced", handler);
      window.removeEventListener("omnipulse:dl-queue-changed", syncQueue);
    };
  }, [loadDownloadable]);

  async function runBatchQueue() {
    const pending = getDownloadQueue().filter((q) => q.status === "queued");
    if (pending.length === 0) return;
    setRunningBatch(true);
    try {
      for (const job of pending) {
        updateDownloadJobStatus(job.id, "downloading");
        const url = `/api/media/${job.assetId}/download?format=${encodeURIComponent(job.format)}&quality=${encodeURIComponent(job.quality)}`;
        const link = document.createElement("a");
        link.href = url;
        link.download = "";
        document.body.appendChild(link);
        link.click();
        link.remove();
        await new Promise((r) => setTimeout(r, 700));
        updateDownloadJobStatus(job.id, "done");
      }
      setNotice({
        type: "ok",
        text: `Started ${pending.length} queued download(s)`,
      });
    } finally {
      setRunningBatch(false);
    }
  }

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
        setNotice({ type: "err", text: data.error || "Upload failed" });
        return;
      }
      setFile(null);
      setTitle("");
      setNotice({
        type: "ok",
        text: "Uploaded cleanly — Best Video, 720p, MP3 and M4A exports are ready",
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
        setNotice({ type: "err", text: data.error || "Failed to add URL" });
        return;
      }
      setDirectUrl("");
      setDirectTitle("");
      if (data.asset && !data.asset.downloadAllowed) {
        setNotice({
          type: "err",
          text: "Added to Watch feed as an embed. Third-party embeds cannot be downloaded directly.",
        });
      } else {
        setNotice({ type: "ok", text: "Added direct stream to Downloads" });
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
          <h1 className="text-2xl font-medium tracking-tight text-[#ededf0]">
            Video &amp; audio downloads
          </h1>
          <p className="mt-1 text-sm text-[#9ca0ad]">
            Save synced Instagram Reels, Vault uploads, and open direct MP4 or
            M3U8 streams in full quality, MP3, or M4A
          </p>
        </div>
        <span className="liquid-glass-pill inline-flex h-8 items-center gap-1.5 rounded-xl px-3 text-xs text-[#ededf0]">
          <ShieldCheck className="h-3.5 w-3.5 text-[#4cc38a]" />
          {ffmpegAvailable
            ? "ffmpeg ready · Best / 720p / MP3 / M4A"
            : "Original quality direct saves"}
        </span>
      </div>

      {notice && (
        <div className="liquid-glass flex items-center justify-between rounded-xl px-4 py-2.5 text-xs">
          <div className="flex items-center gap-2">
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                notice.type === "ok" ? "bg-[#4cc38a]" : "bg-[#e5484d]"
              }`}
            />
            <span className="text-[#ededf0]">{notice.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="text-[#9ca0ad] hover:text-white"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Upload & Direct URL Forms */}
      <div className="grid gap-5 lg:grid-cols-2">
        <form
          onSubmit={handleUpload}
          className="liquid-glass space-y-3 rounded-2xl p-5"
        >
          <div className="flex items-center gap-2 text-sm font-medium text-[#ededf0]">
            <Upload className="h-4 w-4 text-[#9ca0ad]" />
            Upload video or audio to Vault
          </div>
          <input
            type="file"
            accept=".mp4,.webm,.mov,.mp3,.m4a,.wav"
            onChange={(e) => setFile(e.target.files?.[0] || null)}
            required
            className="w-full rounded-xl border border-white/10 bg-black/45 p-2.5 text-xs text-[#9ca0ad]"
          />
          <div className="grid grid-cols-2 gap-2.5">
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Title (optional)"
              className="rounded-xl border border-white/10 bg-black/45 px-3 py-2 text-xs text-[#ededf0] placeholder:text-[#767b89] focus:outline-none focus:border-white/25"
            />
            <select
              value={platform}
              onChange={(e) => setPlatform(e.target.value as PlatformId)}
              className="rounded-xl border border-white/10 bg-black/45 px-3 py-2 text-xs text-[#ededf0] focus:outline-none"
            >
              <option value="youtube">YouTube</option>
              <option value="instagram">Instagram</option>
            </select>
          </div>
          <motion.button
            type="submit"
            whileTap={{ scale: 0.985 }}
            disabled={busy || !file}
            className="h-9 w-full rounded-xl bg-[#f4f4f6] text-xs font-medium text-[#0b0c10] hover:bg-white disabled:opacity-40 transition-colors"
          >
            {busy ? "Processing" : "Upload & prepare downloads"}
          </motion.button>
        </form>

        <form
          onSubmit={handleDirectAdd}
          className="liquid-glass space-y-3 rounded-2xl p-5"
        >
          <div className="flex items-center gap-2 text-sm font-medium text-[#ededf0]">
            <Link2 className="h-4 w-4 text-[#9ca0ad]" />
            Add direct MP4, M3U8, or audio URL
          </div>
          <input
            type="url"
            value={directUrl}
            onChange={(e) => setDirectUrl(e.target.value)}
            placeholder="https://cdn.example.com/video.mp4 or master.m3u8"
            required
            className="w-full rounded-xl border border-white/10 bg-black/45 px-3 py-2.5 text-xs text-[#ededf0] placeholder:text-[#767b89] focus:outline-none focus:border-white/25"
          />
          <div className="grid grid-cols-2 gap-2.5">
            <input
              type="text"
              value={directTitle}
              onChange={(e) => setDirectTitle(e.target.value)}
              placeholder="Media title"
              className="rounded-xl border border-white/10 bg-black/45 px-3 py-2 text-xs text-[#ededf0] placeholder:text-[#767b89] focus:outline-none focus:border-white/25"
            />
            <select
              value={directLicense}
              onChange={(e) =>
                setDirectLicense(e.target.value as MediaLicenseType)
              }
              className="rounded-xl border border-white/10 bg-black/45 px-3 py-2 text-xs text-[#ededf0] focus:outline-none"
            >
              <option value="creator-owned">Creator-owned</option>
              <option value="creative-commons">Creative Commons</option>
            </select>
          </div>
          <motion.button
            type="submit"
            whileTap={{ scale: 0.985 }}
            disabled={busy || !directUrl.trim()}
            className="liquid-glass-pill h-9 w-full rounded-xl text-xs font-medium text-[#ededf0] disabled:opacity-40"
          >
            {busy ? "Adding" : "Add to download queue"}
          </motion.button>
        </form>
      </div>

      {/* Batch Download Queue */}
      {queue.length > 0 && (
        <div className="liquid-glass rounded-2xl p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex items-center gap-2 text-sm font-medium text-[#ededf0]">
              <ListChecks className="h-4 w-4 text-[#4cc38a]" />
              <span>Batch download queue</span>
              <span className="font-mono text-xs tabular-nums text-[#767b89]">
                {queue.length}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={runningBatch || !queue.some((q) => q.status === "queued")}
                onClick={() => void runBatchQueue()}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#f4f4f6] px-3 text-xs font-medium text-[#0b0c10] hover:bg-white disabled:opacity-40"
              >
                <Download className="h-3.5 w-3.5" />
                {runningBatch ? "Starting downloads" : "Download all queued"}
              </button>
              <button
                type="button"
                onClick={() => clearCompletedDownloadJobs()}
                className="liquid-glass-pill h-8 rounded-lg px-2.5 text-xs text-[#9ca0ad] hover:text-white"
              >
                Clear done
              </button>
            </div>
          </div>

          <div className="space-y-2">
            {queue.map((job) => (
              <div
                key={job.id}
                className="flex items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-black/45 px-3 py-2 text-xs"
              >
                <div className="min-w-0">
                  <div className="truncate font-medium text-[#ededf0]">
                    {job.title}
                  </div>
                  <div className="text-[11px] text-[#9ca0ad]">
                    {job.label} ·{" "}
                    <span
                      className={
                        job.status === "done"
                          ? "text-[#4cc38a]"
                          : job.status === "downloading"
                            ? "text-[#ededf0]"
                            : "text-[#767b89]"
                      }
                    >
                      {job.status}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => removeDownloadJob(job.id)}
                  className="rounded-lg p-1.5 text-[#767b89] hover:text-[#e5484d]"
                  title="Remove from queue"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Downloadable Assets List */}
      <div className="liquid-glass rounded-2xl p-5">
        <h2 className="mb-4 text-sm font-medium text-[#ededf0]">
          Available downloads{" "}
          <span className="font-mono text-xs tabular-nums text-[#767b89]">
            {assets.length}
          </span>
        </h2>

        {assets.length === 0 ? (
          <div className="rounded-xl border border-dashed border-white/10 p-10 text-center text-xs text-[#9ca0ad]">
            No downloadable media yet. Connect your Instagram account in{" "}
            <strong className="text-[#ededf0]">Accounts</strong> or add a direct
            MP4 / M3U8 link or upload above.
          </div>
        ) : (
          <div className="space-y-3">
            {assets.map((item) => (
              <div
                key={item.id}
                className="flex flex-col gap-3 rounded-xl border border-white/[0.08] bg-black/40 p-4 lg:flex-row lg:items-center lg:justify-between"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <PlatformBadge platform={item.platform} />
                    <span className="liquid-glass-pill inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] text-[#9ca0ad]">
                      <CheckCircle2 className="h-3 w-3 text-[#4cc38a]" />
                      {item.sourceKind === "instagram_graph"
                        ? "Instagram account"
                        : item.licenseType}
                    </span>
                    <span className="font-mono text-xs tabular-nums text-[#9ca0ad]">
                      {formatBytes(item.fileSize)}
                    </span>
                    <span className="text-xs tabular-nums text-[#767b89]">
                      {formatRelativeTime(item.createdAt)}
                    </span>
                  </div>
                  <div className="truncate text-sm font-medium text-[#ededf0]">
                    {item.title}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <a
                    href={`/api/media/${item.id}/download?format=original&quality=best`}
                    download
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#f4f4f6] px-3 text-xs font-medium text-[#0b0c10] hover:bg-white transition-colors"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Best video
                  </a>
                  {ffmpegAvailable && item.mediaKind !== "audio" && (
                    <>
                      <a
                        href={`/api/media/${item.id}/download?format=mp4&quality=720p`}
                        download
                        className="liquid-glass-pill inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-xs font-medium text-[#ededf0]"
                      >
                        <Film className="h-3.5 w-3.5 text-[#9ca0ad]" />
                        720p
                      </a>
                      <a
                        href={`/api/media/${item.id}/download?format=mp4&quality=480p`}
                        download
                        className="liquid-glass-pill inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-xs font-medium text-[#ededf0]"
                      >
                        480p
                      </a>
                    </>
                  )}
                  {ffmpegAvailable && (
                    <>
                      <a
                        href={`/api/media/${item.id}/download?format=mp3`}
                        download
                        className="liquid-glass-pill inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-xs font-medium text-[#ededf0]"
                      >
                        <Music2 className="h-3.5 w-3.5 text-[#9ca0ad]" />
                        MP3 320k
                      </a>
                      <a
                        href={`/api/media/${item.id}/download?format=m4a`}
                        download
                        className="liquid-glass-pill inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-xs font-medium text-[#ededf0]"
                      >
                        M4A
                      </a>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      enqueueDownloadJob({
                        assetId: item.id,
                        title: item.title,
                        format: "original",
                        quality: "best",
                        label: "Best Original",
                      })
                    }
                    className="liquid-glass-pill inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-xs font-medium text-[#ededf0]"
                    title="Queue for batch download"
                  >
                    <Plus className="h-3.5 w-3.5 text-[#4cc38a]" />
                    Queue
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(item.id)}
                    className="rounded-lg p-2 text-[#767b89] hover:bg-white/10 hover:text-[#e5484d] transition-colors"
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
