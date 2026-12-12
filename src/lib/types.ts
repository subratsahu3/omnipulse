export type PlatformId = "youtube" | "instagram";

export type AccountStatus = "connected" | "disconnected" | "error";

export interface PlatformDefinition {
  id: PlatformId;
  name: string;
  shortName: string;
  tagline: string;
  accentHex: string;
  badgeBgClass: string;
  badgeTextClass: string;
  envVars: {
    clientId: string;
    clientSecret: string;
    apiKey?: string;
  };
  oauthScopes: string[];
  docsUrl: string;
}

export interface ConnectedAccount {
  id: string;
  platform: PlatformId;
  externalAccountId: string;
  handle: string;
  displayName: string;
  avatarUrl: string;
  followerCount: number;
  status: AccountStatus;
  scopes: string[];
  lastSyncedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export type MediaSourceKind =
  | "vault_file"
  | "direct_url"
  | "youtube_embed"
  | "instagram_embed"
  | "instagram_graph";

export type MediaAssetKind = "video" | "short" | "post" | "live" | "audio";

export type MediaLicenseType =
  | "creator-owned"
  | "creative-commons"
  | "official-embed";

export interface MediaAsset {
  id: string;
  title: string;
  authorName: string;
  description: string;
  platform: PlatformId;
  sourceKind: MediaSourceKind;
  mediaKind: MediaAssetKind;
  licenseType: MediaLicenseType;
  downloadAllowed: boolean;
  fileName: string | null;
  mimeType: string | null;
  fileSize: number;
  durationSeconds: number | null;
  width: number | null;
  height: number | null;
  remoteUrl: string | null;
  embedId: string | null;
  embedType: "video" | "short" | "live" | "reel" | "post" | null;
  thumbnailUrl: string | null;
  views: number;
  isLive: boolean;
  createdAt: string;
}

export interface LiveYouTubeSearchResult {
  videoId: string;
  title: string;
  channelTitle: string;
  description: string;
  thumbnailUrl: string;
  publishedAt: string;
  isLive: boolean;
  url: string;
}

export interface SyncLog {
  id: string;
  platform: PlatformId;
  status: "success" | "error";
  itemsSynced: number;
  message: string;
  createdAt: string;
}

export interface WatchHistoryEntry {
  assetId: string;
  positionSeconds: number;
  durationSeconds: number | null;
  isFavorite: boolean;
  lastWatchedAt: string;
}

export interface M3uPlaylist {
  id: string;
  name: string;
  sourceUrl: string | null;
  channelCount: number;
  createdAt: string;
}

export interface M3uChannel {
  id: string;
  playlistId: string;
  name: string;
  groupTitle: string;
  logoUrl: string | null;
  streamUrl: string;
  tvgId: string | null;
  isFavorite: boolean;
  createdAt: string;
}
