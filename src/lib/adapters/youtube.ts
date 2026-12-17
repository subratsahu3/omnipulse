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
let lastHealthyInvidiousOrigin: string | null = null;
const cachedOpenSearchResponses = new Map<
  string,
  {
    results: LiveYouTubeSearchResult[];
    nextPageToken: string | null;
    instanceUsed: string;
    engineName: "invidious" | "youtube_direct";
    expiresAt: number;
  }
>();
const INVIDIOUS_CACHE_TTL_MS = 15 * 60 * 1000;
const SEARCH_CACHE_TTL_MS = 60 * 1000;

export function extractYtInitialDataVideos(
  root: unknown,
  limit = 24,
): LiveYouTubeSearchResult[] {
  const results: LiveYouTubeSearchResult[] = [];
  const seen = new Set<string>();
  const stack: unknown[] = [root];

  while (stack.length > 0 && results.length < limit) {
    const node = stack.pop();
    if (!node || typeof node !== "object") continue;

    if (Array.isArray(node)) {
      for (let i = node.length - 1; i >= 0; i--) {
        stack.push(node[i]);
      }
      continue;
    }

    const rec = node as Record<string, unknown>;
    if (rec.videoRenderer && typeof rec.videoRenderer === "object") {
      const v = rec.videoRenderer as Record<string, unknown>;
      const videoId = typeof v.videoId === "string" ? v.videoId.trim() : "";
      if (videoId && !seen.has(videoId)) {
        seen.add(videoId);
        const titleObj = v.title as {
          runs?: Array<{ text?: string }>;
          simpleText?: string;
        };
        const title =
          titleObj?.runs?.map((r) => r.text || "").join("") ||
          titleObj?.simpleText ||
          "";
        const ownerObj = v.ownerText as {
          runs?: Array<{ text?: string }>;
        };
        const channelTitle =
          ownerObj?.runs?.[0]?.text?.trim() || "YouTube Creator";
        const descSnippets = v.detailedMetadataSnippets as Array<{
          snippetText?: { runs?: Array<{ text?: string }> };
        }>;
        const description =
          descSnippets?.[0]?.snippetText?.runs
            ?.map((r) => r.text || "")
            .join("") || "";
        const badges = JSON.stringify(v.badges || "");
        const lengthText = JSON.stringify(v.lengthText || "");
        const isLive =
          /"style":"BADGE_STYLE_TYPE_LIVE_NOW"/.test(badges) ||
          (!lengthText && /LIVE/i.test(badges));
        const thumbs = (
          v.thumbnail as { thumbnails?: Array<{ url?: string }> }
        )?.thumbnails;
        const thumbUrl =
          thumbs?.[thumbs.length - 1]?.url ||
          `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;

        if (title) {
          results.push({
            videoId,
            title: title.trim(),
            channelTitle,
            description: description.trim(),
            thumbnailUrl: thumbUrl.startsWith("//")
              ? `https:${thumbUrl}`
              : thumbUrl,
            publishedAt: new Date().toISOString(),
            isLive,
            url: `https://www.youtube.com/watch?v=${videoId}`,
          });
        }
      }
      continue;
    }

    if (rec.reelItemRenderer && typeof rec.reelItemRenderer === "object") {
      const r = rec.reelItemRenderer as Record<string, unknown>;
      const videoId = typeof r.videoId === "string" ? r.videoId.trim() : "";
      const headline = (r.headline as { simpleText?: string })?.simpleText || "";
      if (videoId && headline && !seen.has(videoId)) {
        seen.add(videoId);
        results.push({
          videoId,
          title: `${headline.trim()} #shorts`,
          channelTitle: "YouTube Shorts",
          description: "",
          thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
          publishedAt: new Date().toISOString(),
          isLive: false,
          url: `https://www.youtube.com/shorts/${videoId}`,
        });
      }
      continue;
    }

    for (const value of Object.values(rec)) {
      if (value && typeof value === "object") {
        stack.push(value);
      }
    }
  }

  return results;
}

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

