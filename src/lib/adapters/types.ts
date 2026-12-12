import type {
  LiveYouTubeSearchResult,
  MediaAssetKind,
  MediaLicenseType,
  MediaSourceKind,
  PlatformId,
} from "../types";

export interface OAuthTokenBundle {
  accessToken: string;
  refreshToken?: string;
  expiresAt?: string;
  scopes: string[];
}

export interface RemoteProfile {
  externalAccountId: string;
  handle: string;
  displayName: string;
  avatarUrl: string;
  followerCount: number;
}

export interface SyncedMediaItem {
  id: string;
  title: string;
  authorName: string;
  description: string;
  platform: PlatformId;
  sourceKind: MediaSourceKind;
  mediaKind: MediaAssetKind;
  licenseType: MediaLicenseType;
  downloadAllowed: boolean;
  mimeType: string;
  remoteUrl: string;
  embedId: string | null;
  embedType: "video" | "short" | "live" | "reel" | "post" | null;
  thumbnailUrl: string | null;
  isLive: boolean;
  publishedAt: string;
}

export interface AdapterContext {
  accessToken: string;
  externalAccountId: string;
  handle: string;
}

export interface SocialPlatformAdapter {
  readonly platform: PlatformId;
  isLiveConfigured(): boolean;
  getAuthorizationUrl(params: {
    redirectUri: string;
    state: string;
    codeChallenge?: string;
  }): string;
  exchangeAuthorizationCode(params: {
    code: string;
    redirectUri: string;
    codeVerifier?: string;
  }): Promise<OAuthTokenBundle>;
  fetchProfile(ctx: AdapterContext): Promise<RemoteProfile>;
  syncMedia(ctx: AdapterContext): Promise<SyncedMediaItem[]>;
}

export type { LiveYouTubeSearchResult };
