import { PLATFORMS } from "../platforms";
import { getRuntimeSecret } from "../services/config-service";
import { isSafePublicHttpUrl } from "../services/media-service";
import type { LiveYouTubeSearchResult } from "../types";
import { BasePlatformAdapter } from "./base";
import type {
  AdapterContext,
  OAuthTokenBundle,
  RemoteProfile,
  SyncedMediaItem,
} from "./types";

export interface InvidiousSearchItem {
  type?: string;
  videoId?: string;
  title?: string;
  author?: string;
  description?: string;
  descriptionHtml?: string;
  published?: number;
  lengthSeconds?: number;
  liveNow?: boolean;
  videoThumbnails?: Array<{
    quality?: string;
    url?: string;
    width?: number;
  }>;
}

let cachedInvidiousInstances: { urls: string[]; fetchedAt: number } | null = null;
const INVIDIOUS_CACHE_TTL_MS = 10 * 60 * 1000;

export function mapInvidiousSearchResults(
  items: InvidiousSearchItem[],
  instanceOrigin?: string,
): LiveYouTubeSearchResult[] {
  return (Array.isArray(items) ? items : [])
    .filter(
      (item) =>
        Boolean(item?.videoId && item?.title) &&
        (!item.type || item.type === "video"),
    )
    .map((item) => {
      const videoId = item.videoId!.trim();
      const thumbs = item.videoThumbnails || [];
      const preferredThumb =
        thumbs.find((t) => t.quality === "high" || t.quality === "medium") ||
        thumbs[0];
      let thumbnailUrl = preferredThumb?.url || "";
      if (thumbnailUrl.startsWith("/")) {
        thumbnailUrl = instanceOrigin
          ? `${instanceOrigin.replace(/\/$/, "")}${thumbnailUrl}`
          : `https://i.ytimg.com${thumbnailUrl}`;
      }
      if (!thumbnailUrl || !/^https?:\/\//i.test(thumbnailUrl)) {
        thumbnailUrl = `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
      }

      const publishedAt =
        typeof item.published === "number" && item.published > 0
          ? new Date(item.published * 1000).toISOString()
          : new Date().toISOString();

      return {
        videoId,
        title: item.title!.trim(),
        channelTitle: item.author?.trim() || "YouTube Creator",
        description: (item.description || "").trim(),
        thumbnailUrl,
        publishedAt,
        isLive: Boolean(item.liveNow),
        url: `https://www.youtube.com/watch?v=${videoId}`,
      };
    });
}

async function discoverHealthyInvidiousInstances(): Promise<string[]> {
  const now = Date.now();
  if (
    cachedInvidiousInstances &&
    now - cachedInvidiousInstances.fetchedAt < INVIDIOUS_CACHE_TTL_MS &&
    cachedInvidiousInstances.urls.length > 0
  ) {
    return cachedInvidiousInstances.urls;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7_000);
  try {
    const res = await fetch(
      "https://api.invidious.io/instances.json?sort_by=health",
      {
        signal: controller.signal,
        headers: { Accept: "application/json" },
      },
    );
    if (!res.ok) {
      throw new Error(`Invidious directory returned HTTP ${res.status}`);
    }
    const raw = (await res.json()) as Array<
      [string, { type?: string; api?: boolean; uri?: string }]
    >;
    const urls: string[] = [];
    for (const [host, meta] of raw) {
      if (!meta?.api || meta.type !== "https") continue;
      const candidate =
        meta.uri && isSafePublicHttpUrl(meta.uri)
          ? meta.uri.replace(/\/$/, "")
          : `https://${host}`;
      if (isSafePublicHttpUrl(candidate)) {
        urls.push(candidate);
      }
      if (urls.length >= 8) break;
    }
    if (urls.length > 0) {
      cachedInvidiousInstances = { urls, fetchedAt: now };
    }
    return urls;
  } finally {
    clearTimeout(timer);
  }
}

export class YouTubeAdapter extends BasePlatformAdapter {
  readonly platform = "youtube" as const;

  isLiveConfigured(): boolean {
    return Boolean(
      getRuntimeSecret("YOUTUBE_CLIENT_ID") &&
        getRuntimeSecret("YOUTUBE_CLIENT_SECRET"),
    );
  }

  hasApiKey(): boolean {
    return Boolean(getRuntimeSecret("YOUTUBE_API_KEY"));
  }

