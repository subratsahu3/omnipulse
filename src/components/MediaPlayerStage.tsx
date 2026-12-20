"use client";

import {
  Check,
  ChevronDown,
  Download,
  ExternalLink,
  Film,
  Link2,
  Loader2,
  Maximize2,
  Minimize2,
  Music2,
  Play,
  Plus,
  Shield,
  SkipForward,
  Tv,
  Upload,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useEffect, useId, useState } from "react";
import { enqueueDownloadJob } from "@/lib/download-queue";
import type { MediaAsset } from "@/lib/types";
import { HlsVideoPlayer } from "./HlsVideoPlayer";

type PlayerEngine = "nocookie" | "youtube" | "direct";

interface ResolvedStreamInfo {
  streamUrl: string | null;
  hlsUrl: string | null;
  invidiousEmbedUrl: string | null;
  instanceUsed: string | null;
}

export function MediaPlayerStage({
  asset,
  musicMode = false,
  ffmpegAvailable = true,
  theaterMode = false,
  nextAsset = null,
  autoAdvance = true,
  onToggleTheater,
  onToggleAutoAdvance,
  onNextVideo,
  onAssetCreated,
}: {
  asset: MediaAsset;
  musicMode?: boolean;
  ffmpegAvailable?: boolean;
  theaterMode?: boolean;
  nextAsset?: MediaAsset | null;
  autoAdvance?: boolean;
  onToggleTheater?: () => void;
  onToggleAutoAdvance?: () => void;
  onNextVideo?: () => void;
  onAssetCreated?: (created: MediaAsset) => void;
}) {
  const engineLayoutId = useId();
  const [engine, setEngine] = useState<PlayerEngine>("nocookie");
  const [resolving, setResolving] = useState(false);
  const [resolvedStream, setResolvedStream] =
    useState<ResolvedStreamInfo | null>(null);
  const [streamError, setStreamError] = useState<string | null>(null);

  const [downloadOpen, setDownloadOpen] = useState(false);
  const [downloadingFmt, setDownloadingFmt] = useState<string | null>(null);
  const [downloadMsg, setDownloadMsg] = useState<string | null>(null);
  const [upNextCountdown, setUpNextCountdown] = useState<number | null>(null);

  const [directAttachUrl, setDirectAttachUrl] = useState("");
  const [attachingDirect, setAttachingDirect] = useState(false);

  useEffect(() => {
    if (upNextCountdown === null) return;
    const timer = window.setTimeout(() => {
      if (upNextCountdown <= 1) {
        setUpNextCountdown(null);
        if (onNextVideo) onNextVideo();
      } else {
        setUpNextCountdown((c) => (c === null ? null : c - 1));
      }
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [upNextCountdown, onNextVideo]);

  function handlePlaybackEnded() {
    if (autoAdvance && nextAsset && onNextVideo) {
      setUpNextCountdown(5);
    }
  }

  function queueFormat(
    format: "original" | "mp4" | "mp3" | "m4a",
    quality: "best" | "720p" | "480p",
    label: string,
  ) {
    enqueueDownloadJob({
      assetId: asset.id,
      title: asset.title,
      format,
      quality,
      label,
    });
    setDownloadMsg(`Added ${label} to Batch Download Queue`);
  }

  async function resolveStreamForVideo() {
    if (!asset.embedId) return null;
    if (resolvedStream) return resolvedStream;
    setResolving(true);
    setStreamError(null);
    try {
      const res = await fetch(
        `/api/youtube/stream?v=${encodeURIComponent(asset.embedId)}`,
        { cache: "no-store" },
      );
      const data = (await res.json()) as ResolvedStreamInfo & {
        error?: string;
      };
      if (!res.ok) {
        setStreamError(data.error || "Could not resolve direct stream");
        return null;
      }
      const next: ResolvedStreamInfo = {
        streamUrl: data.streamUrl,
        hlsUrl: data.hlsUrl,
        invidiousEmbedUrl: data.invidiousEmbedUrl,
        instanceUsed: data.instanceUsed,
      };
      setResolvedStream(next);
      if (!data.streamUrl && !data.hlsUrl && !data.invidiousEmbedUrl) {
        setStreamError("No direct mirror available right now");
      }
      return next;
    } catch {
      setStreamError("Network error resolving direct stream");
      return null;
    } finally {
      setResolving(false);
    }
  }

  async function switchToDirectStream() {
    setEngine("direct");
    await resolveStreamForVideo();
  }

  function triggerAssetDownload(format: string, quality: string, label: string) {
    setDownloadingFmt(label);
    setDownloadMsg(`Preparing ${label}...`);
    const url = `/api/media/${asset.id}/download?format=${encodeURIComponent(format)}&quality=${encodeURIComponent(quality)}`;
    const link = document.createElement("a");
    link.href = url;
    link.download = "";
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => {
      setDownloadingFmt(null);
      setDownloadMsg(`Download started (${label})`);
    }, 1200);
  }

  async function handleAttachDirectMedia(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = directAttachUrl.trim();
    if (!trimmed) return;
    setAttachingDirect(true);
    setDownloadMsg(null);
    try {
      const res = await fetch("/api/media", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          url: trimmed,
          title: asset.title,
          authorName: asset.authorName,
          platform: asset.platform,
          licenseType: "creator-owned",
        }),
      });
      const data = (await res.json()) as { asset?: MediaAsset; error?: string };
      if (!res.ok || !data.asset) {
        setDownloadMsg(data.error || "Could not attach direct media link");
        return;
      }
      setDirectAttachUrl("");
      setDownloadMsg("Direct stream saved — starting best-quality download");
      if (onAssetCreated) onAssetCreated(data.asset);
      const dl = document.createElement("a");
      dl.href = `/api/media/${data.asset.id}/download?format=original&quality=best`;
      dl.download = "";
      document.body.appendChild(dl);
      dl.click();
      dl.remove();
    } catch {
      setDownloadMsg("Network error saving direct URL");
    } finally {
      setAttachingDirect(false);
    }
  }

  const downloadDock = (
    <div className="liquid-glass border-t border-white/[0.08] px-3.5 py-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {/* Left: Engine Switcher (YouTube) or Stream Status */}
        {asset.sourceKind === "youtube_embed" && asset.embedId ? (
          <div
            role="group"
            aria-label="Player engine"
            className="inline-flex items-center rounded-xl bg-black/45 p-1 border border-white/[0.07]"
          >
            {(
              [
                { id: "nocookie", label: "Privacy", icon: Shield },
                { id: "youtube", label: "Standard", icon: Play },
                { id: "direct", label: "Direct", icon: Tv },
              ] as const
            ).map((opt) => {
              const active = engine === opt.id;
              const Icon = opt.icon;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() =>
                    opt.id === "direct"
                      ? void switchToDirectStream()
                      : setEngine(opt.id)
                  }
                  className={`relative inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors ${
                    active ? "text-white" : "text-[#9ca0ad] hover:text-white"
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId={`${engineLayoutId}-pill`}
                      transition={{
                        type: "spring",
                        visualDuration: 0.24,
                        bounce: 0.12,
                      }}
                      className="liquid-glass-pill absolute inset-0 rounded-lg"
                      aria-hidden="true"
                    />
                  )}
                  <Icon className="relative z-10 h-3.5 w-3.5" />
                  <span className="relative z-10">{opt.label}</span>
                </button>
              );
            })}
          </div>
        ) : (
          <div className="text-xs text-[#9ca0ad]">
            {asset.downloadAllowed
              ? "Ready for local download & offline playback"
              : "Official embedded player"}
          </div>
        )}

        {/* Right: Auto-Next, Next Video, Theater Toggle & Easy Download Trigger */}
        <div className="flex flex-wrap items-center gap-2">
          {onToggleAutoAdvance && (
            <button
              type="button"
              onClick={onToggleAutoAdvance}
              className={`liquid-glass-pill inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium transition ${
                autoAdvance ? "text-[#ededf0]" : "text-[#767b89]"
              }`}
              title="Auto-play next video when playback finishes"
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  autoAdvance ? "bg-[#4cc38a]" : "bg-[#767b89]"
                }`}
              />
              <span>Auto-next</span>
            </button>
          )}

          {nextAsset && onNextVideo && (
            <button
              type="button"
              onClick={onNextVideo}
              className="liquid-glass-pill inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-xs font-medium text-[#ededf0] active:scale-[0.98] transition"
              title={`Play next: ${nextAsset.title}`}
            >
              <span>Next</span>
              <SkipForward className="h-3.5 w-3.5 text-[#9ca0ad]" />
            </button>
          )}

          {onToggleTheater && (
            <button
              type="button"
              onClick={onToggleTheater}
              className="liquid-glass-pill hidden xl:inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-medium text-[#ededf0] active:scale-[0.98] transition"
            >
              {theaterMode ? (
                <>
                  <Minimize2 className="h-3.5 w-3.5 text-[#9ca0ad]" />
                  <span>Compact</span>
                </>
              ) : (
                <>
                  <Maximize2 className="h-3.5 w-3.5 text-[#9ca0ad]" />
                  <span>Theater</span>
                </>
              )}
            </button>
          )}

          {asset.downloadAllowed ? (
            <div className="flex items-center gap-1.5">
              <motion.button
                type="button"
                whileTap={{ scale: 0.97 }}
                onClick={() =>
                  triggerAssetDownload("original", "best", "Best Video")
                }
                className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#f4f4f6] px-3.5 text-xs font-medium text-[#0b0c10] hover:bg-white transition-colors"
              >
                {downloadingFmt === "Best Video" ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Download className="h-3.5 w-3.5" />
                )}
                <span>Download</span>
              </motion.button>
              <button
                type="button"
                onClick={() => setDownloadOpen((v) => !v)}
                aria-label="More download formats"
                className="liquid-glass-pill inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-xs font-medium text-[#ededf0] transition"
              >
                <span>Formats</span>
                <ChevronDown
                  className={`h-3.5 w-3.5 transition-transform duration-200 ${
                    downloadOpen ? "rotate-180" : ""
                  }`}
                />
              </button>
            </div>
          ) : (
            <motion.button
              type="button"
              whileTap={{ scale: 0.97 }}
              onClick={() => setDownloadOpen((v) => !v)}
              className="liquid-glass-pill inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-medium text-[#ededf0] transition"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Download</span>
              <ChevronDown
                className={`h-3.5 w-3.5 transition-transform duration-200 ${
                  downloadOpen ? "rotate-180" : ""
                }`}
              />
            </motion.button>
          )}
        </div>
      </div>

      {/* Expanded Liquid Glass Download Formats & Stream Sheet */}
      <AnimatePresence initial={false}>
        {downloadOpen && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            style={{ overflow: "hidden" }}
          >
            <div className="mt-3 rounded-xl border border-white/[0.08] bg-black/45 p-3 space-y-3">
              {asset.downloadAllowed ? (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      triggerAssetDownload("original", "best", "Best Quality")
                    }
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#f4f4f6] px-3 text-xs font-medium text-[#0b0c10] hover:bg-white"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Best Original
                  </button>
                  {ffmpegAvailable && asset.mediaKind !== "audio" && (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          triggerAssetDownload("mp4", "720p", "MP4 720p")
                        }
                        className="liquid-glass-pill inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-medium text-[#ededf0]"
                      >
                        <Film className="h-3.5 w-3.5 text-[#9ca0ad]" />
                        720p MP4
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          triggerAssetDownload("mp4", "480p", "MP4 480p")
                        }
                        className="liquid-glass-pill inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-medium text-[#ededf0]"
                      >
                        480p MP4
                      </button>
                    </>
                  )}
                  {ffmpegAvailable && (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          triggerAssetDownload("mp3", "best", "MP3 320k")
                        }
                        className="liquid-glass-pill inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-medium text-[#ededf0]"
                      >
                        <Music2 className="h-3.5 w-3.5 text-[#9ca0ad]" />
                        MP3 320k
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          triggerAssetDownload("m4a", "best", "M4A Audio")
                        }
                        className="liquid-glass-pill inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-medium text-[#ededf0]"
                      >
                        M4A
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      queueFormat("original", "best", "Best Original")
                    }
                    className="liquid-glass-pill inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-medium text-[#ededf0]"
                  >
                    <Plus className="h-3.5 w-3.5 text-[#4cc38a]" />
                    Add to queue
                  </button>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="text-[#9ca0ad]">
                      Official third-party embeds restrict server downloads. Use an
                      open direct mirror, attach a Creative Commons / direct MP4 or
                      HLS link, or upload to Vault.
                    </span>
                    <div className="flex flex-wrap items-center gap-2">
                      {asset.sourceKind === "youtube_embed" && asset.embedId && (
                        <button
                          type="button"
                          onClick={() => void switchToDirectStream()}
                          className="liquid-glass-pill inline-flex h-7 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-[#ededf0]"
                        >
                          <Tv className="h-3.5 w-3.5 text-[#9ca0ad]" />
                          Check Direct Mirror
                        </button>
                      )}
                      {resolvedStream?.streamUrl && (
                        <a
                          href={resolvedStream.streamUrl}
                          target="_blank"
                          rel="noreferrer"
                          download
                          className="inline-flex h-7 items-center gap-1.5 rounded-lg bg-[#f4f4f6] px-2.5 text-xs font-medium text-[#0b0c10]"
                        >
                          <Download className="h-3.5 w-3.5" />
                          Save Resolved MP4
                        </a>
                      )}
                      {asset.remoteUrl && (
                        <a
                          href={asset.remoteUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="liquid-glass-pill inline-flex h-7 items-center gap-1 rounded-lg px-2.5 text-xs text-[#ededf0]"
                        >
                          Source <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                      <Link
                        href="/downloads"
                        className="liquid-glass-pill inline-flex h-7 items-center gap-1.5 rounded-lg px-2.5 text-xs text-[#ededf0]"
                      >
                        <Upload className="h-3.5 w-3.5 text-[#9ca0ad]" />
                        Vault
                      </Link>
                    </div>
                  </div>

                  <form
                    onSubmit={handleAttachDirectMedia}
                    className="flex flex-wrap items-center gap-2"
                  >
                    <div className="flex min-w-[220px] flex-1 items-center gap-2 rounded-lg border border-white/10 bg-[#0b0c10] px-2.5 py-1.5">
                      <Link2 className="h-3.5 w-3.5 shrink-0 text-[#767b89]" />
                      <input
                        type="url"
                        value={directAttachUrl}
                        onChange={(e) => setDirectAttachUrl(e.target.value)}
                        placeholder="Direct MP4, M3U8, or MP3 URL to download"
                        className="min-w-0 flex-1 bg-transparent text-xs text-white placeholder:text-[#767b89] focus:outline-none"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={attachingDirect || !directAttachUrl.trim()}
                      className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#f4f4f6] px-3 text-xs font-medium text-[#0b0c10] disabled:opacity-40"
                    >
                      {attachingDirect ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Download className="h-3.5 w-3.5" />
                      )}
                      Save &amp; Download
                    </button>
                  </form>
                </div>
              )}

              {downloadMsg && (
                <div className="flex items-center gap-1.5 text-xs text-[#9ca0ad]">
                  <Check className="h-3.5 w-3.5 text-[#4cc38a]" />
                  <span>{downloadMsg}</span>
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );

  if (asset.sourceKind === "instagram_embed" && asset.embedId) {
    return (
      <div className="bg-black">
        <div className="flex justify-center py-4">
          <iframe
            key={asset.id}
            src={`https://www.instagram.com/${
              asset.embedType === "reel" ? "reel" : "p"
            }/${asset.embedId}/embed/`}
            title={asset.title}
            allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin"
            className="h-[540px] w-full max-w-[400px] rounded-xl border-0 bg-white"
          />
        </div>
        {downloadDock}
      </div>
    );
  }

  if (asset.sourceKind === "youtube_embed" && asset.embedId) {
    const boxClass = musicMode
      ? "h-[240px] w-full"
      : asset.mediaKind === "short"
        ? "mx-auto aspect-[9/16] max-h-[580px] w-full max-w-[330px]"
        : "aspect-video w-full";

    const embedSrc =
      engine === "youtube"
        ? `https://www.youtube.com/embed/${asset.embedId}?rel=0&playsinline=1&autoplay=1`
        : `https://www.youtube-nocookie.com/embed/${asset.embedId}?rel=0&playsinline=1&autoplay=1`;

    const directPlayable =
      resolvedStream?.hlsUrl || resolvedStream?.streamUrl || null;

    return (
      <div className="bg-black">
        <div className={boxClass}>
          <AnimatePresence mode="wait">
            {engine === "direct" ? (
              <motion.div
                key="engine-direct"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.18 }}
                className="h-full w-full"
              >
                {resolving ? (
                  <div className="flex h-full items-center justify-center gap-2 text-xs text-[#9ca0ad]">
                    <Loader2 className="h-4 w-4 animate-spin text-white" />
                    Resolving ad-free direct stream
                  </div>
                ) : directPlayable ? (
                  <div className="relative h-full w-full">
                    <HlsVideoPlayer
                      key={`${asset.id}-direct`}
                      src={directPlayable}
                      poster={asset.thumbnailUrl || undefined}
                      autoPlay
                      onEnded={handlePlaybackEnded}
                      className="h-full w-full bg-black"
                    />
                  </div>
                ) : resolvedStream?.invidiousEmbedUrl ? (
                  <iframe
                    key={`${asset.id}-inv`}
                    src={resolvedStream.invidiousEmbedUrl}
                    title={asset.title}
                    allow="autoplay; fullscreen; picture-in-picture"
                    allowFullScreen
                    className="h-full w-full border-0"
                  />
                ) : (
                  <div className="flex h-full flex-col items-center justify-center gap-3 p-4 text-center text-xs text-[#9ca0ad]">
                    <p>{streamError || "Direct stream mirror unavailable"}</p>
                    <button
                      type="button"
                      onClick={() => setEngine("youtube")}
                      className="rounded-lg bg-[#f4f4f6] px-3.5 py-1.5 font-medium text-[#0b0c10] hover:bg-white"
                    >
                      Switch to Standard Player
                    </button>
                  </div>
                )}
              </motion.div>
            ) : (
              <motion.div
                key={`engine-${engine}`}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.18 }}
                className="h-full w-full"
              >
                <iframe
                  key={`${asset.id}-${engine}-${musicMode ? "m" : "v"}`}
                  src={embedSrc}
                  title={asset.title}
                  referrerPolicy="strict-origin-when-cross-origin"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen"
                  allowFullScreen
                  className="h-full w-full border-0"
                />
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {downloadDock}
      </div>
    );
  }

  // Vault files, Instagram Graph MP4s & direct/HLS streams
  const mediaSrc =
    asset.sourceKind === "direct_url" &&
    asset.remoteUrl &&
    asset.remoteUrl.toLowerCase().includes(".m3u8")
      ? asset.remoteUrl
      : `/api/media/${asset.id}/stream`;

  return (
    <div className="relative bg-black">
      <HlsVideoPlayer
        key={asset.id}
        src={mediaSrc}
        poster={asset.thumbnailUrl || undefined}
        autoPlay
        onEnded={handlePlaybackEnded}
        className="aspect-video w-full bg-black"
      />

      <AnimatePresence>
        {upNextCountdown !== null && nextAsset && (
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8 }}
            transition={{ duration: 0.2 }}
            className="liquid-glass-elevated absolute right-4 bottom-20 z-30 w-72 rounded-2xl p-3 space-y-2"
          >
            <div className="text-[11px] font-mono tabular-nums text-[#9ca0ad]">
              Up next in {upNextCountdown}s
            </div>
            <div className="line-clamp-2 text-xs font-medium text-[#ededf0]">
              {nextAsset.title}
            </div>
            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  setUpNextCountdown(null);
                  if (onNextVideo) onNextVideo();
                }}
                className="inline-flex h-7 items-center gap-1 rounded-lg bg-[#f4f4f6] px-2.5 text-xs font-medium text-[#0b0c10]"
              >
                <SkipForward className="h-3 w-3" />
                Play now
              </button>
              <button
                type="button"
                onClick={() => setUpNextCountdown(null)}
                className="liquid-glass-pill h-7 rounded-lg px-2.5 text-xs text-[#9ca0ad] hover:text-white"
              >
                Cancel
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {downloadDock}
    </div>
  );
}
