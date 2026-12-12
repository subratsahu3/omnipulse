import type { PlatformDefinition, PlatformId } from "./types";

export const PLATFORM_ORDER: PlatformId[] = ["youtube", "instagram"];

export const PLATFORMS: Record<PlatformId, PlatformDefinition> = {
  youtube: {
    id: "youtube",
    name: "YouTube",
    shortName: "YT",
    tagline: "Live streams, videos, Shorts & channel feed via YouTube Data API v3",
    accentHex: "#FF0033",
    badgeBgClass: "bg-red-500/15 border-red-500/30",
    badgeTextClass: "text-red-400",
    envVars: {
      clientId: "YOUTUBE_CLIENT_ID",
      clientSecret: "YOUTUBE_CLIENT_SECRET",
      apiKey: "YOUTUBE_API_KEY",
    },
    oauthScopes: [
      "https://www.googleapis.com/auth/youtube.readonly",
      "https://www.googleapis.com/auth/youtube.force-ssl",
    ],
    docsUrl: "https://developers.google.com/youtube/v3",
  },
  instagram: {
    id: "instagram",
    name: "Instagram",
    shortName: "IG",
    tagline: "Live Reels, posts & direct creator MP4 media via Instagram Graph API",
    accentHex: "#E1306C",
    badgeBgClass: "bg-pink-500/15 border-pink-500/30",
    badgeTextClass: "text-pink-400",
    envVars: {
      clientId: "META_APP_ID",
      clientSecret: "META_APP_SECRET",
    },
    oauthScopes: [
      "instagram_basic",
      "instagram_manage_insights",
      "pages_show_list",
    ],
    docsUrl: "https://developers.facebook.com/docs/instagram-platform",
  },
};

export function isPlatformId(value: string): value is PlatformId {
  return value in PLATFORMS;
}
