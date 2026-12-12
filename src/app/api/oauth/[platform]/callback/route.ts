import { NextRequest, NextResponse } from "next/server";
import { getAdapter } from "@/lib/adapters/registry";
import { verifyOAuthState } from "@/lib/crypto";
import { isPlatformId } from "@/lib/platforms";
import { connectLiveAccount } from "@/lib/services/accounts-service";
import { syncPlatform } from "@/lib/services/sync-service";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ platform: string }> },
) {
  const { platform } = await context.params;
  const origin =
    process.env.NEXT_PUBLIC_APP_URL || req.nextUrl.origin || "http://localhost:3000";

  if (!isPlatformId(platform)) {
    return NextResponse.redirect(
      `${origin}/connect?error=${encodeURIComponent("Invalid platform")}`,
    );
  }

  const errorParam = req.nextUrl.searchParams.get("error");
  if (errorParam) {
    return NextResponse.redirect(
      `${origin}/connect?error=${encodeURIComponent(errorParam)}`,
    );
  }

  const code = req.nextUrl.searchParams.get("code");
  const rawState = req.nextUrl.searchParams.get("state");
  if (!code || !rawState) {
    return NextResponse.redirect(
      `${origin}/connect?error=${encodeURIComponent("Missing OAuth code or state")}`,
    );
  }

  const state = verifyOAuthState(rawState);
  if (!state || state.platform !== platform) {
    return NextResponse.redirect(
      `${origin}/connect?error=${encodeURIComponent("Invalid or expired OAuth state")}`,
    );
  }

  try {
    const adapter = getAdapter(platform);
    const redirectUri = `${origin}/api/oauth/${platform}/callback`;
    const tokens = await adapter.exchangeAuthorizationCode({
      code,
      redirectUri,
      codeVerifier: state.codeVerifier,
    });

    await connectLiveAccount({
      platform,
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
      expiresAt: tokens.expiresAt,
      scopes: tokens.scopes,
    });
    await syncPlatform(platform);

    return NextResponse.redirect(
      `${origin}/connect?connected=${encodeURIComponent(platform)}`,
    );
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : "OAuth callback exchange failed";
    return NextResponse.redirect(
      `${origin}/connect?error=${encodeURIComponent(msg)}`,
    );
  }
}
