import type { PlatformId } from "../types";
import type {
  AdapterContext,
  OAuthTokenBundle,
  RemoteProfile,
  SocialPlatformAdapter,
  SyncedMediaItem,
} from "./types";

export class AdapterHttpError extends Error {
  readonly status: number;
  readonly platform: PlatformId;

  constructor(platform: PlatformId, status: number, message: string) {
    super(`[${platform}] HTTP ${status}: ${message}`);
    this.status = status;
    this.platform = platform;
  }
}

export abstract class BasePlatformAdapter implements SocialPlatformAdapter {
  abstract readonly platform: PlatformId;
  abstract isLiveConfigured(): boolean;
  abstract getAuthorizationUrl(params: {
    redirectUri: string;
    state: string;
    codeChallenge?: string;
  }): string;
  abstract exchangeAuthorizationCode(params: {
    code: string;
    redirectUri: string;
    codeVerifier?: string;
  }): Promise<OAuthTokenBundle>;
  abstract fetchProfile(ctx: AdapterContext): Promise<RemoteProfile>;
  abstract syncMedia(ctx: AdapterContext): Promise<SyncedMediaItem[]>;

  protected async fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12_000);
    try {
      const res = await fetch(url, {
        ...init,
        signal: controller.signal,
      });
      const text = await res.text();
      if (!res.ok) {
        throw new AdapterHttpError(
          this.platform,
          res.status,
          text.slice(0, 300) || res.statusText,
        );
      }
      return (text ? JSON.parse(text) : {}) as T;
    } finally {
      clearTimeout(timer);
    }
  }
}
