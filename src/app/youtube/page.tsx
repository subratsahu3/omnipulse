"use client";

import {
  Disc3,
  EyeOff,
  Film,
  Globe,
  Headphones,
  History,
  Music2,
  Plus,
  Search,
  Shuffle,
  SkipBack,
  SkipForward,
  Star,
  Tv,
  X,
} from "lucide-react";
import { motion } from "motion/react";
import { useCallback, useEffect, useId, useMemo, useState } from "react";
import { GlobalSearchConnectModal } from "@/components/GlobalSearchConnectModal";
import { MediaPlayerStage } from "@/components/MediaPlayerStage";
import { PlatformIcon } from "@/components/PlatformIcon";
import {
  setActiveWatchSession,
  trackVisitorEvent,
} from "@/components/VisitorTracker";
import { formatRelativeTime } from "@/lib/format";
import type { PublicYouTubeChannel } from "@/lib/services/youtube-public-service";
import type {
  LiveYouTubeSearchResult,
  MediaAsset,
  WatchHistoryEntry,
} from "@/lib/types";

type NouTubeMode = "video" | "music";
type LibraryView = "feed" | "favorites" | "history";

export default function YouTubeMusicHubPage() {
  const modeSwitchId = useId();
  const libTabId = useId();

  const [mode, setMode] = useState<NouTubeMode>("video");
  const [hideShorts, setHideShorts] = useState(true);
  const [libraryView, setLibraryView] = useState<LibraryView>("feed");
  const [selectedChannel, setSelectedChannel] = useState<string>("all");
  const [shuffle, setShuffle] = useState(false);

  const [assets, setAssets] = useState<MediaAsset[]>([]);
  const [ffmpegAvailable, setFfmpegAvailable] = useState(false);
  const [channels, setChannels] = useState<PublicYouTubeChannel[]>([]);
  const [history, setHistory] = useState<
    Array<WatchHistoryEntry & { asset: MediaAsset }>
  >([]);
  const [favoriteIds, setFavoriteIds] = useState<string[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);

  const [channelInput, setChannelInput] = useState("");
  const [addingChannel, setAddingChannel] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [searchResults, setSearchResults] = useState<LiveYouTubeSearchResult[]>(
    [],
  );
  const [globalConnected, setGlobalConnected] = useState(false);
  const [openSourceEnabled, setOpenSourceEnabled] = useState(true);
  const [hasOfficialApi, setHasOfficialApi] = useState(false);
  const [hasCustomInstance, setHasCustomInstance] = useState(false);
  const [providerLabel, setProviderLabel] = useState("Open-Source");
  const [oauthReady, setOauthReady] = useState(false);
  const [showGlobalModal, setShowGlobalModal] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    const [mediaRes, chRes, libRes] = await Promise.all([
      fetch("/api/media?platform=youtube", { cache: "no-store" }),
      fetch("/api/youtube/channels", { cache: "no-store" }),
      fetch("/api/library", { cache: "no-store" }),
    ]);

    if (mediaRes.ok) {
      const m = (await mediaRes.json()) as {
        assets: MediaAsset[];
        ffmpegAvailable?: boolean;
      };
      setAssets(m.assets);
      if (typeof m.ffmpegAvailable === "boolean") {
        setFfmpegAvailable(m.ffmpegAvailable);
      }
      setActiveId((prev) =>
        prev && m.assets.some((a) => a.id === prev)
          ? prev
          : m.assets[0]?.id || null,
      );
    }
    if (chRes.ok) {
      const c = (await chRes.json()) as { channels: PublicYouTubeChannel[] };
      setChannels(c.channels);
    }
    if (libRes.ok) {
      const l = (await libRes.json()) as {
        history: Array<WatchHistoryEntry & { asset: MediaAsset }>;
        favoriteIds: string[];
      };
      setHistory(l.history.filter((h) => h.asset.platform === "youtube"));
      setFavoriteIds(l.favoriteIds);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const savedHideShorts =
      typeof window !== "undefined"
        ? localStorage.getItem("omnipulse_hide_shorts")
        : null;

    Promise.all([
      fetch("/api/media?platform=youtube", { cache: "no-store" }).then((r) =>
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
      if (savedHideShorts !== null) {
        setHideShorts(savedHideShorts === "1");
      }
      if (m?.assets) {
        setAssets(m.assets);
        setActiveId((prev) =>
          prev && m.assets.some((a: MediaAsset) => a.id === prev)
            ? prev
            : m.assets[0]?.id || null,
        );
      }
      if (typeof m?.ffmpegAvailable === "boolean") {
        setFfmpegAvailable(m.ffmpegAvailable);
      }
      if (c?.channels) setChannels(c.channels);
      if (l) {
        setHistory(
          (l.history || []).filter(
            (h: WatchHistoryEntry & { asset: MediaAsset }) =>
              h.asset.platform === "youtube",
          ),
        );
        setFavoriteIds(l.favoriteIds || []);
      }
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

  const filteredItems = useMemo(() => {
    let base: MediaAsset[] = [];
    if (libraryView === "favorites") {
      base = assets.filter((a) => favoriteIds.includes(a.id));
    } else if (libraryView === "history") {
      base = history.map((h) => h.asset);
    } else {
      base = assets;
    }

    return base.filter((item) => {
      if (hideShorts && item.mediaKind === "short") return false;
      if (
        selectedChannel !== "all" &&
        item.authorName.toLowerCase() !== selectedChannel.toLowerCase()
      ) {
        return false;
      }
      return true;
    });
  }, [assets, favoriteIds, history, libraryView, hideShorts, selectedChannel]);

  const activeAsset =
    filteredItems.find((a) => a.id === activeId) ||
    assets.find((a) => a.id === activeId) ||
    filteredItems[0] ||
    null;

  const nextHubAsset = useMemo(() => {
    if (!activeAsset || filteredItems.length <= 1) return null;
    const idx = filteredItems.findIndex((a) => a.id === activeAsset.id);
    return filteredItems[idx < 0 ? 0 : (idx + 1) % filteredItems.length] || null;
  }, [activeAsset, filteredItems]);

  const playAsset = useCallback(
    async (asset: MediaAsset) => {
      setActiveId(asset.id);
      setActiveWatchSession({
        mediaId: asset.id,
        mediaTitle: asset.title,
        platform: asset.platform,
      });
      void trackVisitorEvent({
        eventType: "watch",
        pagePath: "/youtube",
        mediaId: asset.id,
        mediaTitle: asset.title,
        platform: asset.platform,
      });
      await fetch("/api/library", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "progress",
          assetId: asset.id,
          positionSeconds: 0,
        }),
      }).catch(() => {});
      await loadAll();
    },
    [loadAll],
  );

  const stepTrack = useCallback(
    (dir: 1 | -1) => {
      if (filteredItems.length === 0) return;
      if (shuffle && dir === 1 && filteredItems.length > 1) {
        const randomIdx = Math.floor(Math.random() * filteredItems.length);
        void playAsset(filteredItems[randomIdx]);
        return;
      }
      const idx = filteredItems.findIndex((a) => a.id === activeAsset?.id);
      const nextIdx =
        idx < 0
          ? 0
          : (idx + dir + filteredItems.length) % filteredItems.length;
      void playAsset(filteredItems[nextIdx]);
    },
    [filteredItems, shuffle, activeAsset?.id, playAsset],
  );

  useEffect(() => {
    if (typeof navigator === "undefined" || !("mediaSession" in navigator)) {
      return;
    }
    if (!activeAsset) return;
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: activeAsset.title,
        artist: activeAsset.authorName || "YouTube",
        album: mode === "music" ? "OmniPulse Music" : "OmniPulse Video",
        artwork: activeAsset.thumbnailUrl
          ? [{ src: activeAsset.thumbnailUrl, sizes: "480x360", type: "image/jpeg" }]
          : [],
      });
      navigator.mediaSession.setActionHandler("nexttrack", () => stepTrack(1));
      navigator.mediaSession.setActionHandler("previoustrack", () =>
        stepTrack(-1),
      );
    } catch {
      // ignore on environments without full MediaSession support
    }
  }, [activeAsset, mode, stepTrack]);

  async function handleToggleFavorite(assetId: string) {
    await fetch("/api/library", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "favorite", assetId }),
    });
    await loadAll();
  }

  async function handleFollowRss(e: React.FormEvent) {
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
        setNotice(data.error || "Could not subscribe to channel RSS feed");
        return;
      }
      setChannelInput("");
      setNotice(
        `Subscribed to ${data.channel?.title} (${data.syncedCount} items)`,
      );
      await loadAll();
    } finally {
      setAddingChannel(false);
    }
  }

  async function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    if (!searchQuery.trim()) return;
    setSearching(true);
    setNotice(null);
    try {
      const res = await fetch(
        `/api/youtube/search?q=${encodeURIComponent(searchQuery.trim())}&format=${hideShorts ? "video" : "all"}`,
      );
      const data = (await res.json()) as {
        results?: LiveYouTubeSearchResult[];
        hint?: string;
        error?: string;
      };
      if (!res.ok) {
        setNotice(data.error || "Search failed");
        return;
      }
      const list = (data.results || []).filter((r) =>
        hideShorts ? !/#shorts?\b/i.test(r.title) : true,
      );
      setSearchResults(list);
      if (list.length === 0 && data.hint) {
        setNotice(data.hint);
      }
    } finally {
      setSearching(false);
    }
  }

  async function playSearchItem(item: LiveYouTubeSearchResult) {
    try {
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
      const data = (await res.json()) as { asset?: MediaAsset; error?: string };
      if (!res.ok || !data.asset) {
        setNotice(data.error || "Could not load video");
        return;
      }
      await playAsset(data.asset);
      void loadAll();
    } catch {
      setNotice("Network error loading video");
    }
  }

  function toggleHideShorts() {
    setHideShorts((prev) => {
      const next = !prev;
      localStorage.setItem("omnipulse_hide_shorts", next ? "1" : "0");
      return next;
    });
  }

  return (
    <div className="space-y-6">
      {/* Header Bar */}
      <div className="liquid-glass flex flex-col gap-3 rounded-2xl p-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2.5">
            <PlatformIcon platform="youtube" className="h-5 w-5 text-[#9ca0ad]" />
            <h1 className="text-lg font-medium tracking-tight text-[#ededf0]">
              Music &amp; feeds
            </h1>
          </div>
          <p className="mt-1 text-xs text-[#9ca0ad]">
            Video and background music playback with no-login RSS subscriptions
            and library history
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl border border-white/[0.08] bg-black/45 p-1">
            {(
              [
                { id: "video", label: "Video", icon: Film },
                { id: "music", label: "Music", icon: Headphones },
              ] as const
            ).map((opt) => {
              const active = mode === opt.id;
              const Icon = opt.icon;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setMode(opt.id)}
                  className={`relative inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                    active ? "text-white" : "text-[#9ca0ad] hover:text-white"
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId={modeSwitchId}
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

          <button
            type="button"
            onClick={() => setShowGlobalModal(true)}
            className="liquid-glass-pill inline-flex h-8 items-center gap-2 rounded-xl px-3 text-xs font-medium text-[#ededf0]"
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                globalConnected ? "bg-[#4cc38a]" : "bg-[#e5484d]"
              }`}
            />
            <Globe className="h-3.5 w-3.5 text-[#9ca0ad]" />
            <span>{globalConnected ? providerLabel : "Connect search"}</span>
          </button>

          <button
            type="button"
            onClick={toggleHideShorts}
            className={`liquid-glass-pill inline-flex h-8 items-center gap-1.5 rounded-xl px-3 text-xs font-medium transition-colors ${
              hideShorts ? "text-[#ededf0]" : "text-[#767b89]"
            }`}
          >
            <EyeOff className="h-3.5 w-3.5" />
            {hideShorts ? "Shorts hidden" : "Show Shorts"}
          </button>
        </div>
      </div>

      {/* RSS Subscribe + Search Bar */}
      <div className="grid gap-3 lg:grid-cols-2">
        <form
          onSubmit={handleFollowRss}
          className="liquid-glass flex items-center gap-2 rounded-2xl p-2"
        >
          <Tv className="ml-2 h-4 w-4 shrink-0 text-[#9ca0ad]" />
          <input
            type="text"
            value={channelInput}
            onChange={(e) => setChannelInput(e.target.value)}
            placeholder="Subscribe to YouTube RSS (@handle or channel URL)"
            className="min-w-0 flex-1 bg-transparent px-1 py-1.5 text-xs text-[#ededf0] placeholder:text-[#767b89] focus:outline-none"
          />
          <button
            type="submit"
            disabled={addingChannel || !channelInput.trim()}
            className="liquid-glass-pill inline-flex h-8 shrink-0 items-center gap-1 rounded-xl px-3 text-xs font-medium text-[#ededf0] disabled:opacity-40"
          >
            <Plus className="h-3.5 w-3.5" />
            {addingChannel ? "Adding" : "Subscribe"}
          </button>
        </form>

        <form
          onSubmit={handleSearch}
          className="liquid-glass flex items-center gap-2 rounded-2xl p-2"
        >
          <Search className="ml-2 h-4 w-4 shrink-0 text-[#9ca0ad]" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search tracks and videos"
            className="min-w-0 flex-1 bg-transparent px-1 py-1.5 text-xs sm:text-sm text-[#ededf0] placeholder:text-[#767b89] focus:outline-none"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery("");
                setSearchResults([]);
              }}
              className="rounded-lg p-1.5 text-[#9ca0ad] hover:bg-white/10 hover:text-white"
              aria-label="Clear search"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
          <button
            type="submit"
            disabled={searching || !searchQuery.trim()}
            className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-xl bg-[#f4f4f6] px-4 text-xs font-medium text-[#0b0c10] hover:bg-white disabled:opacity-40"
          >
            <span>{searching ? "Searching" : "Search"}</span>
          </button>
        </form>
      </div>

      {notice && (
        <div className="liquid-glass flex items-center justify-between rounded-xl px-4 py-2.5 text-xs text-[#ededf0]">
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="text-[#9ca0ad] hover:text-white"
          >
            Dismiss
          </button>
        </div>
      )}

      {searchResults.length > 0 && (
        <div className="liquid-glass rounded-2xl p-4">
          <div className="mb-3 flex items-center justify-between text-xs">
            <span className="font-medium text-[#ededf0]">
              Results ({searchResults.length})
            </span>
            <button
              type="button"
              onClick={() => setSearchResults([])}
              className="text-[#9ca0ad] hover:text-white"
            >
              Clear
            </button>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {searchResults.map((r) => (
              <button
                key={r.videoId}
                type="button"
                onClick={() => void playSearchItem(r)}
                className="overflow-hidden rounded-xl border border-white/[0.08] bg-black/45 text-left hover:border-white/25 transition-colors"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={r.thumbnailUrl}
                  alt={r.title}
                  className="h-28 w-full object-cover"
                />
                <div className="p-2.5">
                  <div className="line-clamp-2 text-xs font-medium text-[#ededf0]">
                    {r.title}
                  </div>
                  <div className="mt-1 truncate text-[11px] text-[#9ca0ad]">
                    {r.channelTitle}
                  </div>
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Main Split: Player + Queue */}
      <div className="grid gap-6 xl:grid-cols-12">
        <div className="xl:col-span-7 space-y-4">
          {!activeAsset ? (
            <div className="liquid-glass flex h-80 items-center justify-center rounded-2xl text-sm text-[#9ca0ad]">
              Subscribe to a channel above or show Shorts to begin playback
            </div>
          ) : (
            <div className="liquid-glass overflow-hidden rounded-2xl p-1.5">
              <div className="overflow-hidden rounded-xl bg-[#0b0c10]">
                {mode === "music" && (
                  <div className="flex flex-col sm:flex-row items-center gap-4 border-b border-white/[0.08] bg-black/50 p-4">
                    <div className="relative h-24 w-24 shrink-0 overflow-hidden rounded-xl border border-white/10 bg-[#13151d] flex items-center justify-center">
                      {activeAsset.thumbnailUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={activeAsset.thumbnailUrl}
                          alt={activeAsset.title}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <Disc3 className="h-9 w-9 text-[#9ca0ad]" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1 text-center sm:text-left">
                      <div className="inline-flex items-center gap-1.5 text-xs text-[#9ca0ad]">
                        <Music2 className="h-3.5 w-3.5" />
                        Audio mode · MediaSession active
                      </div>
                      <h2 className="mt-1 line-clamp-1 text-base font-medium text-[#ededf0]">
                        {activeAsset.title}
                      </h2>
                      <p className="text-xs text-[#9ca0ad]">
                        {activeAsset.authorName}
                      </p>
                      <div className="mt-3 flex flex-wrap items-center justify-center sm:justify-start gap-2">
                        <button
                          type="button"
                          onClick={() => stepTrack(-1)}
                          className="liquid-glass-pill rounded-lg p-2 text-[#ededf0]"
                          aria-label="Previous track"
                        >
                          <SkipBack className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => stepTrack(1)}
                          className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#f4f4f6] px-3 text-xs font-medium text-[#0b0c10] hover:bg-white"
                        >
                          <SkipForward className="h-3.5 w-3.5" />
                          Next track
                        </button>
                        <button
                          type="button"
                          onClick={() => setShuffle((s) => !s)}
                          className={`liquid-glass-pill inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-xs ${
                            shuffle ? "text-white border-white/25" : "text-[#9ca0ad]"
                          }`}
                        >
                          <Shuffle className="h-3.5 w-3.5" />
                          Shuffle
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                <MediaPlayerStage
                  key={activeAsset.id}
                  asset={activeAsset}
                  musicMode={mode === "music"}
                  ffmpegAvailable={ffmpegAvailable}
                  nextAsset={nextHubAsset}
                  onNextVideo={() => stepTrack(1)}
                  onAssetCreated={(created) => {
                    setActiveId(created.id);
                    void loadAll();
                  }}
                />
              </div>

              <div className="flex items-start justify-between gap-3 p-3.5">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    {activeAsset.isLive && (
                      <span className="inline-flex items-center gap-1.5 rounded-md bg-white/10 px-2 py-0.5 font-mono text-[10px] text-white">
                        <span className="h-1.5 w-1.5 rounded-full bg-[#e5484d]" />
                        Live
                      </span>
                    )}
                    <span className="text-xs tabular-nums text-[#9ca0ad]">
                      {activeAsset.authorName} ·{" "}
                      {formatRelativeTime(activeAsset.createdAt)}
                    </span>
                  </div>
                  <h2 className="mt-1 text-base font-medium text-[#ededf0]">
                    {activeAsset.title}
                  </h2>
                </div>

                <button
                  type="button"
                  onClick={() => void handleToggleFavorite(activeAsset.id)}
                  className="liquid-glass-pill inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-3 text-xs font-medium text-[#ededf0]"
                >
                  <Star
                    className={`h-3.5 w-3.5 ${
                      favoriteIds.includes(activeAsset.id)
                        ? "fill-[#ededf0] text-[#ededf0]"
                        : "text-[#9ca0ad]"
                    }`}
                  />
                  {favoriteIds.includes(activeAsset.id) ? "Saved" : "Favorite"}
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Queue & Library Tabs */}
        <div className="liquid-glass xl:col-span-5 rounded-2xl p-4 space-y-3">
          <div className="grid grid-cols-3 gap-1 rounded-xl border border-white/[0.08] bg-black/45 p-1 text-xs font-medium">
            {(
              [
                { id: "feed", label: "Feed", icon: null },
                { id: "favorites", label: "Favorites", icon: Star },
                { id: "history", label: "History", icon: History },
              ] as const
            ).map((tab) => {
              const active = libraryView === tab.id;
              const Icon = tab.icon;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setLibraryView(tab.id)}
                  className={`relative inline-flex items-center justify-center gap-1.5 rounded-lg py-1.5 transition-colors ${
                    active ? "text-white" : "text-[#9ca0ad] hover:text-white"
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId={libTabId}
                      transition={{
                        type: "spring",
                        visualDuration: 0.24,
                        bounce: 0.1,
                      }}
                      className="liquid-glass-pill absolute inset-0 rounded-lg"
                      aria-hidden="true"
                    />
                  )}
                  {Icon && <Icon className="relative z-10 h-3.5 w-3.5" />}
                  <span className="relative z-10">{tab.label}</span>
                </button>
              );
            })}
          </div>

          {channels.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setSelectedChannel("all")}
                className={`rounded-lg px-2.5 py-1 text-xs transition-colors ${
                  selectedChannel === "all"
                    ? "bg-[#f4f4f6] font-medium text-[#0b0c10]"
                    : "liquid-glass-pill text-[#9ca0ad]"
                }`}
              >
                All channels
              </button>
              {channels.map((ch) => (
                <button
                  key={ch.channelId}
                  type="button"
                  onClick={() => setSelectedChannel(ch.title)}
                  className={`rounded-lg px-2.5 py-1 text-xs transition-colors ${
                    selectedChannel === ch.title
                      ? "bg-[#f4f4f6] font-medium text-[#0b0c10]"
                      : "liquid-glass-pill text-[#9ca0ad]"
                  }`}
                >
                  {ch.title}
                </button>
              ))}
            </div>
          )}

          <div className="space-y-2 max-h-[520px] overflow-y-auto pr-1">
            {filteredItems.length === 0 ? (
              <div className="py-12 text-center text-xs text-[#767b89]">
                No items in this view
              </div>
            ) : (
              filteredItems.map((item) => {
                const isSelected = activeAsset?.id === item.id;
                const isFav = favoriteIds.includes(item.id);
                return (
                  <div
                    key={item.id}
                    className={`flex items-start gap-2.5 rounded-xl p-2 transition-colors ${
                      isSelected ? "liquid-glass-pill" : "hover:bg-white/[0.04]"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => void playAsset(item)}
                      className="flex min-w-0 flex-1 items-start gap-2.5 text-left"
                    >
                      <div className="relative h-14 w-24 shrink-0 overflow-hidden rounded-lg bg-[#13151d]">
                        {item.thumbnailUrl && (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={item.thumbnailUrl}
                            alt={item.title}
                            className="h-full w-full object-cover"
                          />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-xs text-[#9ca0ad]">
                          {item.authorName}
                        </div>
                        <div className="mt-0.5 line-clamp-2 text-xs font-medium text-[#ededf0]">
                          {item.title}
                        </div>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleToggleFavorite(item.id)}
                      className="rounded-lg p-1.5 text-[#767b89] hover:text-white"
                      title="Toggle favorite"
                    >
                      <Star
                        className={`h-3.5 w-3.5 ${
                          isFav ? "fill-[#ededf0] text-[#ededf0]" : ""
                        }`}
                      />
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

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
            });
        }}
      />
    </div>
  );
}