const INVIDIOUS_STATIC_SEEDS = [
  "https://inv.nadeko.net",
  "https://yt.chocolatemoo53.com",
  "https://invidious.nerdvpn.de",
  "https://iv.datura.network",
];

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
  const timer = setTimeout(() => controller.abort(), 5_000);
  try {
    const res = await fetch(
      "https://api.invidious.io/instances.json?sort_by=health",
      {
        signal: controller.signal,
        headers: { Accept: "application/json" },
      },
    );
    if (!res.ok) {
      return INVIDIOUS_STATIC_SEEDS;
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
    for (const seed of INVIDIOUS_STATIC_SEEDS) {
      if (!urls.includes(seed)) urls.push(seed);
    }
    if (urls.length > 0) {
      cachedInvidiousInstances = { urls, fetchedAt: now };
    }
    return urls.length > 0 ? urls : INVIDIOUS_STATIC_SEEDS;
  } catch {
    return INVIDIOUS_STATIC_SEEDS;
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
    skipCache?: boolean;
  }): Promise<{
    results: LiveYouTubeSearchResult[];
    nextPageToken: string | null;
    instanceUsed: string;
    engineName: "invidious" | "youtube_direct";
    latencyMs: number;
  }> {
    const startMs = Date.now();
    const fmt = params.format || "all";
    const parsedPage = Number.parseInt(params.pageToken || "1", 10);
    const page = Number.isFinite(parsedPage) && parsedPage >= 1 ? parsedPage : 1;
    const cacheKey = `${params.query.toLowerCase()}::${fmt}::${page}`;

    if (!params.skipCache) {
      const cached = cachedOpenSearchResponses.get(cacheKey);
      if (cached && cached.expiresAt > Date.now()) {
        return {
          results: cached.results,
          nextPageToken: cached.nextPageToken,
          instanceUsed: cached.instanceUsed,
          engineName: cached.engineName,
          latencyMs: Date.now() - startMs,
        };
      }
    }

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

    if (
      lastHealthyInvidiousOrigin &&
      !candidates.includes(lastHealthyInvidiousOrigin)
    ) {
      candidates.push(lastHealthyInvidiousOrigin);
    }

    const queryInvidiousNode = async (
      baseUrl: string,
    ): Promise<{
      results: LiveYouTubeSearchResult[];
      nextPageToken: string | null;
      instanceUsed: string;
      engineName: "invidious";
    }> => {
      const searchUrl = new URL(`${baseUrl}/api/v1/search`);
      searchUrl.searchParams.set("q", params.query);
      searchUrl.searchParams.set("type", "video");
      searchUrl.searchParams.set("page", String(page));
      if (fmt === "live") {
        searchUrl.searchParams.set("features", "live");
      } else if (fmt === "short") {
        searchUrl.searchParams.set("duration", "short");
      }

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 6_500);
      try {
        const res = await fetch(searchUrl.toString(), {
          signal: controller.signal,
          headers: { Accept: "application/json" },
        });
        if (!res.ok) {
          throw new Error(`${baseUrl} HTTP ${res.status}`);
        }
        const data = (await res.json()) as unknown;
        if (!Array.isArray(data)) {
          throw new Error(`${baseUrl} non-array JSON`);
        }
        const results = mapInvidiousSearchResults(
          data as InvidiousSearchItem[],
          baseUrl,
        );
        if (results.length === 0) {
          throw new Error(`${baseUrl} empty result list`);
        }
        lastHealthyInvidiousOrigin = baseUrl;
        return {
          results,
          nextPageToken: String(page + 1),
          instanceUsed: baseUrl,
          engineName: "invidious",
        };
      } finally {
        clearTimeout(timer);
      }
    };

    const queryDirectYouTubeInnertube = async (): Promise<{
      results: LiveYouTubeSearchResult[];
      nextPageToken: string | null;
      instanceUsed: string;
      engineName: "youtube_direct";
    }> => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 10_000);
      try {
        const searchQuery = fmt === "short" ? `${params.query} #shorts` : params.query;
        const body: Record<string, unknown> = {
          context: {
            client: {
              clientName: "WEB",
              clientVersion: "2.20240726.00.00",
              hl: "en",
              gl: "US",
            },
          },
          query: searchQuery,
        };
        if (fmt === "video") body.params = "EgIQAQ%3D%3D";
        else if (fmt === "live") body.params = "EgJAAQ%3D%3D";
        else if (fmt === "short") body.params = "EgIYAQ%3D%3D";

        const res = await fetch("https://www.youtube.com/youtubei/v1/search", {
          method: "POST",
          signal: controller.signal,
          headers: {
            "Content-Type": "application/json",
            "User-Agent":
              "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
          },
          body: JSON.stringify(body),
        });
        if (!res.ok) {
          throw new Error(`Direct YouTube returned HTTP ${res.status}`);
        }
        const parsed = (await res.json()) as unknown;
        const results = extractYtInitialDataVideos(parsed, 20);
        if (results.length === 0) {
          throw new Error("Direct YouTube returned zero videos");
        }
        return {
          results,
          nextPageToken: null,
          instanceUsed: "https://www.youtube.com",
          engineName: "youtube_direct",
        };
      } finally {
        clearTimeout(timer);
      }
    };

    const queryInvidiousPool = async (): Promise<{
      results: LiveYouTubeSearchResult[];
      nextPageToken: string | null;
      instanceUsed: string;
      engineName: "invidious";
    }> => {
      const discovered = await discoverHealthyInvidiousInstances();
      for (const url of discovered) {
        if (!candidates.includes(url)) candidates.push(url);
      }
      if (candidates.length === 0) {
        throw new Error("No Invidious instances discovered");
      }
      return Promise.any(
        candidates.slice(0, 4).map((baseUrl) => queryInvidiousNode(baseUrl)),
      );
    };

    const saveToCache = (payload: {
      results: LiveYouTubeSearchResult[];
      nextPageToken: string | null;
      instanceUsed: string;
      engineName: "invidious" | "youtube_direct";
    }) => {
      if (cachedOpenSearchResponses.size > 60) {
        const oldestKey = cachedOpenSearchResponses.keys().next().value;
        if (oldestKey) cachedOpenSearchResponses.delete(oldestKey);
      }
      cachedOpenSearchResponses.set(cacheKey, {
        ...payload,
        expiresAt: Date.now() + SEARCH_CACHE_TTL_MS,
      });
      return {
        ...payload,
        latencyMs: Date.now() - startMs,
      };
    };

    // If user pinned a custom instance, try it first, then auto-failover cleanly
    if (customInstance) {
      try {
        return saveToCache(await queryInvidiousNode(customInstance.replace(/\/$/, "")));
      } catch {
        // Custom node failed -> fail over cleanly to multi-engine race
      }
    }

    // Race cached Invidious / Directory pool + Direct YouTube Innertube concurrently
    const racers: Array<
      Promise<{
        results: LiveYouTubeSearchResult[];
        nextPageToken: string | null;
        instanceUsed: string;
        engineName: "invidious" | "youtube_direct";
      }>
    > = [queryDirectYouTubeInnertube(), queryInvidiousPool()];

    if (candidates.length > 0) {
      racers.push(...candidates.slice(0, 2).map((u) => queryInvidiousNode(u)));
    }

    try {
      const winner = await Promise.any(racers);
      return saveToCache(winner);
    } catch (aggErr) {
      const msg =
        aggErr instanceof AggregateError
          ? aggErr.errors
              .map((e) => (e instanceof Error ? e.message : String(e)))
              .slice(0, 2)
              .join(" | ")
          : aggErr instanceof Error
            ? aggErr.message
            : "All search engines unreachable";
      throw new Error(msg || "All global search engines temporarily unavailable.");
    }
  }

  async resolvePlayableStream(videoId: string): Promise<{
    videoId: string;
    streamUrl: string | null;
    hlsUrl: string | null;
    invidiousEmbedUrl: string | null;
    instanceUsed: string | null;
  }> {
    const cleanId = videoId.trim();
    if (!/^[A-Za-z0-9_-]{11}$/.test(cleanId)) {
      throw new Error("Invalid YouTube video ID.");
    }

    const candidates: string[] = [];
    const customInstance = getRuntimeSecret("INVIDIOUS_INSTANCE_URL").trim();
    if (customInstance && isSafePublicHttpUrl(customInstance)) {
      candidates.push(customInstance.replace(/\/$/, ""));
    }
    if (
      lastHealthyInvidiousOrigin &&
      !candidates.includes(lastHealthyInvidiousOrigin)
    ) {
      candidates.push(lastHealthyInvidiousOrigin);
    }

    try {
      const discovered = await discoverHealthyInvidiousInstances();
      for (const u of discovered) {
        if (!candidates.includes(u)) candidates.push(u);
      }
    } catch {
      // ignore discovery failures
    }

    if (candidates.length === 0) {
      return {
        videoId: cleanId,
        streamUrl: null,
        hlsUrl: null,
        invidiousEmbedUrl: null,
        instanceUsed: null,
      };
    }

    const queryVideo = async (baseUrl: string) => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 6_500);
      try {
        const res = await fetch(
          `${baseUrl}/api/v1/videos/${encodeURIComponent(cleanId)}`,
          { signal: controller.signal, headers: { Accept: "application/json" } },
        );
        if (!res.ok) throw new Error(`${baseUrl} HTTP ${res.status}`);
        const data = (await res.json()) as {
          hlsUrl?: string;
          formatStreams?: Array<{ url?: string; container?: string; qualityLabel?: string }>;
        };
        const mp4 =
          data.formatStreams?.find((f) => f.url && f.container === "mp4")
            ?.url ||
          data.formatStreams?.[0]?.url ||
          null;
        const hls = data.hlsUrl || null;
        if (!mp4 && !hls) {
          throw new Error(`${baseUrl} returned no streams`);
        }
        lastHealthyInvidiousOrigin = baseUrl;
        return {
          videoId: cleanId,
          streamUrl: mp4,
          hlsUrl: hls,
          invidiousEmbedUrl: `${baseUrl}/embed/${cleanId}?autoplay=1`,
          instanceUsed: baseUrl,
        };
      } finally {
        clearTimeout(timer);
      }
    };

    try {
      return await Promise.any(candidates.slice(0, 4).map(queryVideo));
    } catch {
      return {
        videoId: cleanId,
        streamUrl: null,
        hlsUrl: null,
        invidiousEmbedUrl: `${candidates[0]}/embed/${cleanId}?autoplay=1`,
        instanceUsed: candidates[0],
      };
    }
  }
}
