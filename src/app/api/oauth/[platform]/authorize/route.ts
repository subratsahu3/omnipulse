import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getAdapter } from "@/lib/adapters/registry";
import { generatePkcePair, signOAuthState } from "@/lib/crypto";
import { isPlatformId } from "@/lib/platforms";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ platform: string }> },
) {
  const { platform } = await context.params;
  if (!isPlatformId(platform)) {
    return NextResponse.json({ error: "Invalid platform" }, { status: 400 });
  }

  const adapter = getAdapter(platform);
  if (!adapter.isLiveConfigured()) {
    return NextResponse.json(
      {
        error: `Live OAuth credentials for ${platform} are not configured in environment variables.`,
      },
      { status: 400 },
    );
  }

  const origin =
    process.env.NEXT_PUBLIC_APP_URL || req.nextUrl.origin || "http://localhost:3000";
  const redirectUri = `${origin}/api/oauth/${platform}/callback`;
  const needsPkce = platform === "youtube";
  const pkce = needsPkce ? generatePkcePair() : undefined;

  const state = signOAuthState({
    platform,
    nonce: crypto.randomBytes(12).toString("hex"),
    codeVerifier: pkce?.codeVerifier,
    issuedAt: Date.now(),
  });

  const authUrl = adapter.getAuthorizationUrl({
    redirectUri,
    state,
    codeChallenge: pkce?.codeChallenge,
  });

  return NextResponse.redirect(authUrl);
}
