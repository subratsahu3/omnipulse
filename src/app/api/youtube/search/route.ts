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
      ? "Open-Source (Free)"
      : "Local Channels Only";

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

  if (hasOfficialApi) {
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
        globalConnected: true,
        openSourceEnabled,
        hasOfficialApi: true,
        hasCustomInstance,
        oauthReady,
      });
    } catch (err) {
      return NextResponse.json(
        {
          error:
            err instanceof Error ? err.message : "Global YouTube search failed",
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
  }

  let openSourceFallbackHint: string | undefined;
  if (openSourceEnabled) {
    try {
      const { results, nextPageToken, instanceUsed } =
        await yt.searchOpenSourceYouTube({
          query: format === "short" ? `${q} #shorts` : q,
          format,
          pageToken,
        });
      return NextResponse.json({
        results,
        nextPageToken,
        mode: "invidious_opensource",
        providerLabel: "Open-Source (Free)",
        instanceUsed,
        globalConnected: true,
        openSourceEnabled: true,
        hasOfficialApi: false,
        hasCustomInstance,
        oauthReady,
      });
    } catch (err) {
      openSourceFallbackHint = `Open-source federated search temporarily unavailable (${err instanceof Error ? err.message : "network error"}). Showing local channel matches instead.`;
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
