import { PLATFORMS } from "../platforms";
import { getRuntimeSecret } from "../services/config-service";
import { BasePlatformAdapter } from "./base";
import type {
  AdapterContext,
  OAuthTokenBundle,
  RemoteProfile,
  SyncedMediaItem,
} from "./types";

export class InstagramAdapter extends BasePlatformAdapter {
  readonly platform = "instagram" as const;

  isLiveConfigured(): boolean {
    return Boolean(
      getRuntimeSecret("META_APP_ID") && getRuntimeSecret("META_APP_SECRET"),
    );
  }

  getAuthorizationUrl(params: {
    redirectUri: string;
    state: string;
  }): string {
    const url = new URL("https://www.facebook.com/v21.0/dialog/oauth");
    url.searchParams.set("client_id", getRuntimeSecret("META_APP_ID"));
    url.searchParams.set("redirect_uri", params.redirectUri);
    url.searchParams.set("state", params.state);
    url.searchParams.set("scope", PLATFORMS.instagram.oauthScopes.join(","));
    return url.toString();
  }

  async exchangeAuthorizationCode(params: {
    code: string;
    redirectUri: string;
  }): Promise<OAuthTokenBundle> {
    const url = new URL("https://graph.facebook.com/v21.0/oauth/access_token");
    url.searchParams.set("client_id", getRuntimeSecret("META_APP_ID"));
    url.searchParams.set("client_secret", getRuntimeSecret("META_APP_SECRET"));
    url.searchParams.set("redirect_uri", params.redirectUri);
    url.searchParams.set("code", params.code);

    const res = await this.fetchJson<{
      access_token: string;
      expires_in?: number;
    }>(url.toString());

    return {
      accessToken: res.access_token,
      expiresAt: res.expires_in
        ? new Date(Date.now() + res.expires_in * 1000).toISOString()
        : undefined,
      scopes: PLATFORMS.instagram.oauthScopes,
    };
  }

  async fetchProfile(ctx: AdapterContext): Promise<RemoteProfile> {
    const pages = await this.fetchJson<{
      data?: Array<{
        instagram_business_account?: { id: string };
      }>;
    }>(
      `https://graph.facebook.com/v21.0/me/accounts?fields=instagram_business_account&access_token=${encodeURIComponent(ctx.accessToken)}`,
    );

    const igId = pages.data?.find((p) => p.instagram_business_account?.id)
      ?.instagram_business_account?.id;
    if (!igId) {
      throw new Error(
        "No linked Instagram Business/Creator account found on this Meta profile.",
      );
    }

    const profile = await this.fetchJson<{
      id: string;
      username: string;
      name?: string;
      profile_picture_url?: string;
      followers_count?: number;
    }>(
      `https://graph.facebook.com/v21.0/${igId}?fields=id,username,name,profile_picture_url,followers_count&access_token=${encodeURIComponent(ctx.accessToken)}`,
    );

    return {
      externalAccountId: profile.id,
      handle: `@${profile.username}`,
      displayName: profile.name || profile.username,
      avatarUrl:
        profile.profile_picture_url ||
        "https://api.dicebear.com/9.x/shapes/svg?seed=ig",
      followerCount: profile.followers_count || 0,
    };
  }

  async syncMedia(ctx: AdapterContext): Promise<SyncedMediaItem[]> {
    const media = await this.fetchJson<{
      data?: Array<{
        id: string;
        caption?: string;
        media_type?: string;
        media_product_type?: string;
        media_url?: string;
        thumbnail_url?: string;
        permalink?: string;
        timestamp: string;
      }>;
    }>(
      `https://graph.facebook.com/v21.0/${ctx.externalAccountId}/media?fields=id,caption,media_type,media_product_type,media_url,thumbnail_url,permalink,timestamp&limit=15&access_token=${encodeURIComponent(ctx.accessToken)}`,
    );

    return (media.data || [])
      .filter((m) => Boolean(m.media_url))
      .map((m) => {
        const isReel =
          m.media_product_type === "REELS" || m.media_type === "VIDEO";
        return {
          id: `ig_graph_${m.id}`,
          title:
            m.caption?.split("\n")[0]?.slice(0, 80) ||
            (isReel ? "Instagram Reel" : "Instagram Post"),
          authorName: ctx.handle,
          description: m.caption || "",
          platform: "instagram",
          sourceKind: "instagram_graph",
          mediaKind: isReel ? "short" : "post",
          licenseType: "creator-owned",
          downloadAllowed: true,
          mimeType: m.media_type === "VIDEO" ? "video/mp4" : "image/jpeg",
          remoteUrl: m.media_url!,
          embedId: null,
          embedType: isReel ? "reel" : "post",
          thumbnailUrl: m.thumbnail_url || m.media_url || null,
          isLive: false,
          publishedAt: m.timestamp,
        };
      });
  }
}
