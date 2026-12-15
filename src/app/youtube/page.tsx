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
  Radio,
  Search,
  Shuffle,
  SkipBack,
  SkipForward,
  Star,
  Tv,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { GlobalSearchConnectModal } from "@/components/GlobalSearchConnectModal";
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
  const [mode, setMode] = useState<NouTubeMode>("video");
  const [hideShorts, setHideShorts] = useState(true);
  const [libraryView, setLibraryView] = useState<LibraryView>("feed");
  const [selectedChannel, setSelectedChannel] = useState<string>("all");
  const [shuffle, setShuffle] = useState(false);

  const [assets, setAssets] = useState<MediaAsset[]>([]);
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
  const [providerLabel, setProviderLabel] = useState("Open-Source (Free)");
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
      const m = (await mediaRes.json()) as { assets: MediaAsset[] };
      setAssets(m.assets);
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

  // Sync lockscreen & OS Media Session controls (NouTube Music/Background experience)
  useEffect(() => {
    if (typeof navigator === "undefined" || !("mediaSession" in navigator)) {
      return;
    }
    if (!activeAsset) return;
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: activeAsset.title,
        artist: activeAsset.authorName || "YouTube",
        album: mode === "music" ? "OmniPulse NouTube Music" : "OmniPulse YouTube",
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
        setNotice(data.error || "Could not subscribe to channel RSS feed.");
        return;
      }
      setChannelInput("");
      setNotice(
        `Subscribed to ${data.channel?.title} RSS (${data.syncedCount} items, no Google login required).`,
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
        setNotice(data.error || "Search failed.");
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
      await loadAll();
      if (data.asset) await playAsset(data.asset);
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
    <div className="space-y-5">
      {/* NouTube Header + Video/Music Switcher + Hide Shorts */}
      <div className="flex flex-col gap-3 rounded-2xl border border-white/10 bg-zinc-900/70 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <PlatformIcon platform="youtube" className="h-5 w-5 text-red-500" />
            <h1 className="text-xl font-semibold tracking-tight text-white">
              YouTube &amp; Music Hub
            </h1>
            <span className="rounded-full border border-emerald-500/30 bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-semibold uppercase text-emerald-300">
              No Login Needed
            </span>
          </div>
          <p className="mt-1 text-xs text-zinc-400">
            NouTube-inspired combined YouTube Video &amp; Music player with
            no-login RSS subscriptions, Hide Shorts, and local library.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Video vs Music Mode */}
          <div className="inline-flex rounded-xl border border-white/10 bg-zinc-950 p-1">
            <button
              type="button"
              onClick={() => setMode("video")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                mode === "video"
                  ? "bg-red-600 text-white"
                  : "text-zinc-400 hover:text-white"
              }`}
            >
              <Film className="h-3.5 w-3.5" />
              Video
            </button>
            <button
              type="button"
              onClick={() => setMode("music")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                mode === "music"
                  ? "bg-fuchsia-600 text-white"
                  : "text-zinc-400 hover:text-white"
              }`}
            >
              <Headphones className="h-3.5 w-3.5" />
              Music
            </button>
          </div>

          <button
            type="button"
            onClick={() => setShowGlobalModal(true)}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium transition ${
              globalConnected
                ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-200"
                : "border-red-500/40 bg-red-500/15 text-red-200 hover:bg-red-500/25"
            }`}
          >
            <Globe className="h-3.5 w-3.5" />
            {globalConnected ? `Global YT · ${providerLabel}` : "Connect Global Search"}
          </button>

          <button
            type="button"
            onClick={toggleHideShorts}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium transition ${
              hideShorts
                ? "border-amber-500/40 bg-amber-500/15 text-amber-200"
                : "border-white/10 bg-zinc-950 text-zinc-400 hover:text-zinc-200"
            }`}
          >
            <EyeOff className="h-3.5 w-3.5" />
            {hideShorts ? "Shorts Hidden" : "Show Shorts"}
          </button>
        </div>
      </div>

      {/* RSS Subscribe + Search Bar */}
      <div className="grid gap-3 lg:grid-cols-2">
        <form
          onSubmit={handleFollowRss}
          className="flex items-center gap-2 rounded-2xl border border-white/10 bg-zinc-900/60 p-2.5"
        >
          <Tv className="ml-2 h-4 w-4 shrink-0 text-amber-400" />
          <input
            type="text"
            value={channelInput}
            onChange={(e) => setChannelInput(e.target.value)}
            placeholder="Subscribe to YouTube RSS (@handle or channel URL, zero login)..."
            className="min-w-0 flex-1 bg-transparent px-1 py-1.5 text-xs text-white placeholder:text-zinc-500 focus:outline-none"
          />
          <button
            type="submit"
            disabled={addingChannel || !channelInput.trim()}
            className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-zinc-800 px-3 py-2 text-xs font-semibold text-white hover:bg-zinc-700 disabled:opacity-40"
          >
            <Plus className="h-3.5 w-3.5" />
            {addingChannel ? "Adding..." : "Subscribe RSS"}
          </button>
        </form>

        <form
          onSubmit={handleSearch}
          className="flex items-center gap-2 rounded-2xl border border-white/15 bg-black/50 p-1.5 transition focus-within:border-rose-500/60 focus-within:ring-2 focus-within:ring-rose-500/20"
        >
          <Search className="ml-2.5 h-4 w-4 shrink-0 text-rose-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search YouTube videos & music tracks globally..."
            className="min-w-0 flex-1 bg-transparent px-1 py-2 text-xs sm:text-sm text-white placeholder:text-zinc-500 focus:outline-none"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery("");
                setSearchResults([]);
              }}
              className="rounded-lg p-1.5 text-zinc-400 hover:bg-white/10 hover:text-white"
              aria-label="Clear search"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
          <button
            type="submit"
            disabled={searching || !searchQuery.trim()}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-gradient-to-r from-rose-600 via-red-600 to-fuchsia-600 px-4 py-2 text-xs font-semibold text-white shadow-md shadow-rose-600/20 hover:from-rose-500 hover:to-fuchsia-500 disabled:opacity-40"
          >
            <Search className="h-3.5 w-3.5" />
            <span>{searching ? "Searching..." : "Search"}</span>
          </button>
        </form>
      </div>

      {notice && (
        <div className="flex items-center justify-between rounded-xl border border-indigo-500/30 bg-indigo-500/15 px-4 py-2.5 text-xs text-indigo-200">
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="text-zinc-300 hover:text-white"
          >
            Dismiss
          </button>
        </div>
      )}

      {searchResults.length > 0 && (
        <div className="rounded-2xl border border-white/10 bg-zinc-900/60 p-4">
          <div className="mb-3 flex items-center justify-between text-xs">
            <span className="font-semibold text-zinc-200">
              Search Results ({searchResults.length})
            </span>
            <button
              type="button"
              onClick={() => setSearchResults([])}
              className="text-zinc-400 hover:text-white"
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
                className="overflow-hidden rounded-xl border border-white/10 bg-zinc-950 text-left hover:border-red-500/50"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={r.thumbnailUrl}
                  alt={r.title}
                  className="h-28 w-full object-cover"
                />
                <div className="p-2.5">
                  <div className="line-clamp-2 text-xs font-medium text-white">
                    {r.title}
                  </div>
                  <div className="mt-1 truncate text-[11px] text-zinc-400">
                    {r.channelTitle}
                  </div>
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Main Split: Player + Channel/Library Queue */}
      <div className="grid gap-6 xl:grid-cols-12">
        {/* Player Stage */}
        <div className="xl:col-span-7 space-y-4">
          {!activeAsset ? (
            <div className="flex h-80 items-center justify-center rounded-2xl border border-dashed border-white/10 bg-zinc-900/40 text-sm text-zinc-400">
              Subscribe to a YouTube RSS channel above or show Shorts to start
              playing.
            </div>
          ) : (
            <div className="overflow-hidden rounded-2xl border border-white/10 bg-zinc-900/70">
              {mode === "music" && (
                <div className="flex flex-col sm:flex-row items-center gap-4 border-b border-white/10 bg-gradient-to-r from-fuchsia-950/50 via-zinc-950 to-indigo-950/50 p-4">
                  <div className="relative h-24 w-24 shrink-0 overflow-hidden rounded-xl border border-white/15 bg-zinc-900 flex items-center justify-center">
                    {activeAsset.thumbnailUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={activeAsset.thumbnailUrl}
                        alt={activeAsset.title}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <Disc3 className="h-10 w-10 animate-spin text-fuchsia-400" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1 text-center sm:text-left">
                    <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-fuchsia-300">
                      <Music2 className="h-3.5 w-3.5" />
                      NouTube Music Focus · MediaSession Active
                    </div>
                    <h2 className="mt-1 line-clamp-1 text-base font-semibold text-white">
                      {activeAsset.title}
                    </h2>
                    <p className="text-xs text-zinc-400">
                      {activeAsset.authorName}
                    </p>
                    <div className="mt-3 flex flex-wrap items-center justify-center sm:justify-start gap-2">
                      <button
                        type="button"
                        onClick={() => stepTrack(-1)}
                        className="rounded-lg border border-white/15 bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-200 hover:bg-zinc-800"
                        aria-label="Previous track"
                      >
                        <SkipBack className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => stepTrack(1)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-fuchsia-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-fuchsia-500"
                      >
                        <SkipForward className="h-3.5 w-3.5" />
                        Next Track
                      </button>
                      <button
                        type="button"
                        onClick={() => setShuffle((s) => !s)}
                        className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs ${
                          shuffle
                            ? "border-fuchsia-400/50 bg-fuchsia-500/20 text-fuchsia-200"
                            : "border-white/10 bg-zinc-900 text-zinc-400"
                        }`}
                      >
                        <Shuffle className="h-3.5 w-3.5" />
                        Shuffle
                      </button>
                    </div>
                  </div>
                </div>
              )}

              <div className="bg-black">
                {activeAsset.embedId ? (
                  <div
                    className={
                      mode === "music"
                        ? "h-[240px] w-full"
                        : activeAsset.mediaKind === "short"
                          ? "mx-auto aspect-[9/16] max-h-[520px] w-full max-w-[310px]"
                          : "aspect-video w-full"
                    }
                  >
                    <iframe
                      key={`${activeAsset.id}-${mode}`}
                      src={`https://www.youtube-nocookie.com/embed/${activeAsset.embedId}?rel=0&modestbranding=1`}
                      title={activeAsset.title}
                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                      allowFullScreen
                      className="h-full w-full border-0"
                    />
                  </div>
                ) : (
                  <video
                    src={`/api/media/${activeAsset.id}/stream`}
                    controls
                    playsInline
                    className="aspect-video w-full"
                  />
                )}
              </div>

              <div className="flex items-start justify-between gap-3 p-4">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    {activeAsset.isLive && (
                      <span className="inline-flex items-center gap-1 rounded bg-red-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                        <Radio className="h-3 w-3" /> LIVE
                      </span>
                    )}
                    <span className="text-xs text-zinc-400">
                      {activeAsset.authorName} ·{" "}
                      {formatRelativeTime(activeAsset.createdAt)}
                    </span>
                  </div>
                  <h2 className="mt-1 text-base font-semibold text-white">
                    {activeAsset.title}
                  </h2>
                </div>

                <button
                  type="button"
                  onClick={() => void handleToggleFavorite(activeAsset.id)}
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium ${
                    favoriteIds.includes(activeAsset.id)
                      ? "border-amber-500/40 bg-amber-500/15 text-amber-200"
                      : "border-white/10 bg-zinc-950 text-zinc-300 hover:bg-zinc-800"
                  }`}
                >
                  <Star
                    className={`h-3.5 w-3.5 ${
                      favoriteIds.includes(activeAsset.id)
                        ? "fill-amber-400 text-amber-400"
                        : ""
                    }`}
                  />
                  {favoriteIds.includes(activeAsset.id) ? "Saved" : "Favorite"}
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Subscriptions + Library Tabs */}
        <div className="xl:col-span-5 rounded-2xl border border-white/10 bg-zinc-900/60 p-4 space-y-3">
          <div className="grid grid-cols-3 gap-1.5 rounded-xl border border-white/10 bg-zinc-950 p-1 text-xs font-medium">
            <button
              type="button"
              onClick={() => setLibraryView("feed")}
              className={`rounded-lg py-1.5 ${
                libraryView === "feed"
                  ? "bg-red-600 text-white"
                  : "text-zinc-400 hover:text-white"
              }`}
            >
              RSS Feed
            </button>
            <button
              type="button"
              onClick={() => setLibraryView("favorites")}
              className={`inline-flex items-center justify-center gap-1 rounded-lg py-1.5 ${
                libraryView === "favorites"
                  ? "bg-amber-500/25 text-amber-200"
                  : "text-zinc-400 hover:text-white"
              }`}
            >
              <Star className="h-3.5 w-3.5" />
              Favorites
            </button>
            <button
              type="button"
              onClick={() => setLibraryView("history")}
              className={`inline-flex items-center justify-center gap-1 rounded-lg py-1.5 ${
                libraryView === "history"
                  ? "bg-indigo-500/25 text-indigo-200"
                  : "text-zinc-400 hover:text-white"
              }`}
            >
              <History className="h-3.5 w-3.5" />
              History
            </button>
          </div>

          {/* Subscribed Channel Filter */}
          {channels.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setSelectedChannel("all")}
                className={`rounded-full border px-2.5 py-0.5 text-[11px] ${
                  selectedChannel === "all"
                    ? "border-red-500/50 bg-red-500/20 text-red-200"
                    : "border-white/10 bg-zinc-950 text-zinc-400"
                }`}
              >
                All Channels
              </button>
              {channels.map((ch) => (
                <button
                  key={ch.channelId}
                  type="button"
                  onClick={() => setSelectedChannel(ch.title)}
                  className={`rounded-full border px-2.5 py-0.5 text-[11px] ${
                    selectedChannel === ch.title
                      ? "border-red-500/50 bg-red-500/20 text-red-200"
                      : "border-white/10 bg-zinc-950 text-zinc-400"
                  }`}
                >
                  {ch.title}
                </button>
              ))}
            </div>
          )}

          <div className="space-y-2 max-h-[500px] overflow-y-auto pr-1">
            {filteredItems.length === 0 ? (
              <div className="py-10 text-center text-xs text-zinc-500">
                No items in this view.
              </div>
            ) : (
              filteredItems.map((item) => {
                const isSelected = activeAsset?.id === item.id;
                const isFav = favoriteIds.includes(item.id);
                return (
                  <div
                    key={item.id}
                    className={`flex items-start gap-2.5 rounded-xl border p-2.5 transition ${
                      isSelected
                        ? "border-red-500/50 bg-red-500/10"
                        : "border-white/10 bg-zinc-950/60 hover:border-white/25"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => void playAsset(item)}
                      className="flex min-w-0 flex-1 items-start gap-2.5 text-left"
                    >
                      <div className="relative h-14 w-24 shrink-0 overflow-hidden rounded-lg bg-zinc-900">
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
                        <div className="truncate text-[10px] text-zinc-400">
                          {item.authorName}
                        </div>
                        <div className="mt-0.5 line-clamp-2 text-xs font-medium text-white">
                          {item.title}
                        </div>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleToggleFavorite(item.id)}
                      className="p-1 text-zinc-500 hover:text-amber-400"
                      title="Toggle Favorite"
                    >
                      <Star
                        className={`h-3.5 w-3.5 ${
                          isFav ? "fill-amber-400 text-amber-400" : ""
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
