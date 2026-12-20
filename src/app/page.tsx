"use client";

import {
  ArrowLeft,
  Download,
  ExternalLink,
  Flame,
  Globe,
  Link2,
  Play,
  Plus,
  Radio,
  Search,
  Star,
  Trash2,
  X,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useCallback, useEffect, useId, useMemo, useState } from "react";
import { GlobalSearchConnectModal } from "@/components/GlobalSearchConnectModal";
import { MediaPlayerStage } from "@/components/MediaPlayerStage";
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

type CommandMode = "search" | "link" | "channel";

const QUICK_TOPICS = [
  { label: "Lofi mixes", q: "lofi beats mix", fmt: "video" as const },
  { label: "TypeScript & AI", q: "typescript ai engineering", fmt: "video" as const },
  { label: "Live streams", q: "live news stream", fmt: "live" as const },
  { label: "Cooking", q: "cooking recipes", fmt: "all" as const },
];

export default function YouTubeHomePage() {
  const modePillId = useId();
  const catPillId = useId();

  const [assets, setAssets] = useState<MediaAsset[]>([]);
  const [ffmpegAvailable, setFfmpegAvailable] = useState(false);
  const [channels, setChannels] = useState<PublicYouTubeChannel[]>([]);
  const [favoriteIds, setFavoriteIds] = useState<string[]>([]);

  const [chip, setChip] = useState<ChipFilter>("all");
  const [channelFilter, setChannelFilter] = useState<string>("all");
  const [activeAsset, setActiveAsset] = useState<MediaAsset | null>(null);
  const [theaterMode, setTheaterMode] = useState(false);
  const [autoAdvance, setAutoAdvance] = useState(true);

  // Unified Apple Spotlight command bar
  const [commandMode, setCommandMode] = useState<CommandMode>("search");
  const [commandValue, setCommandValue] = useState("");
  const [searchFormat, setSearchFormat] = useState<
    "all" | "video" | "short" | "live"
  >("all");
  const [searching, setSearching] = useState(false);
  const [submittingCmd, setSubmittingCmd] = useState(false);
  const [searchResults, setSearchResults] = useState<LiveYouTubeSearchResult[]>(
    [],
  );
  const [nextPageToken, setNextPageToken] = useState<string | null>(null);

  const [globalConnected, setGlobalConnected] = useState(false);
  const [openSourceEnabled, setOpenSourceEnabled] = useState(true);
  const [hasOfficialApi, setHasOfficialApi] = useState(false);
  const [hasCustomInstance, setHasCustomInstance] = useState(false);
  const [providerLabel, setProviderLabel] = useState("Open-Source");
  const [oauthReady, setOauthReady] = useState(false);
  const [showGlobalModal, setShowGlobalModal] = useState(false);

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
      const m = (await mediaRes.json()) as {
        assets: MediaAsset[];
        ffmpegAvailable?: boolean;
      };
      setAssets(m.assets);
      if (typeof m.ffmpegAvailable === "boolean") {
        setFfmpegAvailable(m.ffmpegAvailable);
      }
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
      if (typeof m?.ffmpegAvailable === "boolean") {
        setFfmpegAvailable(m.ffmpegAvailable);
      }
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

  const nextWatchAsset = useMemo(() => {
    if (!activeAsset || filteredAssets.length <= 1) return null;
    const idx = filteredAssets.findIndex((a) => a.id === activeAsset.id);
    if (idx < 0) return filteredAssets[0] || null;
    return filteredAssets[(idx + 1) % filteredAssets.length] || null;
  }, [activeAsset, filteredAssets]);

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
      const activeQ = (overrideQuery ?? commandValue).trim();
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
        if (data.providerLabel) setProviderLabel(data.providerLabel);
        if (typeof data.oauthReady === "boolean") {
          setOauthReady(data.oauthReady);
        }
        if (!res.ok) {
          setNotice({ type: "err", text: data.error || "Search failed" });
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
              "No matching videos found. Connect Global Search to expand results.",
          });
        }
      } finally {
        setSearching(false);
      }
    },
    [commandValue, searchFormat],
  );

  async function openDirectUrl(rawUrl: string) {
    setSubmittingCmd(true);
    setNotice(null);
    try {
      const res = await fetch("/api/media", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: rawUrl.trim() }),
      });
      const data = (await res.json()) as { asset?: MediaAsset; error?: string };
      if (!res.ok || !data.asset) {
        setNotice({ type: "err", text: data.error || "Invalid media link" });
        return;
      }
      setCommandValue("");
      await loadHome();
      await openInPlayer(data.asset);
    } finally {
      setSubmittingCmd(false);
    }
  }

  async function followChannelHandle(rawChannel: string) {
    setSubmittingCmd(true);
    setNotice(null);
    try {
      const res = await fetch("/api/youtube/channels", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ channel: rawChannel.trim() }),
      });
      const data = (await res.json()) as {
        channel?: { title: string };
        syncedCount?: number;
        error?: string;
      };
      if (!res.ok) {
        setNotice({
          type: "err",
          text: data.error || "Could not follow channel",
        });
        return;
      }
      setCommandValue("");
      setNotice({
        type: "ok",
        text: `Followed ${data.channel?.title} (${data.syncedCount} items added)`,
      });
      await loadHome();
    } finally {
      setSubmittingCmd(false);
    }
  }

  async function handleCommandSubmit(e: React.FormEvent) {
    e.preventDefault();
    const val = commandValue.trim();
    if (!val) return;

    // Auto-detect pasted http(s) media link even in Search mode
    if (commandMode === "link" || /^https?:\/\//i.test(val)) {
      await openDirectUrl(val);
      return;
    }
    if (commandMode === "channel" || (val.startsWith("@") && !val.includes(" "))) {
      await followChannelHandle(val);
      return;
    }
    await runSearch();
  }

  async function playSearchResult(item: LiveYouTubeSearchResult) {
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
        setNotice({ type: "err", text: data.error || "Could not load video" });
        return;
      }
      await openInPlayer(data.asset);
      void loadHome();
    } catch {
      setNotice({ type: "err", text: "Network error opening video" });
    }
  }

  async function handleDelete(id: string) {
    const res = await fetch(`/api/media/${id}`, { method: "DELETE" });
    if (res.ok) {
      if (activeAsset?.id === id) setActiveAsset(null);
      await loadHome();
    }
  }

  const placeholderText =
    commandMode === "link"
      ? "Paste YouTube, Instagram, MP4, or M3U8 link"
      : commandMode === "channel"
        ? "Enter YouTube handle (for example @Veritasium)"
        : "Search";

  const ModeIcon =
    commandMode === "link" ? Link2 : commandMode === "channel" ? Plus : Search;

  return (
    <div className="space-y-6">
      {/* Unified Apple Spotlight Liquid Glass Command Dock */}
      <section className="liquid-glass rounded-2xl p-3 sm:p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          {/* Segmented Mode Switcher: Search / Link / Channel */}
          <div
            role="group"
            aria-label="Command mode"
            className="inline-flex items-center rounded-xl bg-black/45 p-1 border border-white/[0.07]"
          >
            {(
              [
                { id: "search", label: "Search", icon: Search },
                { id: "link", label: "Paste URL", icon: Link2 },
                { id: "channel", label: "Follow", icon: Plus },
              ] as const
            ).map((opt) => {
              const active = commandMode === opt.id;
              const Icon = opt.icon;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setCommandMode(opt.id)}
                  className={`relative inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                    active ? "text-white" : "text-[#9ca0ad] hover:text-white"
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId={modePillId}
                      transition={{
                        type: "spring",
                        visualDuration: 0.25,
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

          <div className="flex items-center gap-2">
            {commandMode === "search" && (
              <div
                role="group"
                aria-label="Search format"
                className="inline-flex items-center gap-1 rounded-xl bg-black/40 p-1 border border-white/[0.07]"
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
                      className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                        activeFmt
                          ? "bg-white/15 text-white"
                          : "text-[#9ca0ad] hover:text-white"
                      }`}
                    >
                      {fmt.label}
                    </button>
                  );
                })}
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowGlobalModal(true)}
              className="liquid-glass-pill inline-flex h-8 items-center gap-2 rounded-xl px-3 text-xs font-medium text-[#ededf0] transition"
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  globalConnected ? "bg-[#4cc38a]" : "bg-[#e5484d]"
                }`}
              />
              <Globe className="h-3.5 w-3.5 text-[#9ca0ad]" />
              <span className="hidden sm:inline">
                {globalConnected ? providerLabel : "Connect search"}
              </span>
            </button>
          </div>
        </div>

        {/* Single Clean Spotlight Input Bar */}
        <form
          onSubmit={handleCommandSubmit}
          className="flex items-center gap-2 rounded-xl border border-white/10 bg-black/50 p-1.5 transition-colors focus-within:border-white/25"
        >
          <div className="flex min-w-0 flex-1 items-center gap-2.5 pl-2.5">
            <ModeIcon className="h-4 w-4 shrink-0 text-[#9ca0ad]" />
            <input
              type="text"
              value={commandValue}
              onChange={(e) => setCommandValue(e.target.value)}
              placeholder={placeholderText}
              className="min-w-0 flex-1 bg-transparent py-1.5 text-sm text-[#ededf0] placeholder:text-[#767b89] focus:outline-none"
            />
            {commandValue && (
              <button
                type="button"
                onClick={() => {
                  setCommandValue("");
                  if (commandMode === "search") {
                    setSearchResults([]);
                    setNextPageToken(null);
                  }
                }}
                className="rounded-lg p-1.5 text-[#9ca0ad] hover:bg-white/10 hover:text-white transition-colors"
                aria-label="Clear input"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          <motion.button
            type="submit"
            whileTap={{ scale: 0.98 }}
            disabled={searching || submittingCmd || !commandValue.trim()}
            className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-[#f4f4f6] px-4 text-xs sm:text-sm font-medium text-[#0b0c10] hover:bg-white disabled:opacity-40 transition-colors"
          >
            <span>
              {searching
                ? "Searching"
                : submittingCmd
                  ? "Opening"
                  : commandMode === "link"
                    ? "Watch"
                    : commandMode === "channel"
                      ? "Follow"
                      : "Search"}
            </span>
          </motion.button>
        </form>

        {/* Quiet Suggested Queries in Search Mode */}
        {commandMode === "search" && searchResults.length === 0 && !activeAsset && (
          <div className="flex flex-wrap items-center gap-2 pt-0.5">
            <span className="text-xs text-[#767b89]">Suggested</span>
            {QUICK_TOPICS.map((topic) => (
              <button
                key={topic.label}
                type="button"
                onClick={() => {
                  setCommandValue(topic.q);
                  setSearchFormat(topic.fmt);
                  void runSearch(undefined, topic.q, topic.fmt);
                }}
                className="liquid-glass-pill rounded-lg px-2.5 py-1 text-xs text-[#9ca0ad] hover:text-white transition-colors"
              >
                {topic.label}
              </button>
            ))}
          </div>
        )}
      </section>

      {/* Organized Category & Channel Filter Strip */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        <div className="flex items-center gap-1.5">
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
                className={`relative shrink-0 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                  active ? "text-[#0b0c10]" : "text-[#9ca0ad] hover:text-white"
                }`}
              >
                {active && (
                  <motion.span
                    layoutId={catPillId}
                    transition={{
                      type: "spring",
                      visualDuration: 0.24,
                      bounce: 0.1,
                    }}
                    className="absolute inset-0 rounded-lg bg-[#f4f4f6]"
                    aria-hidden="true"
                  />
                )}
                <span className="relative z-10">{c.label}</span>
              </button>
            );
          })}
        </div>

        {channels.length > 0 && (
          <div className="mx-1 h-4 w-px shrink-0 bg-white/10" aria-hidden="true" />
        )}

        <div className="flex items-center gap-1.5">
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
                className={`shrink-0 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                  active
                    ? "bg-white/15 text-white border border-white/15"
                    : "liquid-glass-pill text-[#9ca0ad] hover:text-white"
                }`}
              >
                {ch.title}
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => setCommandMode("channel")}
            className="inline-flex h-7 shrink-0 items-center gap-1 rounded-lg border border-dashed border-white/15 px-2.5 text-xs text-[#9ca0ad] hover:border-white/30 hover:text-white transition-colors"
          >
            <Plus className="h-3.5 w-3.5" />
            Channel
          </button>
        </div>
      </div>

      {/* Notice Banner */}
      <AnimatePresence>
        {notice && (
          <motion.div
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.18 }}
            className="liquid-glass flex flex-wrap items-center justify-between gap-2 rounded-xl px-4 py-2.5 text-xs"
          >
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  notice.type === "ok" ? "bg-[#4cc38a]" : "bg-[#e5484d]"
                }`}
              />
              <span className="text-[#ededf0]">{notice.text}</span>
              {!globalConnected && notice.type === "err" && (
                <button
                  type="button"
                  onClick={() => setShowGlobalModal(true)}
                  className="rounded-lg bg-[#f4f4f6] px-2.5 py-1 text-xs font-medium text-[#0b0c10] hover:bg-white"
                >
                  Connect search
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={() => setNotice(null)}
              className="text-[#9ca0ad] hover:text-white"
            >
              Dismiss
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Watch Mode (Cinema Theater Stage) */}
      <AnimatePresence mode="wait">
        {activeAsset ? (
          <motion.div
            key={`watch-${activeAsset.id}`}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 10 }}
            transition={{ duration: 0.26, ease: [0.22, 1, 0.36, 1] }}
            className="space-y-4"
          >
            <button
              type="button"
              onClick={() => {
                setActiveAsset(null);
                setActiveWatchSession(null);
                setTheaterMode(false);
              }}
              className="liquid-glass-pill inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-medium text-[#ededf0] transition"
            >
              <ArrowLeft className="h-3.5 w-3.5 text-[#9ca0ad]" />
              Back to feed
            </button>

            <div className="grid gap-6 xl:grid-cols-12">
              <div
                className={`${
                  theaterMode ? "xl:col-span-12" : "xl:col-span-8"
                } space-y-4`}
              >
                <div className="liquid-glass overflow-hidden rounded-2xl p-1.5">
                  <div className="overflow-hidden rounded-xl bg-black">
                    <MediaPlayerStage
                      key={activeAsset.id}
                      asset={activeAsset}
                      ffmpegAvailable={ffmpegAvailable}
                      theaterMode={theaterMode}
                      nextAsset={nextWatchAsset}
                      autoAdvance={autoAdvance}
                      onToggleTheater={() => setTheaterMode((t) => !t)}
                      onToggleAutoAdvance={() => setAutoAdvance((v) => !v)}
                      onNextVideo={() => {
                        if (nextWatchAsset) void openInPlayer(nextWatchAsset);
                      }}
                      onAssetCreated={(created) => {
                        setActiveAsset(created);
                        void loadHome();
                      }}
                    />
                  </div>
                </div>

                {/* Calm Glass Metadata Card */}
                <div className="liquid-glass space-y-3 rounded-2xl p-4 sm:p-5">
                  <h1 className="text-lg font-medium leading-snug text-[#ededf0]">
                    {activeAsset.title}
                  </h1>

                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="liquid-glass-pill flex h-9 w-9 items-center justify-center rounded-full text-xs font-medium text-white">
                        {(activeAsset.authorName || "Y")[0].toUpperCase()}
                      </div>
                      <div>
                        <div className="text-sm font-medium text-[#ededf0]">
                          {activeAsset.authorName}
                        </div>
                        <div className="text-xs tabular-nums text-[#767b89]">
                          {formatRelativeTime(activeAsset.createdAt)}
                        </div>
                      </div>
                      <PlatformBadge platform={activeAsset.platform} />
                    </div>

                    <div className="flex items-center gap-2">
                      <motion.button
                        type="button"
                        whileTap={{ scale: 0.97 }}
                        onClick={() => void handleToggleFavorite(activeAsset.id)}
                        className="liquid-glass-pill inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-medium text-[#ededf0]"
                      >
                        <Star
                          className={`h-3.5 w-3.5 ${
                            favoriteIds.includes(activeAsset.id)
                              ? "fill-[#ededf0] text-[#ededf0]"
                              : "text-[#9ca0ad]"
                          }`}
                        />
                        {favoriteIds.includes(activeAsset.id) ? "Saved" : "Save"}
                      </motion.button>

                      {activeAsset.downloadAllowed ? (
                        <a
                          href={`/api/media/${activeAsset.id}/download?format=original&quality=best`}
                          download
                          className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#f4f4f6] px-3.5 text-xs font-medium text-[#0b0c10] hover:bg-white transition-colors"
                        >
                          <Download className="h-3.5 w-3.5" />
                          Download MP4
                        </a>
                      ) : (
                        activeAsset.remoteUrl && (
                          <a
                            href={activeAsset.remoteUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="liquid-glass-pill inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-medium text-[#ededf0]"
                          >
                            Source
                            <ExternalLink className="h-3.5 w-3.5 text-[#9ca0ad]" />
                          </a>
                        )
                      )}
                    </div>
                  </div>

                  {activeAsset.description && (
                    <p className="text-xs leading-relaxed text-[#9ca0ad]">
                      {activeAsset.description}
                    </p>
                  )}
                </div>
              </div>

              {/* Up Next Sidebar */}
              <div
                className={`${
                  theaterMode ? "xl:col-span-12" : "xl:col-span-4"
                } space-y-3`}
              >
                <div className="text-sm font-medium text-[#ededf0]">Up next</div>
                <div
                  className={
                    theaterMode
                      ? "grid gap-3 sm:grid-cols-2 lg:grid-cols-4"
                      : "space-y-2 max-h-[620px] overflow-y-auto pr-1"
                  }
                >
                  {filteredAssets.map((item) => {
                    const isCurrent = activeAsset.id === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => void openInPlayer(item)}
                        className={`flex w-full items-start gap-3 rounded-xl p-2 text-left transition-colors ${
                          isCurrent
                            ? "liquid-glass-pill"
                            : "hover:bg-white/[0.04]"
                        }`}
                      >
                        <div className="relative h-20 w-36 shrink-0 overflow-hidden rounded-lg bg-[#13151d]">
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
                                className="h-5 w-5 text-[#767b89]"
                              />
                            </div>
                          )}
                          <span className="absolute bottom-1.5 right-1.5 inline-flex items-center gap-1 rounded bg-black/80 px-1.5 py-0.5 font-mono text-[10px] text-white backdrop-blur-sm">
                            {item.isLive && (
                              <span className="h-1.5 w-1.5 rounded-full bg-[#e5484d]" />
                            )}
                            {item.isLive
                              ? "Live"
                              : item.embedType || item.mediaKind}
                          </span>
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="line-clamp-2 text-xs font-medium leading-snug text-[#ededf0]">
                            {item.title}
                          </div>
                          <div className="mt-1 truncate text-xs text-[#9ca0ad]">
                            {item.authorName}
                          </div>
                          <div className="mt-0.5 text-[11px] tabular-nums text-[#767b89]">
                            {formatRelativeTime(item.createdAt)}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </motion.div>
        ) : (
          /* Home Grid View */
          <motion.div
            key="home-grid"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.22 }}
            className="space-y-8"
          >
            {/* Global Search Results Grid */}
            {searchResults.length > 0 && (
              <section className="space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <h2 className="text-base font-medium text-[#ededf0]">
                      Results{" "}
                      <span className="font-mono text-xs tabular-nums text-[#767b89]">
                        {searchResults.length}
                      </span>
                    </h2>
                    {!globalConnected && (
                      <button
                        type="button"
                        onClick={() => setShowGlobalModal(true)}
                        className="liquid-glass-pill rounded-lg px-2.5 py-1 text-xs text-[#ededf0]"
                      >
                        Connect global search
                      </button>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setSearchResults([]);
                      setNextPageToken(null);
                    }}
                    className="text-xs text-[#9ca0ad] hover:text-white transition-colors"
                  >
                    Clear results
                  </button>
                </div>

                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                  {searchResults.map((item, idx) => (
                    <motion.button
                      key={item.videoId}
                      type="button"
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{
                        duration: 0.24,
                        delay: Math.min(idx * 0.03, 0.24),
                        ease: [0.22, 1, 0.36, 1],
                      }}
                      whileTap={{ scale: 0.985 }}
                      onClick={() => void playSearchResult(item)}
                      className="liquid-glass group rounded-2xl p-2 text-left transition-colors hover:border-white/20"
                    >
                      <div className="relative aspect-video w-full overflow-hidden rounded-xl bg-[#13151d]">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={item.thumbnailUrl}
                          alt={item.title}
                          className="h-full w-full object-cover transition-opacity duration-200 group-hover:opacity-90"
                        />
                        {item.isLive && (
                          <span className="absolute bottom-2 right-2 inline-flex items-center gap-1 rounded-md bg-black/80 px-2 py-0.5 font-mono text-[10px] font-medium text-white backdrop-blur-md">
                            <Radio className="h-2.5 w-2.5 text-[#e5484d]" /> Live
                          </span>
                        )}
                      </div>
                      <div className="mt-2.5 flex gap-2.5 px-1 pb-1">
                        <div className="liquid-glass-pill flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-medium text-[#ededf0]">
                          {(item.channelTitle || "Y")[0].toUpperCase()}
                        </div>
                        <div className="min-w-0">
                          <h3 className="line-clamp-2 text-sm font-medium leading-snug text-[#ededf0]">
                            {item.title}
                          </h3>
                          <p className="mt-1 truncate text-xs text-[#9ca0ad]">
                            {item.channelTitle}
                          </p>
                        </div>
                      </div>
                    </motion.button>
                  ))}
                </div>

                {nextPageToken && (
                  <div className="flex justify-center pt-2">
                    <button
                      type="button"
                      disabled={searching}
                      onClick={() => void runSearch(nextPageToken)}
                      className="liquid-glass-pill rounded-xl px-5 py-2 text-xs font-medium text-[#ededf0] disabled:opacity-40"
                    >
                      {searching ? "Loading" : "Load more"}
                    </button>
                  </div>
                )}
              </section>
            )}

            {/* Main Video Feed */}
            {mainVideos.length > 0 && (
              <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {mainVideos.map((item, idx) => (
                  <motion.div
                    key={item.id}
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{
                      duration: 0.24,
                      delay: Math.min(idx * 0.03, 0.24),
                      ease: [0.22, 1, 0.36, 1],
                    }}
                    className="liquid-glass group relative flex flex-col rounded-2xl p-2 transition-colors hover:border-white/20"
                  >
                    <button
                      type="button"
                      onClick={() => void openInPlayer(item)}
                      className="text-left"
                    >
                      <div className="relative aspect-video w-full overflow-hidden rounded-xl bg-[#13151d]">
                        {item.thumbnailUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={item.thumbnailUrl}
                            alt={item.title}
                            className="h-full w-full object-cover transition-opacity duration-200 group-hover:opacity-85"
                          />
                        ) : (
                          <div className="flex h-full items-center justify-center">
                            <PlatformIcon
                              platform={item.platform}
                              className="h-8 w-8 text-[#767b89]"
                            />
                          </div>
                        )}
                        <div className="absolute inset-0 flex items-center justify-center opacity-0 transition-opacity duration-150 group-hover:opacity-100">
                          <div className="liquid-glass-elevated flex h-10 w-10 items-center justify-center rounded-full">
                            <Play className="ml-0.5 h-4 w-4 fill-white text-white" />
                          </div>
                        </div>
                        <span className="absolute bottom-2 right-2 inline-flex items-center gap-1 rounded-md bg-black/75 px-1.5 py-0.5 font-mono text-[10px] text-[#ededf0] backdrop-blur-md">
                          {item.isLive && (
                            <span className="h-1.5 w-1.5 rounded-full bg-[#e5484d]" />
                          )}
                          {item.isLive
                            ? "Live"
                            : item.embedType || item.mediaKind}
                        </span>
                      </div>

                      <div className="mt-2.5 flex gap-2.5 px-1 pb-1">
                        <div className="liquid-glass-pill flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-medium text-[#ededf0]">
                          {(item.authorName || "O")[0].toUpperCase()}
                        </div>
                        <div className="min-w-0 flex-1 pr-6">
                          <h3 className="line-clamp-2 text-sm font-medium leading-snug text-[#ededf0]">
                            {item.title}
                          </h3>
                          <div className="mt-1 flex items-center gap-1.5 text-xs text-[#9ca0ad]">
                            <PlatformIcon
                              platform={item.platform}
                              className="h-3 w-3 shrink-0"
                            />
                            <span className="truncate">{item.authorName}</span>
                          </div>
                          <div className="mt-0.5 text-[11px] tabular-nums text-[#767b89]">
                            {formatRelativeTime(item.createdAt)}
                          </div>
                        </div>
                      </div>
                    </button>

                    <div className="absolute right-2.5 bottom-2.5 flex items-center gap-1 opacity-0 transition-opacity duration-150 group-hover:opacity-100">
                      {item.downloadAllowed && (
                        <a
                          href={`/api/media/${item.id}/download?format=original&quality=best`}
                          download
                          title="Download best quality"
                          className="rounded-lg p-1.5 text-[#9ca0ad] hover:bg-white/10 hover:text-white"
                        >
                          <Download className="h-3.5 w-3.5" />
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() => void handleDelete(item.id)}
                        className="rounded-lg p-1.5 text-[#767b89] hover:bg-white/10 hover:text-[#e5484d]"
                        title="Remove from feed"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </motion.div>
                ))}
              </section>
            )}

            {/* Shorts & Reels Shelf */}
            {shortsAndReels.length > 0 && (
              <section className="space-y-4 border-t border-white/[0.07] pt-6">
                <div className="flex items-center gap-2">
                  <Flame className="h-4 w-4 text-[#9ca0ad]" />
                  <h2 className="text-base font-medium text-[#ededf0]">
                    Shorts &amp; Reels
                  </h2>
                </div>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
                  {shortsAndReels.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => void openInPlayer(item)}
                      className="liquid-glass group rounded-2xl p-2 text-left transition-colors hover:border-white/20"
                    >
                      <div className="relative aspect-[9/16] w-full overflow-hidden rounded-xl bg-[#13151d]">
                        {item.thumbnailUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={item.thumbnailUrl}
                            alt={item.title}
                            className="h-full w-full object-cover transition-opacity duration-200 group-hover:opacity-90"
                          />
                        ) : (
                          <div className="flex h-full items-center justify-center">
                            <PlatformIcon
                              platform={item.platform}
                              className="h-7 w-7 text-[#767b89]"
                            />
                          </div>
                        )}
                        <span className="absolute top-2 left-2 rounded-md bg-black/75 px-1.5 py-0.5 font-mono text-[10px] text-[#ededf0] backdrop-blur-md">
                          {item.platform === "instagram" ? "Reel" : "Short"}
                        </span>
                      </div>
                      <h3 className="mt-2 line-clamp-2 px-1 text-xs font-medium text-[#ededf0]">
                        {item.title}
                      </h3>
                      <p className="mt-0.5 truncate px-1 pb-1 text-[11px] text-[#9ca0ad]">
                        {item.authorName}
                      </p>
                    </button>
                  ))}
                </div>
              </section>
            )}

            {filteredAssets.length === 0 && searchResults.length === 0 && (
              <div className="liquid-glass rounded-2xl py-16 text-center text-sm text-[#9ca0ad]">
                No items here yet. Switch to <strong className="text-[#ededf0]">Follow</strong> or{" "}
                <strong className="text-[#ededf0]">Paste URL</strong> in the search bar above.
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>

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
              if (commandMode === "search" && commandValue.trim()) {
                void runSearch();
              }
            });
        }}
      />
    </div>
  );
}
