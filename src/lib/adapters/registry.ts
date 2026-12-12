import { PLATFORM_ORDER } from "../platforms";
import type { PlatformId } from "../types";
import { InstagramAdapter } from "./meta";
import type { SocialPlatformAdapter } from "./types";
import { YouTubeAdapter } from "./youtube";

const youtubeAdapter = new YouTubeAdapter();
const instagramAdapter = new InstagramAdapter();

const adapters: Record<PlatformId, SocialPlatformAdapter> = {
  youtube: youtubeAdapter,
  instagram: instagramAdapter,
};

export function getAdapter(platform: PlatformId): SocialPlatformAdapter {
  return adapters[platform];
}

export function getYouTubeAdapter(): YouTubeAdapter {
  return youtubeAdapter;
}

export function getAllAdapters(): SocialPlatformAdapter[] {
  return PLATFORM_ORDER.map((id) => adapters[id]);
}