  getAuthorizationUrl(params: {
    redirectUri: string;
    state: string;
    codeChallenge?: string;
  }): string {
    const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
    url.searchParams.set("client_id", getRuntimeSecret("YOUTUBE_CLIENT_ID"));
    url.searchParams.set("redirect_uri", params.redirectUri);
    url.searchParams.set("response_type", "code");
    url.searchParams.set("scope", PLATFORMS.youtube.oauthScopes.join(" "));
    url.searchParams.set("access_type", "offline");
    url.searchParams.set("prompt", "consent");
    url.searchParams.set("state", params.state);
    if (params.codeChallenge) {
      url.searchParams.set("code_challenge", params.codeChallenge);
      url.searchParams.set("code_challenge_method", "S256");
    }
    return url.toString();
  }

  async exchangeAuthorizationCode(params: {
    code: string;
    redirectUri: string;
    codeVerifier?: string;
  }): Promise<OAuthTokenBundle> {
    const body = new URLSearchParams({
      code: params.code,
      client_id: getRuntimeSecret("YOUTUBE_CLIENT_ID"),
      client_secret: getRuntimeSecret("YOUTUBE_CLIENT_SECRET"),
      redirect_uri: params.redirectUri,
      grant_type: "authorization_code",
    });
    if (params.codeVerifier) {
      body.set("code_verifier", params.codeVerifier);
    }

    const res = await this.fetchJson<{
      access_token: string;
      refresh_token?: string;
      expires_in?: number;
      scope?: string;
    }>("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body,
    });

