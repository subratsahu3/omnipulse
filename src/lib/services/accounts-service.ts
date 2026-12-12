import { getAdapter } from "../adapters/registry";
import type { AdapterContext } from "../adapters/types";
import { decryptToken, encryptToken } from "../crypto";
import { getDb } from "../db";
import { PLATFORMS, PLATFORM_ORDER } from "../platforms";
import type { AccountStatus, ConnectedAccount, PlatformId } from "../types";
import { getRuntimeSecret } from "./config-service";

interface AccountRow {
  id: string;
  platform: PlatformId;
  external_account_id: string;
  handle: string;
  display_name: string;
  avatar_url: string;
  follower_count: number;
  status: AccountStatus;
  scopes: string;
  access_token_enc: string | null;
  refresh_token_enc: string | null;
  token_expires_at: string | null;
  last_synced_at: string | null;
  created_at: string;
  updated_at: string;
}

function mapAccountRow(row: AccountRow): ConnectedAccount {
  let scopes: string[] = [];
  try {
    scopes = JSON.parse(row.scopes) as string[];
  } catch {
    scopes = [];
  }
  return {
    id: row.id,
    platform: row.platform,
    externalAccountId: row.external_account_id,
    handle: row.handle,
    displayName: row.display_name,
    avatarUrl: row.avatar_url,
    followerCount: row.follower_count,
    status: row.status,
    scopes,
    lastSyncedAt: row.last_synced_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function listAccounts(): Array<
  ConnectedAccount & { liveConfigured: boolean; apiKeyConfigured: boolean }
> {
  const db = getDb();
  const rows = db
    .prepare("SELECT * FROM accounts")
    .all() as unknown as AccountRow[];
  const byPlatform = new Map<PlatformId, AccountRow>();
  for (const row of rows) {
    byPlatform.set(row.platform, row);
  }

  return PLATFORM_ORDER.map((platform) => {
    const adapter = getAdapter(platform);
    const liveConfigured = adapter.isLiveConfigured();
    const apiKeyConfigured =
      platform === "youtube" ? Boolean(getRuntimeSecret("YOUTUBE_API_KEY")) : false;
    const row = byPlatform.get(platform);
    if (row) {
      return { ...mapAccountRow(row), liveConfigured, apiKeyConfigured };
    }
    const def = PLATFORMS[platform];
    const now = new Date().toISOString();
    return {
      id: `acc_${platform}`,
      platform,
      externalAccountId: "",
      handle: "Not connected",
      displayName: def.name,
      avatarUrl: "",
      followerCount: 0,
      status: "disconnected",
      scopes: def.oauthScopes,
      lastSyncedAt: null,
      createdAt: now,
      updatedAt: now,
      liveConfigured,
      apiKeyConfigured,
    };
  });
}

export function getAccountWithContext(platform: PlatformId): {
  account: ConnectedAccount;
  context: AdapterContext;
} | null {
  const db = getDb();
  const row = db
    .prepare("SELECT * FROM accounts WHERE platform = ?")
    .get(platform) as AccountRow | undefined;
  if (!row || row.status !== "connected" || !row.access_token_enc) {
    return null;
  }

  return {
    account: mapAccountRow(row),
    context: {
      accessToken: decryptToken(row.access_token_enc),
      externalAccountId: row.external_account_id,
      handle: row.handle,
    },
  };
}

export async function connectLiveAccount(params: {
  platform: PlatformId;
  accessToken: string;
  refreshToken?: string;
  expiresAt?: string;
  scopes: string[];
}): Promise<ConnectedAccount> {
  const db = getDb();
  const adapter = getAdapter(params.platform);
  const profile = await adapter.fetchProfile({
    accessToken: params.accessToken,
    externalAccountId: "",
    handle: "",
  });

  const now = new Date().toISOString();
  const id = `acc_${params.platform}`;
  const accessEnc = encryptToken(params.accessToken);
  const refreshEnc = params.refreshToken
    ? encryptToken(params.refreshToken)
    : null;

  db.prepare(
    `
    INSERT INTO accounts (
      id, platform, external_account_id, handle, display_name, avatar_url,
      follower_count, status, scopes, access_token_enc, refresh_token_enc,
      token_expires_at, last_synced_at, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, 'connected', ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(platform) DO UPDATE SET
      external_account_id = excluded.external_account_id,
      handle = excluded.handle,
      display_name = excluded.display_name,
      avatar_url = excluded.avatar_url,
      follower_count = excluded.follower_count,
      status = 'connected',
      scopes = excluded.scopes,
      access_token_enc = excluded.access_token_enc,
      refresh_token_enc = excluded.refresh_token_enc,
      token_expires_at = excluded.token_expires_at,
      last_synced_at = excluded.last_synced_at,
      updated_at = excluded.updated_at
  `,
  ).run(
    id,
    params.platform,
    profile.externalAccountId,
    profile.handle,
    profile.displayName,
    profile.avatarUrl,
    profile.followerCount,
    JSON.stringify(params.scopes),
    accessEnc,
    refreshEnc,
    params.expiresAt || null,
    now,
    now,
    now,
  );

  const saved = db
    .prepare("SELECT * FROM accounts WHERE platform = ?")
    .get(params.platform) as unknown as AccountRow;
  return mapAccountRow(saved);
}

export function disconnectAccount(platform: PlatformId): ConnectedAccount | null {
  const db = getDb();
  const now = new Date().toISOString();
  db.prepare(
    `
    UPDATE accounts
    SET status = 'disconnected',
        access_token_enc = NULL,
        refresh_token_enc = NULL,
        token_expires_at = NULL,
        updated_at = ?
    WHERE platform = ?
  `,
  ).run(now, platform);

  const row = db
    .prepare("SELECT * FROM accounts WHERE platform = ?")
    .get(platform) as AccountRow | undefined;
  return row ? mapAccountRow(row) : null;
}
