"use client";

import {
  ArrowLeft,
  Download,
  ExternalLink,
  Flame,
  Globe,
  Link as LinkIcon,
  Play,
  Plus,
  Radio,
  Search,
  Star,
  Trash2,
  X,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { GlobalSearchConnectModal } from "@/components/GlobalSearchConnectModal";
import { PlatformBadge, PlatformIcon } from "@/components/PlatformIcon";
import {
  setActiveWatchSession,
  trackVisitorEvent,
} from "@/components/VisitorTracker";
import { formatRelativeTime } from "@/lib/format";
import type { PublicYouTubeChannel } from "@/lib/services/youtube-public-service";
import type { LiveYouTubeSearchResult, MediaAsset } from "@/lib/types";

type ChipFilter =
  | "all"
  | "video"
  | "short"
  | "post"
  | "live"
  | "youtube"
  | "instagram";

export default function YouTubeHomePage() {
  const [assets, setAssets] = useState<MediaAsset[]>([]);
  const [channels, setChannels] = useState<PublicYouTubeChannel[]>([]);
  const [favoriteIds, setFavoriteIds] = useState<string[]>([]);

  const [chip, setChip] = useState<ChipFilter>("all");
  const [channelFilter, setChannelFilter] = useState<string>("all");
  const [activeAsset, setActiveAsset] = useState<MediaAsset | null>(null);

  // Search & URL input
  const [searchQuery, setSearchQuery] = useState("");
  const [searchFormat, setSearchFormat] = useState<
    "all" | "video" | "short" | "live"
  >("all");
  const [searching, setSearching] = useState(false);
  const [searchResults, setSearchResults] = useState<LiveYouTubeSearchResult[]>(
    [],
  );
  const [nextPageToken, setNextPageToken] = useState<string | null>(null);
  const [globalConnected, setGlobalConnected] = useState(false);
  const [openSourceEnabled, setOpenSourceEnabled] = useState(true);
  const [hasOfficialApi, setHasOfficialApi] = useState(false);
  const [hasCustomInstance, setHasCustomInstance] = useState(false);
  const [providerLabel, setProviderLabel] = useState("Open-Source (Free)");
  const [oauthReady, setOauthReady] = useState(false);
  const [showGlobalModal, setShowGlobalModal] = useState(false);

  const [pasteUrl, setPasteUrl] = useState("");
  const [pasting, setPasting] = useState(false);
  const [showAddChannel, setShowAddChannel] = useState(false);
  const [channelInput, setChannelInput] = useState("");
  const [addingChannel, setAddingChannel] = useState(false);
  const [notice, setNotice] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  const loadHome = useCallback(async () => {
    const [mediaRes, chRes, libRes] = await Promise.all([
      fetch("/api/media", { cache: "no-store" }),
      fetch("/api/youtube/channels", { cache: "no-store" }),
      fetch("/api/library", { cache: "no-store" }),
    ]);

    if (mediaRes.ok) {
      const m = (await mediaRes.json()) as { assets: MediaAsset[] };
      setAssets(m.assets);
    }
    if (chRes.ok) {
      const c = (await chRes.json()) as { channels: PublicYouTubeChannel[] };
      setChannels(c.channels);
    }
    if (libRes.ok) {
      const l = (await libRes.json()) as { favoriteIds: string[] };
      setFavoriteIds(l.favoriteIds || []);
    }
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([
      fetch("/api/media", { cache: "no-store" }).then((r) =>
        r.ok ? r.json() : null,
      ),
      fetch("/api/youtube/channels", { cache: "no-store" }).then((r) =>
        r.ok ? r.json() : null,
      ),
      fetch("/api/library", { cache: "no-store" }).then((r) =>
        r.ok ? r.json() : null,
      ),
      fetch("/api/youtube/search", { cache: "no-store" }).then((r) =>
        r.ok ? r.json() : null,
      ),
    ]).then(([m, c, l, s]) => {
      if (!active) return;
      if (m?.assets) setAssets(m.assets);
      if (c?.channels) setChannels(c.channels);
      if (l?.favoriteIds) setFavoriteIds(l.favoriteIds);
      if (s) {
        setGlobalConnected(Boolean(s.globalConnected));
        if (typeof s.openSourceEnabled === "boolean") {
          setOpenSourceEnabled(s.openSourceEnabled);
        }
        if (typeof s.hasOfficialApi === "boolean") {
          setHasOfficialApi(s.hasOfficialApi);
        }
        if (typeof s.hasCustomInstance === "boolean") {
          setHasCustomInstance(s.hasCustomInstance);
        }
        if (s.providerLabel) setProviderLabel(s.providerLabel);
        setOauthReady(Boolean(s.oauthReady));
      }
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const handler = () => void loadHome();
    window.addEventListener("omnipulse:synced", handler);
    return () => window.removeEventListener("omnipulse:synced", handler);
  }, [loadHome]);

  const filteredAssets = useMemo(() => {
    return assets.filter((item) => {
      if (chip === "youtube" && item.platform !== "youtube") return false;
      if (chip === "instagram" && item.platform !== "instagram") return false;
      if (chip === "video" && item.mediaKind !== "video") return false;
      if (chip === "short" && item.mediaKind !== "short") return false;
      if (chip === "post" && item.mediaKind !== "post") return false;
      if (chip === "live" && !item.isLive && item.mediaKind !== "live") {
        return false;
      }
      if (
        channelFilter !== "all" &&
        item.authorName.toLowerCase() !== channelFilter.toLowerCase()
      ) {
        return false;
      }
      return true;
    });
  }, [assets, chip, channelFilter]);

  const mainVideos = useMemo(
    () => filteredAssets.filter((a) => a.mediaKind !== "short"),
    [filteredAssets],
  );
  const shortsAndReels = useMemo(
    () => filteredAssets.filter((a) => a.mediaKind === "short"),
    [filteredAssets],
  );

  async function openInPlayer(asset: MediaAsset) {
    setActiveAsset(asset);
    setActiveWatchSession({
      mediaId: asset.id,
      mediaTitle: asset.title,
      platform: asset.platform,
    });
    void trackVisitorEvent({
      eventType: "watch",
      pagePath: "/",
      mediaId: asset.id,
      mediaTitle: asset.title,
      platform: asset.platform,
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
    fetch("/api/library", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "progress",
        assetId: asset.id,
        positionSeconds: 0,
      }),
    }).catch(() => {});
  }

  async function handleToggleFavorite(assetId: string) {
    await fetch("/api/library", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "favorite", assetId }),
    });
    await loadHome();
  }

  const runSearch = useCallback(
    async (
      pageToken?: string,
      overrideQuery?: string,
      overrideFormat?: "all" | "video" | "short" | "live",
    ) => {
      const activeQ = (overrideQuery ?? searchQuery).trim();
      const activeFmt = overrideFormat ?? searchFormat;
      if (!activeQ) {
        setSearchResults([]);
        setNextPageToken(null);
        return;
      }
      setSearching(true);
      setNotice(null);
      try {
        const params = new URLSearchParams({
          q: activeQ,
          format: activeFmt,
        });
        if (pageToken) params.set("pageToken", pageToken);

        const res = await fetch(`/api/youtube/search?${params.toString()}`);
        const data = (await res.json()) as {
          results?: LiveYouTubeSearchResult[];
          nextPageToken?: string | null;
          globalConnected?: boolean;
          openSourceEnabled?: boolean;
          hasOfficialApi?: boolean;
          hasCustomInstance?: boolean;
          providerLabel?: string;
          oauthReady?: boolean;
          hint?: string;
          error?: string;
        };
        if (typeof data.globalConnected === "boolean") {
          setGlobalConnected(data.globalConnected);
        }
        if (typeof data.openSourceEnabled === "boolean") {
          setOpenSourceEnabled(data.openSourceEnabled);
        }
        if (typeof data.hasOfficialApi === "boolean") {
          setHasOfficialApi(data.hasOfficialApi);
        }
        if (typeof data.hasCustomInstance === "boolean") {
          setHasCustomInstance(data.hasCustomInstance);
        }
        if (data.providerLabel) {
          setProviderLabel(data.providerLabel);
        }
        if (typeof data.oauthReady === "boolean") {
          setOauthReady(data.oauthReady);
        }
        if (!res.ok) {
          setNotice({ type: "err", text: data.error || "Search failed." });
          return;
        }
        const incoming = data.results || [];
        setSearchResults((prev) =>
          pageToken ? [...prev, ...incoming] : incoming,
        );
        setNextPageToken(data.nextPageToken || null);
        setActiveAsset(null);
        if (!pageToken) {
          void trackVisitorEvent({
            eventType: "search",
            pagePath: "/",
            mediaTitle: activeQ,
            platform: "youtube",
          });
        }
        if (!pageToken && incoming.length === 0) {
          setNotice({
            type: "err",
            text:
              data.hint ||
              "No videos matched. Connect Global YouTube Search to search all of YouTube worldwide.",
          });
        }
      } finally {
        setSearching(false);
      }
    },
    [searchQuery, searchFormat],
  );

  async function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    await runSearch();
  }

  async function playSearchResult(item: LiveYouTubeSearchResult) {
    const res = await fetch("/api/media", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        url: item.url,
        title: item.title,
        authorName: item.channelTitle,
        description: item.description,
        isLive: item.isLive,
      }),
    });
    if (res.ok) {
      const data = (await res.json()) as { asset?: MediaAsset };
      await loadHome();
      if (data.asset) await openInPlayer(data.asset);
    }
  }

  async function handlePasteWatch(e: React.FormEvent) {
    e.preventDefault();
    if (!pasteUrl.trim()) return;
    setPasting(true);
    setNotice(null);
    try {
      const res = await fetch("/api/media", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: pasteUrl.trim() }),
      });
      const data = (await res.json()) as { asset?: MediaAsset; error?: string };
      if (!res.ok) {
        setNotice({ type: "err", text: data.error || "Invalid URL." });
        return;
      }
      setPasteUrl("");
      await loadHome();
      if (data.asset) await openInPlayer(data.asset);
    } finally {
      setPasting(false);
    }
  }

  async function handleFollowChannel(e: React.FormEvent) {
    e.preventDefault();
    if (!channelInput.trim()) return;
    setAddingChannel(true);
    setNotice(null);
    try {
      const res = await fetch("/api/youtube/channels", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ channel: channelInput.trim() }),
      });
      const data = (await res.json()) as {
        channel?: { title: string };
        syncedCount?: number;
        error?: string;
      };
      if (!res.ok) {
        setNotice({
          type: "err",
          text: data.error || "Could not subscribe to channel.",
        });
        return;
      }
      setChannelInput("");
      setShowAddChannel(false);
      setNotice({
        type: "ok",
        text: `Followed ${data.channel?.title} (${data.syncedCount} videos added to your Home feed).`,
      });
      await loadHome();
    } finally {
      setAddingChannel(false);
    }
  }

  async function handleDelete(id: string) {
    const res = await fetch(`/api/media/${id}`, { method: "DELETE" });
    if (res.ok) {
      if (activeAsset?.id === id) setActiveAsset(null);
      await loadHome();
    }
  }

  return (
    <div className="space-y-5">
      {/* OmniPulse Search Engine & Direct URL Strip */}
      <section className="rounded-2xl border border-white/10 bg-gradient-to-b from-zinc-900/95 to-zinc-950/90 p-3.5 sm:p-4 shadow-xl shadow-black/40">
        <form
          onSubmit={handleSearch}
          className="flex flex-col gap-2 sm:flex-row sm:items-center rounded-2xl border border-white/15 bg-black/50 p-1.5 transition focus-within:border-rose-500/60 focus-within:ring-2 focus-within:ring-rose-500/20"
        >
          <div className="flex min-w-0 flex-1 items-center gap-2 pl-2.5">
            <Search className="h-4 w-4 shrink-0 text-rose-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={
                globalConnected
                  ? "Search all of YouTube globally (videos, Shorts, live streams, music)..."
                  : "Search connected channels or enable Global YouTube Search..."
              }
              className="min-w-0 flex-1 bg-transparent py-2 text-sm text-white placeholder:text-zinc-500 focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery("");
                  setSearchResults([]);
                  setNextPageToken(null);
                }}
                className="rounded-lg p-1.5 text-zinc-400 hover:bg-white/10 hover:text-white"
                aria-label="Clear search"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 sm:justify-end sm:border-l sm:border-white/10 sm:pl-2">
            <div
              role="group"
              aria-label="Search format"
              className="flex items-center gap-1 rounded-xl bg-zinc-900/90 p-1"
            >
              {(
                [
                  { id: "all", label: "All" },
                  { id: "video", label: "Videos" },
                  { id: "short", label: "Shorts" },
                  { id: "live", label: "Live" },
                ] as const
              ).map((fmt) => {
                const activeFmt = searchFormat === fmt.id;
                return (
                  <button
                    key={fmt.id}
                    type="button"
                    aria-pressed={activeFmt}
                    onClick={() => setSearchFormat(fmt.id)}
                    className={`rounded-lg px-2.5 py-1.5 text-[11px] font-medium transition ${
                      activeFmt
                        ? "bg-white/15 text-white shadow-sm"
                        : "text-zinc-400 hover:text-zinc-200"
                    }`}
                  >
                    {fmt.label}
                  </button>
                );
              })}
            </div>

            <button
              type="submit"
              disabled={searching}
              aria-label="Search"
              className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-rose-600 via-red-600 to-fuchsia-600 px-5 py-2.5 text-xs sm:text-sm font-semibold text-white shadow-md shadow-rose-600/25 transition hover:from-rose-500 hover:to-fuchsia-500 disabled:opacity-50"
            >
              <Search className="h-4 w-4" />
              <span>{searching ? "Searching..." : "Search"}</span>
            </button>
          </div>
        </form>

        <div className="mt-3 flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowGlobalModal(true)}
              className={`inline-flex shrink-0 items-center justify-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px] font-semibold transition ${
                globalConnected
                  ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25"
                  : "border-red-500/40 bg-red-500/15 text-red-200 hover:bg-red-500/25"
              }`}
            >
              <Globe className="h-3.5 w-3.5" />
              <span>
                {globalConnected
                  ? `Global YT · ${providerLabel}`
                  : "Connect Global Search"}
              </span>
            </button>

            <span className="hidden sm:inline text-[11px] text-zinc-500">
              Try:
            </span>
            {[
              { label: "Lofi Music", q: "lofi beats mix", fmt: "video" as const },
              { label: "Coding & AI", q: "typescript ai engineering", fmt: "video" as const },
              { label: "Live News", q: "live news stream", fmt: "live" as const },
              { label: "Cooking", q: "cooking recipes", fmt: "all" as const },
            ].map((topic) => (
              <button
                key={topic.label}
                type="button"
                onClick={() => {
                  setSearchQuery(topic.q);
                  setSearchFormat(topic.fmt);
                  void runSearch(undefined, topic.q, topic.fmt);
                }}
                className="rounded-full border border-white/10 bg-zinc-900/80 px-2.5 py-1 text-[11px] text-zinc-300 transition hover:border-rose-500/40 hover:bg-zinc-800 hover:text-white"
              >
                {topic.label}
              </button>
            ))}
          </div>

          <form
            onSubmit={handlePasteWatch}
            className="flex items-center gap-2 rounded-full border border-white/10 bg-black/40 px-3 py-1.5 lg:w-72 xl:w-80"
          >
            <LinkIcon className="h-3.5 w-3.5 shrink-0 text-indigo-400" />
            <input
              type="url"
              value={pasteUrl}
              onChange={(e) => setPasteUrl(e.target.value)}
              placeholder="Paste YouTube or IG Reel URL..."
              className="min-w-0 flex-1 bg-transparent text-xs text-white placeholder:text-zinc-500 focus:outline-none"
            />
            <button
              type="submit"
              disabled={pasting || !pasteUrl.trim()}
              className="shrink-0 rounded-full bg-indigo-600 px-3 py-1 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-40"
            >
              {pasting ? "..." : "Watch"}
            </button>
          </form>
        </div>
      </section>

      {/* YouTube-style Category & Channel Filter Chips */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        {(
          [
            { id: "all", label: "All" },
            { id: "video", label: "Videos" },
            { id: "short", label: "Shorts & Reels" },
            { id: "post", label: "Posts" },
            { id: "live", label: "Live" },
            { id: "youtube", label: "YouTube" },
            { id: "instagram", label: "Instagram" },
          ] as const
        ).map((c) => {
          const active = chip === c.id && channelFilter === "all";
          return (
            <button
              key={c.id}
              type="button"
              onClick={() => {
                setChip(c.id);
                setChannelFilter("all");
                setSearchResults([]);
              }}
              className={`shrink-0 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                active
                  ? "bg-white text-zinc-950"
                  : "bg-zinc-900 text-zinc-200 hover:bg-zinc-800"
              }`}
            >
              {c.label}
            </button>
          );
        })}

        {channels.map((ch) => {
          const active = channelFilter === ch.title;
          return (
            <button
              key={ch.channelId}
              type="button"
              onClick={() => {
                setChip("all");
                setChannelFilter(active ? "all" : ch.title);
                setSearchResults([]);
              }}
              className={`shrink-0 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                active
                  ? "bg-red-600 text-white"
                  : "bg-zinc-900 text-zinc-300 hover:bg-zinc-800"
              }`}
            >
              {ch.title}
            </button>
          );
        })}

        <button
          type="button"
          onClick={() => setShowAddChannel((v) => !v)}
          className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-dashed border-white/20 px-3 py-1.5 text-xs font-medium text-zinc-300 hover:border-white/40 hover:text-white"
        >
          <Plus className="h-3.5 w-3.5" />
          Follow Channel
        </button>
      </div>

      {showAddChannel && (
        <form
          onSubmit={handleFollowChannel}
          className="flex flex-wrap items-center gap-2 rounded-xl border border-white/10 bg-zinc-900/80 p-3"
        >
          <input
            type="text"
            value={channelInput}
            onChange={(e) => setChannelInput(e.target.value)}
            placeholder="Enter YouTube @handle or channel URL (e.g. @mkbhd, @Veritasium)"
            className="min-w-[220px] flex-1 rounded-lg border border-white/10 bg-zinc-950 px-3 py-2 text-xs text-white placeholder:text-zinc-500 focus:outline-none"
          />
          <button
            type="submit"
            disabled={addingChannel || !channelInput.trim()}
            className="rounded-lg bg-red-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-red-500 disabled:opacity-40"
          >
            {addingChannel ? "Syncing..." : "Add to Home Feed"}
          </button>
        </form>
      )}

      {notice && (
        <div
          className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-4 py-2.5 text-xs ${
            notice.type === "ok"
              ? "border-emerald-500/30 bg-emerald-500/15 text-emerald-200"
              : "border-amber-500/30 bg-amber-500/15 text-amber-200"
          }`}
        >
          <div className="flex flex-wrap items-center gap-2">
            <span>{notice.text}</span>
            {!globalConnected && notice.type === "err" && (
              <button
                type="button"
                onClick={() => setShowGlobalModal(true)}
                className="rounded-lg bg-red-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-red-500"
              >
                Connect Global Search
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="text-zinc-300 hover:text-white"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* WATCH MODE (Opens when a video/reel/post is clicked) */}
      {activeAsset ? (
        <div className="space-y-4">
          <button
            type="button"
            onClick={() => {
              setActiveAsset(null);
              setActiveWatchSession(null);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-800"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Home Grid
          </button>

          <div className="grid gap-6 xl:grid-cols-12">
            <div className="xl:col-span-8 space-y-4">
              <div className="overflow-hidden rounded-2xl border border-white/10 bg-black">
                {activeAsset.sourceKind === "youtube_embed" &&
                activeAsset.embedId ? (
                  <div
                    className={
                      activeAsset.mediaKind === "short"
                        ? "mx-auto aspect-[9/16] max-h-[580px] w-full max-w-[330px]"
                        : "aspect-video w-full"
                    }
                  >
                    <iframe
                      key={activeAsset.id}
                      src={`https://www.youtube-nocookie.com/embed/${activeAsset.embedId}?rel=0&modestbranding=1`}
                      title={activeAsset.title}
                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                      allowFullScreen
                      className="h-full w-full border-0"
                    />
                  </div>
                ) : activeAsset.sourceKind === "instagram_embed" &&
                  activeAsset.embedId ? (
                  <div className="flex justify-center py-4">
                    <iframe
                      key={activeAsset.id}
                      src={`https://www.instagram.com/${
                        activeAsset.embedType === "reel" ? "reel" : "p"
                      }/${activeAsset.embedId}/embed/`}
                      title={activeAsset.title}
                      allowFullScreen
                      className="h-[560px] w-full max-w-[420px] rounded-xl border-0 bg-white"
                    />
                  </div>
                ) : (
                  <video
                    key={activeAsset.id}
                    src={`/api/media/${activeAsset.id}/stream`}
                    controls
                    playsInline
                    className="aspect-video w-full"
                  />
                )}
              </div>

              <div className="space-y-3 rounded-2xl border border-white/10 bg-zinc-900/60 p-4">
                <h1 className="text-lg font-semibold text-white">
                  {activeAsset.title}
                </h1>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <div className="flex h-9 w-9 items-center justify-center rounded-full bg-zinc-800 text-xs font-bold text-white">
                      {(activeAsset.authorName || "Y")[0].toUpperCase()}
                    </div>
                    <div>
                      <div className="text-sm font-medium text-white">
                        {activeAsset.authorName}
                      </div>
                      <div className="text-[11px] text-zinc-400">
                        {formatRelativeTime(activeAsset.createdAt)}
                      </div>
                    </div>
                    <PlatformBadge platform={activeAsset.platform} />
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleToggleFavorite(activeAsset.id)}
                      className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-medium ${
                        favoriteIds.includes(activeAsset.id)
                          ? "border-amber-500/40 bg-amber-500/15 text-amber-200"
                          : "border-white/10 bg-zinc-950 text-zinc-200 hover:bg-zinc-800"
                      }`}
                    >
                      <Star
                        className={`h-3.5 w-3.5 ${
                          favoriteIds.includes(activeAsset.id)
                            ? "fill-amber-400 text-amber-400"
                            : ""
                        }`}
                      />
                      {favoriteIds.includes(activeAsset.id)
                        ? "Saved"
                        : "Save"}
                    </button>

                    {activeAsset.downloadAllowed ? (
                      <Link
                        href="/downloads"
                        className="inline-flex items-center gap-1.5 rounded-full bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500"
                      >
                        <Download className="h-3.5 w-3.5" />
                        Download
                      </Link>
                    ) : (
                      activeAsset.remoteUrl && (
                        <a
                          href={activeAsset.remoteUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-3.5 py-1.5 text-xs font-medium text-zinc-200 hover:bg-white/10"
                        >
                          Open Original
                          <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                      )
                    )}
                  </div>
                </div>
                {activeAsset.description && (
                  <p className="text-xs leading-relaxed text-zinc-400">
                    {activeAsset.description}
                  </p>
                )}
              </div>
            </div>

            {/* Up Next Sidebar */}
            <div className="xl:col-span-4 space-y-2.5">
              <div className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                Up Next
              </div>
              <div className="space-y-2 max-h-[620px] overflow-y-auto pr-1">
                {filteredAssets.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => void openInPlayer(item)}
                    className={`flex w-full items-start gap-2.5 rounded-xl p-2 text-left transition ${
                      activeAsset.id === item.id
                        ? "bg-white/10"
                        : "hover:bg-white/5"
                    }`}
                  >
                    <div className="relative h-20 w-36 shrink-0 overflow-hidden rounded-lg bg-zinc-900">
                      {item.thumbnailUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={item.thumbnailUrl}
                          alt={item.title}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="flex h-full items-center justify-center">
                          <PlatformIcon
                            platform={item.platform}
                            className="h-5 w-5 text-zinc-500"
                          />
                        </div>
                      )}
                      <span className="absolute bottom-1 right-1 rounded bg-black/80 px-1 py-0.5 text-[9px] font-bold uppercase text-white">
                        {item.isLive
                          ? "LIVE"
                          : item.embedType || item.mediaKind}
                      </span>
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="line-clamp-2 text-xs font-semibold text-white">
                        {item.title}
                      </div>
                      <div className="mt-1 text-[11px] text-zinc-400">
                        {item.authorName}
                      </div>
                      <div className="text-[10px] text-zinc-500">
                        {formatRelativeTime(item.createdAt)}
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      ) : (
        /* DEFAULT YOUTUBE HOME GRID VIEW */
        <div className="space-y-8">
          {/* Search Results Grid (if searched) */}
          {searchResults.length > 0 && (
            <section className="space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <h2 className="text-base font-semibold text-white">
                    Search Results ({searchResults.length})
                  </h2>
                  {!globalConnected && (
                    <button
                      type="button"
                      onClick={() => setShowGlobalModal(true)}
                      className="rounded-full border border-red-500/30 bg-red-500/15 px-2.5 py-0.5 text-[11px] font-medium text-red-200 hover:bg-red-500/25"
                    >
                      Expand to Global YouTube →
                    </button>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSearchResults([]);
                    setNextPageToken(null);
                  }}
                  className="text-xs text-zinc-400 hover:text-white"
                >
                  Back to Home Feed
                </button>
              </div>
              <div className="grid gap-x-4 gap-y-7 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {searchResults.map((item) => (
                  <button
                    key={item.videoId}
                    type="button"
                    onClick={() => void playSearchResult(item)}
                    className="group text-left"
                  >
                    <div className="relative aspect-video w-full overflow-hidden rounded-xl bg-zinc-900">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={item.thumbnailUrl}
                        alt={item.title}
                        className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                      />
                      {item.isLive && (
                        <span className="absolute bottom-2 right-2 inline-flex items-center gap-1 rounded bg-red-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                          <Radio className="h-2.5 w-2.5" /> LIVE
                        </span>
                      )}
                    </div>
                    <div className="mt-2.5 flex gap-3">
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-zinc-800 text-xs font-bold text-white">
                        {(item.channelTitle || "Y")[0].toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <h3 className="line-clamp-2 text-sm font-semibold leading-snug text-white group-hover:text-indigo-300">
                          {item.title}
                        </h3>
                        <p className="mt-1 text-xs text-zinc-400">
                          {item.channelTitle}
                        </p>
                      </div>
                    </div>
                  </button>
                ))}
              </div>
              {nextPageToken && (
                <div className="flex justify-center pt-2">
                  <button
                    type="button"
                    disabled={searching}
                    onClick={() => void runSearch(nextPageToken)}
                    className="rounded-full border border-white/15 bg-zinc-900 px-5 py-2 text-xs font-semibold text-white hover:bg-zinc-800 disabled:opacity-40"
                  >
                    {searching ? "Loading..." : "Load More Results"}
                  </button>
                </div>
              )}
            </section>
          )}

          {/* Main YouTube Video Grid */}
          {mainVideos.length > 0 && (
            <section className="grid gap-x-4 gap-y-7 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {mainVideos.map((item) => (
                <div key={item.id} className="group relative flex flex-col">
                  <button
                    type="button"
                    onClick={() => void openInPlayer(item)}
                    className="text-left"
                  >
                    <div className="relative aspect-video w-full overflow-hidden rounded-xl bg-zinc-900">
                      {item.thumbnailUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={item.thumbnailUrl}
                          alt={item.title}
                          className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                        />
                      ) : (
                        <div className="flex h-full items-center justify-center bg-gradient-to-br from-zinc-900 to-zinc-800">
                          <PlatformIcon
                            platform={item.platform}
                            className="h-10 w-10 text-zinc-500"
                          />
                        </div>
                      )}
                      <div className="absolute inset-0 flex items-center justify-center bg-black/0 transition group-hover:bg-black/30">
                        <div className="rounded-full bg-black/75 p-3 opacity-0 transition group-hover:opacity-100">
                          <Play className="h-5 w-5 fill-white text-white" />
                        </div>
                      </div>
                      <span className="absolute bottom-2 right-2 rounded bg-black/80 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-white">
                        {item.isLive
                          ? "LIVE"
                          : item.embedType || item.mediaKind}
                      </span>
                    </div>

                    <div className="mt-3 flex gap-3">
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-zinc-800 text-xs font-bold text-zinc-200">
                        {(item.authorName || "O")[0].toUpperCase()}
                      </div>
                      <div className="min-w-0 flex-1 pr-5">
                        <h3 className="line-clamp-2 text-sm font-semibold leading-snug text-white group-hover:text-indigo-300">
                          {item.title}
                        </h3>
                        <div className="mt-1 flex items-center gap-1.5 text-xs text-zinc-400">
                          <PlatformIcon
                            platform={item.platform}
                            className="h-3 w-3 shrink-0"
                          />
                          <span className="truncate">{item.authorName}</span>
                        </div>
                        <div className="text-[11px] text-zinc-500">
                          {formatRelativeTime(item.createdAt)}
                        </div>
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleDelete(item.id)}
                    className="absolute right-1 bottom-1 rounded p-1.5 text-zinc-500 opacity-0 transition hover:bg-zinc-800 hover:text-rose-400 group-hover:opacity-100"
                    title="Remove from feed"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </section>
          )}

          {/* YouTube Shorts & Instagram Reels Shelf */}
          {shortsAndReels.length > 0 && (
            <section className="space-y-4 border-t border-white/10 pt-6">
              <div className="flex items-center gap-2">
                <Flame className="h-5 w-5 text-red-500" />
                <h2 className="text-base font-semibold text-white">
                  Shorts &amp; Reels
                </h2>
              </div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
                {shortsAndReels.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => void openInPlayer(item)}
                    className="group text-left"
                  >
                    <div className="relative aspect-[9/16] w-full overflow-hidden rounded-xl bg-zinc-900">
                      {item.thumbnailUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={item.thumbnailUrl}
                          alt={item.title}
                          className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                        />
                      ) : (
                        <div className="flex h-full items-center justify-center bg-gradient-to-br from-pink-950/40 to-zinc-900">
                          <PlatformIcon
                            platform={item.platform}
                            className="h-8 w-8 text-pink-400"
                          />
                        </div>
                      )}
                      <span className="absolute top-2 left-2 rounded bg-black/75 px-1.5 py-0.5 text-[10px] font-bold uppercase text-white">
                        {item.platform === "instagram" ? "REEL" : "SHORT"}
                      </span>
                    </div>
                    <h3 className="mt-2 line-clamp-2 text-xs font-semibold text-white group-hover:text-indigo-300">
                      {item.title}
                    </h3>
                    <p className="mt-0.5 truncate text-[11px] text-zinc-400">
                      {item.authorName}
                    </p>
                  </button>
                ))}
              </div>
              {nextPageToken && (
                <div className="flex justify-center pt-2">
                  <button
                    type="button"
                    disabled={searching}
                    onClick={() => void runSearch(nextPageToken)}
                    className="rounded-full border border-white/15 bg-zinc-900 px-5 py-2 text-xs font-semibold text-white hover:bg-zinc-800 disabled:opacity-40"
                  >
                    {searching ? "Loading..." : "Load More Results"}
                  </button>
                </div>
              )}
            </section>
          )}

          {filteredAssets.length === 0 && searchResults.length === 0 && (
            <div className="rounded-2xl border border-dashed border-white/10 py-16 text-center text-sm text-zinc-400">
              No items in this category yet. Click{" "}
              <strong className="text-white">+ Follow Channel</strong> or paste
              a YouTube / Instagram link above.
            </div>
          )}
        </div>
      )}

      <GlobalSearchConnectModal
        open={showGlobalModal}
        globalConnected={globalConnected}
        openSourceEnabled={openSourceEnabled}
        hasOfficialApi={hasOfficialApi}
        hasCustomInstance={hasCustomInstance}
        providerLabel={providerLabel}
        oauthReady={oauthReady}
        onClose={() => setShowGlobalModal(false)}
        onConnected={() => {
          void fetch("/api/youtube/search", { cache: "no-store" })
            .then((r) => (r.ok ? r.json() : null))
            .then((s) => {
              if (!s) return;
              setGlobalConnected(Boolean(s.globalConnected));
              if (typeof s.openSourceEnabled === "boolean") {
                setOpenSourceEnabled(s.openSourceEnabled);
              }
              if (typeof s.hasOfficialApi === "boolean") {
                setHasOfficialApi(s.hasOfficialApi);
              }
              if (typeof s.hasCustomInstance === "boolean") {
                setHasCustomInstance(s.hasCustomInstance);
              }
              if (s.providerLabel) setProviderLabel(s.providerLabel);
              if (searchQuery.trim()) {
                void runSearch();
              }
            });
        }}
      />
    </div>
  );
}