    return {
      accessToken: res.access_token,
      refreshToken: res.refresh_token,
      expiresAt: res.expires_in
        ? new Date(Date.now() + res.expires_in * 1000).toISOString()
        : undefined,
      scopes: res.scope ? res.scope.split(" ") : PLATFORMS.youtube.oauthScopes,
    };
  }

  async fetchProfile(ctx: AdapterContext): Promise<RemoteProfile> {
    const data = await this.fetchJson<{
      items?: Array<{
        id: string;
        snippet: {
          title: string;
          customUrl?: string;
          thumbnails?: { default?: { url?: string } };
        };
        statistics?: { subscriberCount?: string };
      }>;
    }>(
      "https://youtube.googleapis.com/youtube/v3/channels?part=snippet,statistics&mine=true",
      {
        headers: { Authorization: `Bearer ${ctx.accessToken}` },
      },
    );

    const channel = data.items?.[0];
    if (!channel) {
      throw new Error("No YouTube channel found for authenticated Google account.");
    }
    return {
      externalAccountId: channel.id,
      handle: channel.snippet.customUrl || `@${channel.snippet.title}`,
      displayName: channel.snippet.title,
      avatarUrl:
        channel.snippet.thumbnails?.default?.url ||
        "https://i.ytimg.com/vi/default/hqdefault.jpg",
      followerCount: Number(channel.statistics?.subscriberCount || 0),
    };
  }

  async syncMedia(ctx: AdapterContext): Promise<SyncedMediaItem[]> {
    const searchRes = await this.fetchJson<{
      items?: Array<{
        id?: { videoId?: string };
        snippet?: {
          title: string;
          description: string;
          channelTitle: string;
          publishedAt: string;
          liveBroadcastContent?: string;
          thumbnails?: { high?: { url?: string }; default?: { url?: string } };
        };
      }>;
    }>(
      "https://youtube.googleapis.com/youtube/v3/search?part=snippet&forMine=true&type=video&order=date&maxResults=15",
      { headers: { Authorization: `Bearer ${ctx.accessToken}` } },
    );

    return (searchRes.items || [])
      .filter((item) => Boolean(item.id?.videoId && item.snippet))
      .map((item) => {
        const videoId = item.id!.videoId!;
        const s = item.snippet!;
        const isLive = s.liveBroadcastContent === "live";
        return {
          id: `yt_live_${videoId}`,
          title: s.title,
          authorName: s.channelTitle,
          description: s.description,
          platform: "youtube",
          sourceKind: "youtube_embed",
          mediaKind: isLive ? "live" : "video",
          licenseType: "official-embed",
          downloadAllowed: false,
          mimeType: "text/html",
          remoteUrl: `https://www.youtube.com/watch?v=${videoId}`,
          embedId: videoId,
          embedType: isLive ? "live" : "video",
          thumbnailUrl:
            s.thumbnails?.high?.url ||
            s.thumbnails?.default?.url ||
            `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
          isLive,
          publishedAt: s.publishedAt,
        };
      });
  }

  async searchPublicYouTube(params: {
    query: string;
    format?: "all" | "video" | "short" | "live";
    liveOnly?: boolean;
    pageToken?: string;
    accessToken?: string;
  }): Promise<{
    results: LiveYouTubeSearchResult[];
    nextPageToken: string | null;
  }> {
    const apiKey = getRuntimeSecret("YOUTUBE_API_KEY");
    if (!apiKey && !params.accessToken) {
      throw new Error(
        "Connect a YouTube Data API Key or Google OAuth to search all of YouTube globally.",
      );
    }

    const url = new URL("https://youtube.googleapis.com/youtube/v3/search");
    url.searchParams.set("part", "snippet");
    url.searchParams.set("type", "video");
    url.searchParams.set("maxResults", "16");
    url.searchParams.set("q", params.query);

    const fmt = params.liveOnly ? "live" : params.format || "all";
    if (fmt === "live") {
      url.searchParams.set("eventType", "live");
    } else if (fmt === "short") {
      url.searchParams.set("videoDuration", "short");
    }
    if (params.pageToken) {
      url.searchParams.set("pageToken", params.pageToken);
    }
    if (!params.accessToken && apiKey) {
      url.searchParams.set("key", apiKey);
    }

    const headers: Record<string, string> = {};
    if (params.accessToken) {
      headers.Authorization = `Bearer ${params.accessToken}`;
    }

    const res = await this.fetchJson<{
      nextPageToken?: string;
      items?: Array<{
        id?: { videoId?: string };
        snippet?: {
          title: string;
          channelTitle: string;
          description: string;
          publishedAt: string;
          liveBroadcastContent?: string;
          thumbnails?: { high?: { url?: string }; default?: { url?: string } };
        };
      }>;
    }>(url.toString(), { headers });

    const results = (res.items || [])
      .filter((i) => Boolean(i.id?.videoId && i.snippet))
      .map((i) => {
        const videoId = i.id!.videoId!;
        const s = i.snippet!;
        return {
          videoId,
          title: s.title,
          channelTitle: s.channelTitle,
          description: s.description,
          thumbnailUrl:
            s.thumbnails?.high?.url ||
            s.thumbnails?.default?.url ||
            `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
          publishedAt: s.publishedAt,
          isLive: s.liveBroadcastContent === "live",
          url: `https://www.youtube.com/watch?v=${videoId}`,
        };
      });

    return {
      results,
      nextPageToken: res.nextPageToken || null,
    };
  }

  async searchOpenSourceYouTube(params: {
    query: string;
    format?: "all" | "video" | "short" | "live";
    pageToken?: string;
  }): Promise<{
    results: LiveYouTubeSearchResult[];
    nextPageToken: string | null;
    instanceUsed: string;
  }> {
    const customInstance = getRuntimeSecret("INVIDIOUS_INSTANCE_URL").trim();
    const candidates: string[] = [];
    if (customInstance) {
      const normalized = customInstance.replace(/\/$/, "");
      if (!isSafePublicHttpUrl(normalized)) {
        throw new Error(
          "Custom Invidious URL must be a valid public http(s) URL.",
        );
      }
      candidates.push(normalized);
    }

    try {
      const discovered = await discoverHealthyInvidiousInstances();
      for (const url of discovered) {
        if (!candidates.includes(url)) candidates.push(url);
      }
    } catch (err) {
      if (candidates.length === 0) {
        throw err instanceof Error
          ? err
          : new Error("Failed to discover public open-source search instances.");
      }
    }

    if (candidates.length === 0) {
      throw new Error(
        "No public open-source Invidious search instances are currently reachable.",
      );
    }

    const parsedPage = Number.parseInt(params.pageToken || "1", 10);
    const page = Number.isFinite(parsedPage) && parsedPage >= 1 ? parsedPage : 1;
    let lastError = "Open-source search request failed.";

    for (const baseUrl of candidates.slice(0, 5)) {
      const searchUrl = new URL(`${baseUrl}/api/v1/search`);
      searchUrl.searchParams.set("q", params.query);
      searchUrl.searchParams.set("type", "video");
      searchUrl.searchParams.set("page", String(page));
      if (params.format === "live") {
        searchUrl.searchParams.set("features", "live");
      } else if (params.format === "short") {
        searchUrl.searchParams.set("duration", "short");
      }

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 7_000);
      try {
        const res = await fetch(searchUrl.toString(), {
          signal: controller.signal,
          headers: { Accept: "application/json" },
        });
        if (!res.ok) {
          lastError = `${baseUrl} returned HTTP ${res.status}`;
          continue;
        }
        const data = (await res.json()) as unknown;
        if (!Array.isArray(data)) {
          lastError = `${baseUrl} returned non-list search response`;
          continue;
        }
        const results = mapInvidiousSearchResults(
          data as InvidiousSearchItem[],
          baseUrl,
        );
        return {
          results,
          nextPageToken: results.length > 0 ? String(page + 1) : null,
          instanceUsed: baseUrl,
        };
      } catch (err) {
        lastError =
          err instanceof Error ? err.message : `${baseUrl} network error`;
      } finally {
        clearTimeout(timer);
      }
    }

    throw new Error(lastError);
  }
}
