import { NextRequest, NextResponse } from "next/server";
import { getYouTubeAdapter } from "@/lib/adapters/registry";
import { getAccountWithContext } from "@/lib/services/accounts-service";
import {
  getRuntimeSecret,
  isOpenSourceSearchEnabled,
} from "@/lib/services/config-service";
import { listMediaAssets } from "@/lib/services/media-service";

export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams.get("q")?.trim() || "";
  const rawFormat = req.nextUrl.searchParams.get("format") || "all";
  const format =
    rawFormat === "video" || rawFormat === "short" || rawFormat === "live"
      ? rawFormat
      : "all";
  const pageToken = req.nextUrl.searchParams.get("pageToken") || undefined;

  const probe = req.nextUrl.searchParams.get("probe") === "1";

  const account = getAccountWithContext("youtube");
  const hasApiKey = Boolean(getRuntimeSecret("YOUTUBE_API_KEY"));
  const hasOfficialApi = Boolean(hasApiKey || account);
  const openSourceEnabled = isOpenSourceSearchEnabled();
  const hasCustomInstance = Boolean(getRuntimeSecret("INVIDIOUS_INSTANCE_URL"));
  const yt = getYouTubeAdapter();
  const globalConnected = hasOfficialApi || openSourceEnabled;
  const oauthReady = yt.isLiveConfigured();

  const defaultMode = hasOfficialApi
    ? "youtube_api"
    : openSourceEnabled
      ? "invidious_opensource"
      : "local_channels";
  const providerLabel = hasOfficialApi
    ? "YouTube API v3"
    : openSourceEnabled
      ? "Open-Source Auto-Failover"
      : "Local Channels Only";

  if (probe) {
    const started = Date.now();
    if (hasOfficialApi) {
      try {
        const { results } = await yt.searchPublicYouTube({
          query: "music",
          format: "video",
          accessToken: account?.context.accessToken,
        });
        return NextResponse.json({
          ok: true,
          mode: "youtube_api",
          providerLabel: "YouTube API v3",
          instanceUsed: "https://youtube.googleapis.com",
          engineName: "youtube_api",
          latencyMs: Date.now() - started,
          count: results.length,
          failoverUsed: false,
        });
      } catch {
        // Fall through to open-source probe automatically
      }
    }
    if (openSourceEnabled) {
      try {
        const probeRes = await yt.searchOpenSourceYouTube({
          query: "music",
          format: "video",
          skipCache: true,
        });
        return NextResponse.json({
          ok: true,
          mode: "invidious_opensource",
          providerLabel:
            probeRes.engineName === "youtube_direct"
              ? "Direct YouTube Failover"
              : "Open-Source (Invidious)",
          instanceUsed: probeRes.instanceUsed,
          engineName: probeRes.engineName,
          latencyMs: probeRes.latencyMs,
          count: probeRes.results.length,
          failoverUsed: hasOfficialApi,
        });
      } catch (err) {
        return NextResponse.json(
          {
            ok: false,
            error:
              err instanceof Error
                ? err.message
                : "No live global search engine reachable.",
            latencyMs: Date.now() - started,
          },
          { status: 200 },
        );
      }
    }
    return NextResponse.json({
      ok: false,
      error: "Global search is currently disabled.",
      latencyMs: 0,
    });
  }

  if (!q) {
    return NextResponse.json({
      results: [],
      nextPageToken: null,
      mode: defaultMode,
      providerLabel,
      globalConnected,
      openSourceEnabled,
      hasOfficialApi,
      hasCustomInstance,
      oauthReady,
    });
  }

  let officialFailureHint: string | undefined;
  if (hasOfficialApi) {
    const started = Date.now();
    try {
      const { results, nextPageToken } = await yt.searchPublicYouTube({
        query: format === "short" ? `${q} #shorts` : q,
        format,
        pageToken,
        accessToken: account?.context.accessToken,
      });
      return NextResponse.json({
        results,
        nextPageToken,
        mode: "youtube_api",
        providerLabel: "YouTube API v3",
        engineLatencyMs: Date.now() - started,
        failoverUsed: false,
        globalConnected: true,
        openSourceEnabled,
        hasOfficialApi: true,
        hasCustomInstance,
        oauthReady,
      });
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Official API unavailable";
      if (!openSourceEnabled) {
        return NextResponse.json(
          {
            error: msg,
            mode: "youtube_api",
            providerLabel: "YouTube API v3",
            globalConnected,
            openSourceEnabled,
            hasOfficialApi,
            hasCustomInstance,
            oauthReady,
          },
          { status: 400 },
        );
      }
      officialFailureHint = `YouTube API unavailable (${msg}); automatically failed over to Open-Source Search.`;
    }
  }

  let openSourceFallbackHint: string | undefined;
  if (openSourceEnabled) {
    try {
      const { results, nextPageToken, instanceUsed, engineName, latencyMs } =
        await yt.searchOpenSourceYouTube({
          query: format === "short" ? `${q} #shorts` : q,
          format,
          pageToken,
        });
      const resolvedLabel =
        engineName === "youtube_direct"
          ? "Auto-Failover · Direct YT"
          : officialFailureHint
            ? "Auto-Failover · Open-Source"
            : "Open-Source Auto-Failover";
      return NextResponse.json({
        results,
        nextPageToken,
        mode: "invidious_opensource",
        providerLabel: resolvedLabel,
        instanceUsed,
        engineName,
        engineLatencyMs: latencyMs,
        failoverUsed: Boolean(officialFailureHint || engineName === "youtube_direct"),
        hint: officialFailureHint,
        globalConnected: true,
        openSourceEnabled: true,
        hasOfficialApi,
        hasCustomInstance,
        oauthReady,
      });
    } catch (err) {
      openSourceFallbackHint = `Global engines temporarily unavailable (${err instanceof Error ? err.message : "network error"}). Showing local channel matches instead.`;
    }
  }

  const localMatches = listMediaAssets({
    platform: "youtube",
    mediaKind: format === "all" ? "all" : format,
    search: q,
  }).map((m) => ({
    videoId: m.embedId || m.id,
    title: m.title,
    channelTitle: m.authorName,
    description: m.description,
    thumbnailUrl: m.thumbnailUrl || "",
    publishedAt: m.createdAt,
    isLive: m.isLive,
    url: m.remoteUrl || "",
  }));

  return NextResponse.json({
    results: localMatches,
    nextPageToken: null,
    mode: "local_channels",
    providerLabel: "Local Channels Only",
    globalConnected: false,
    openSourceEnabled,
    hasOfficialApi: false,
    hasCustomInstance,
    oauthReady,
    hint:
      openSourceFallbackHint ||
      "Global search is off. Enable Open-Source Free Search or connect a YouTube Data API v3 key to search all of YouTube worldwide.",
  });
}
