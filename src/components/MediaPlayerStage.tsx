"use client";

import { ExternalLink, Play, RefreshCw, Shield, Tv } from "lucide-react";
import { useState } from "react";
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
}: {
  asset: MediaAsset;
  musicMode?: boolean;
}) {
  const [engine, setEngine] = useState<PlayerEngine>("nocookie");
  const [resolving, setResolving] = useState(false);
  const [resolvedStream, setResolvedStream] =
    useState<ResolvedStreamInfo | null>(null);
  const [streamError, setStreamError] = useState<string | null>(null);

  async function switchToDirectStream() {
    if (!asset.embedId) return;
    setEngine("direct");
    if (resolvedStream) return;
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
        setStreamError(data.error || "Could not resolve direct stream.");
        return;
      }
      setResolvedStream({
        streamUrl: data.streamUrl,
        hlsUrl: data.hlsUrl,
        invidiousEmbedUrl: data.invidiousEmbedUrl,
        instanceUsed: data.instanceUsed,
      });
      if (!data.streamUrl && !data.hlsUrl && !data.invidiousEmbedUrl) {
        setStreamError("No direct stream mirror available for this video.");
      }
    } catch {
      setStreamError("Network error resolving direct stream.");
    } finally {
      setResolving(false);
    }
  }

  if (asset.sourceKind === "instagram_embed" && asset.embedId) {
    const igHref =
      asset.remoteUrl ||
      `https://www.instagram.com/${
        asset.embedType === "reel" ? "reel" : "p"
      }/${asset.embedId}/`;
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
            className="h-[560px] w-full max-w-[420px] rounded-xl border-0 bg-white"
          />
        </div>
        <div className="flex items-center justify-between border-t border-white/10 bg-zinc-950 px-4 py-2 text-[11px] text-zinc-400">
          <span>
            If Instagram restricts embed on this browser, open directly on Instagram:
          </span>
          <a
            href={igHref}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 font-semibold text-pink-300 hover:text-pink-200"
          >
            Open Reel / Post <ExternalLink className="h-3 w-3" />
          </a>
        </div>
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
          {engine === "direct" ? (
            resolving ? (
              <div className="flex h-full items-center justify-center gap-2 text-xs text-zinc-300">
                <RefreshCw className="h-4 w-4 animate-spin text-rose-400" />
                Resolving ad-free direct stream...
              </div>
            ) : directPlayable ? (
              <HlsVideoPlayer
                key={`${asset.id}-direct`}
                src={directPlayable}
                poster={asset.thumbnailUrl || undefined}
                autoPlay
                className="h-full w-full bg-black"
              />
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
              <div className="flex h-full flex-col items-center justify-center gap-3 p-4 text-center text-xs text-zinc-300">
                <p>{streamError || "Direct stream mirror unavailable."}</p>
                <button
                  type="button"
                  onClick={() => setEngine("youtube")}
                  className="rounded-lg bg-red-600 px-3 py-1.5 font-semibold text-white hover:bg-red-500"
                >
                  Try Standard YouTube Player
                </button>
              </div>
            )
          ) : (
            <iframe
              key={`${asset.id}-${engine}-${musicMode ? "m" : "v"}`}
              src={embedSrc}
              title={asset.title}
              referrerPolicy="strict-origin-when-cross-origin"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen"
              allowFullScreen
              className="h-full w-full border-0"
            />
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 bg-zinc-950/90 px-3 py-2 text-[11px]">
          <span className="text-zinc-400">
            Video not playing? Switch player:
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setEngine("nocookie")}
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 font-medium transition ${
                engine === "nocookie"
                  ? "bg-emerald-500/20 text-emerald-200 border border-emerald-500/40"
                  : "bg-zinc-900 text-zinc-400 hover:text-zinc-200"
              }`}
            >
              <Shield className="h-3 w-3" />
              Privacy Embed
            </button>
            <button
              type="button"
              onClick={() => setEngine("youtube")}
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 font-medium transition ${
                engine === "youtube"
                  ? "bg-red-500/20 text-red-200 border border-red-500/40"
                  : "bg-zinc-900 text-zinc-400 hover:text-zinc-200"
              }`}
            >
              <Play className="h-3 w-3" />
              YouTube Player
            </button>
            <button
              type="button"
              onClick={() => void switchToDirectStream()}
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 font-medium transition ${
                engine === "direct"
                  ? "bg-indigo-500/20 text-indigo-200 border border-indigo-500/40"
                  : "bg-zinc-900 text-zinc-400 hover:text-zinc-200"
              }`}
            >
              <Tv className="h-3 w-3" />
              Direct Stream
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Vault files & direct/HLS streams
  const mediaSrc =
    asset.sourceKind === "direct_url" &&
    asset.remoteUrl &&
    asset.remoteUrl.toLowerCase().includes(".m3u8")
      ? asset.remoteUrl
      : `/api/media/${asset.id}/stream`;

  return (
    <HlsVideoPlayer
      key={asset.id}
      src={mediaSrc}
      poster={asset.thumbnailUrl || undefined}
      autoPlay
      className="aspect-video w-full bg-black"
    />
  );
}
