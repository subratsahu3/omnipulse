"use client";

import {
  CheckCircle2,
  ExternalLink,
  KeyRound,
  Plus,
  RefreshCw,
  Save,
  ShieldCheck,
  Trash2,
  Unplug,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { AdminLoginPanel } from "@/components/AdminLoginPanel";
import { PlatformIcon } from "@/components/PlatformIcon";
import { formatCompactNumber, formatRelativeTime } from "@/lib/format";
import { PLATFORMS } from "@/lib/platforms";
import type { PublicYouTubeChannel } from "@/lib/services/youtube-public-service";
import type { ConnectedAccount, PlatformId } from "@/lib/types";

type AccountInfo = ConnectedAccount & {
  liveConfigured: boolean;
  apiKeyConfigured: boolean;
};

type ConfigStatus = {
  YOUTUBE_CLIENT_ID: boolean;
  YOUTUBE_CLIENT_SECRET: boolean;
  YOUTUBE_API_KEY: boolean;
  META_APP_ID: boolean;
  META_APP_SECRET: boolean;
};

export default function LiveConnectPage() {
  const [accounts, setAccounts] = useState<AccountInfo[]>([]);
  const [channels, setChannels] = useState<PublicYouTubeChannel[]>([]);
  const [config, setConfig] = useState<ConfigStatus | null>(null);
  const [origin, setOrigin] = useState("http://localhost:3000");
  const [adminAuth, setAdminAuth] = useState<{
    authenticated: boolean;
    username: string | null;
  }>({ authenticated: false, username: null });

  const [channelInput, setChannelInput] = useState("");
  const [ytApiKey, setYtApiKey] = useState("");
  const [ytClientId, setYtClientId] = useState("");
  const [ytClientSecret, setYtClientSecret] = useState("");
  const [metaAppId, setMetaAppId] = useState("");
  const [metaAppSecret, setMetaAppSecret] = useState("");

  const [busy, setBusy] = useState<string | null>(null);
  const [banner, setBanner] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  const reloadAll = useCallback(async () => {
    const [accRes, chRes, cfgRes] = await Promise.all([
      fetch("/api/accounts", { cache: "no-store" }),
      fetch("/api/youtube/channels", { cache: "no-store" }),
      fetch("/api/config", { cache: "no-store" }),
    ]);
    if (accRes.ok) {
      const data = (await accRes.json()) as { accounts: AccountInfo[] };
      setAccounts(data.accounts);
    }
    if (chRes.ok) {
      const data = (await chRes.json()) as {
        channels: PublicYouTubeChannel[];
      };
      setChannels(data.channels);
    }
    if (cfgRes.ok) {
      const data = (await cfgRes.json()) as { status: ConfigStatus };
      setConfig(data.status);
    }
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([
      fetch("/api/accounts", { cache: "no-store" }).then((r) =>
        r.ok ? r.json() : null,
      ),
      fetch("/api/youtube/channels", { cache: "no-store" }).then((r) =>
        r.ok ? r.json() : null,
      ),
      fetch("/api/config", { cache: "no-store" }).then((r) =>
        r.ok ? r.json() : null,
      ),
      fetch("/api/admin/session", { cache: "no-store" }).then((r) =>
        r.ok ? r.json() : null,
      ),
    ]).then(([accData, chData, cfgData, admData]) => {
      if (!active) return;
      setOrigin(window.location.origin);
      if (accData?.accounts) setAccounts(accData.accounts);
      if (chData?.channels) setChannels(chData.channels);
      if (cfgData?.status) setConfig(cfgData.status);
      if (admData) {
        setAdminAuth({
          authenticated: Boolean(admData.authenticated),
          username: admData.username || null,
        });
      }

      const params = new URLSearchParams(window.location.search);
      const connected = params.get("connected");
      const err = params.get("error");
      if (connected) {
        setBanner({ type: "ok", text: `Connected live ${connected} OAuth account.` });
      } else if (err) {
        setBanner({ type: "err", text: `OAuth Error: ${err}` });
      }
    });
    return () => {
      active = false;
    };
  }, []);

  async function handleConnectChannel(e: React.FormEvent, preset?: string) {
    e.preventDefault();
    const target = (preset ?? channelInput).trim();
    if (!target) return;
    setBusy("yt_channel");
    setBanner(null);
    try {
      const res = await fetch("/api/youtube/channels", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ channel: target }),
      });
      const data = (await res.json()) as {
        channel?: PublicYouTubeChannel;
        syncedCount?: number;
        error?: string;
      };
      if (!res.ok) {
        setBanner({
          type: "err",
          text: data.error || "Could not connect channel.",
        });
        return;
      }
      setChannelInput("");
      setBanner({
        type: "ok",
        text: `Connected ${data.channel?.title} and synced ${data.syncedCount} real videos into Live Watch!`,
      });
      await reloadAll();
    } finally {
      setBusy(null);
    }
  }

  async function handleRemoveChannel(channelId: string) {
    setBusy(channelId);
    try {
      await fetch(
        `/api/youtube/channels?channelId=${encodeURIComponent(channelId)}`,
        { method: "DELETE" },
      );
      await reloadAll();
    } finally {
      setBusy(null);
    }
  }

  async function handleSaveYouTubeKeys(e: React.FormEvent) {
    e.preventDefault();
    setBusy("yt_keys");
    setBanner(null);
    try {
      const payload: Record<string, string> = {};
      if (ytApiKey.trim()) payload.YOUTUBE_API_KEY = ytApiKey.trim();
      if (ytClientId.trim()) payload.YOUTUBE_CLIENT_ID = ytClientId.trim();
      if (ytClientSecret.trim())
        payload.YOUTUBE_CLIENT_SECRET = ytClientSecret.trim();

      const res = await fetch("/api/config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        setYtApiKey("");
        setYtClientId("");
        setYtClientSecret("");
        setBanner({
          type: "ok",
          text: "YouTube API / OAuth keys encrypted & saved.",
        });
        await reloadAll();
      }
    } finally {
      setBusy(null);
    }
  }

  async function handleSaveMetaKeys(e: React.FormEvent) {
    e.preventDefault();
    setBusy("ig_keys");
    setBanner(null);
    try {
      const payload: Record<string, string> = {};
      if (metaAppId.trim()) payload.META_APP_ID = metaAppId.trim();
      if (metaAppSecret.trim()) payload.META_APP_SECRET = metaAppSecret.trim();

      const res = await fetch("/api/config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        setMetaAppId("");
        setMetaAppSecret("");
        setBanner({
          type: "ok",
          text: "Instagram Meta App credentials encrypted & saved.",
        });
        await reloadAll();
      }
    } finally {
      setBusy(null);
    }
  }

  async function handleSync(platform: PlatformId) {
    setBusy(platform);
    setBanner(null);
    try {
      const res = await fetch("/api/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ platform }),
      });
      const data = (await res.json()) as {
        results?: Array<{ ok: boolean; message: string }>;
      };
      const first = data.results?.[0];
      setBanner({
        type: first?.ok ? "ok" : "err",
        text: first?.message || "Sync completed.",
      });
      await reloadAll();
    } finally {
      setBusy(null);
    }
  }

  async function handleDisconnect(platform: PlatformId) {
    setBusy(platform);
    try {
      const res = await fetch("/api/accounts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ platform, action: "disconnect" }),
      });
      if (res.ok) {
        setBanner({
          type: "ok",
          text: `Disconnected ${PLATFORMS[platform].name}.`,
        });
        await reloadAll();
      }
    } finally {
      setBusy(null);
    }
  }

  const ytAcc = accounts.find((a) => a.platform === "youtube");
  const igAcc = accounts.find((a) => a.platform === "instagram");

  return (
    <div className="space-y-8">
      {/* Separate Administrator Access Section */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-xl font-medium tracking-tight text-[#ededf0]">
              Accounts &amp; Administrator
            </h1>
            <p className="mt-1 text-xs text-[#9ca0ad]">
              Sign in as Administrator for private Visitor monitoring, or connect
              your YouTube and Instagram channels below
            </p>
          </div>
          <span className="liquid-glass-pill inline-flex h-8 items-center gap-1.5 rounded-xl px-3 text-xs text-[#ededf0]">
            <ShieldCheck className="h-3.5 w-3.5 text-[#4cc38a]" />
            Encrypted vault
          </span>
        </div>

        <AdminLoginPanel
          authenticated={adminAuth.authenticated}
          adminUsername={adminAuth.username}
          onSuccess={(u) =>
            setAdminAuth({ authenticated: true, username: u })
          }
          onSignedOut={() =>
            setAdminAuth({ authenticated: false, username: null })
          }
        />
      </section>

      <section className="space-y-4 border-t border-white/[0.07] pt-6">
        <h2 className="text-base font-medium text-[#ededf0]">
          Social channel connections
        </h2>

      {banner && (
        <div
          className={`flex items-center justify-between rounded-xl border px-4 py-3 text-xs ${
            banner.type === "ok"
              ? "border-emerald-500/30 bg-emerald-500/15 text-emerald-200"
              : "border-rose-500/30 bg-rose-500/15 text-rose-200"
          }`}
        >
          <div className="flex items-center gap-2">
            <span>{banner.text}</span>
            {banner.type === "ok" && (
              <Link
                href="/"
                className="underline font-semibold text-white hover:text-emerald-100"
              >
                Watch Now →
              </Link>
            )}
          </div>
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="text-zinc-300 hover:text-white"
          >
            Dismiss
          </button>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        {/* YOUTUBE LIVE CARD */}
        <div className="flex flex-col justify-between rounded-2xl border border-white/10 bg-zinc-900/60 p-6 space-y-5">
          <div className="space-y-5">
            <div className="flex items-start justify-between">
              <div className="flex items-center gap-3">
                <div
                  className={`flex h-12 w-12 items-center justify-center rounded-xl border ${PLATFORMS.youtube.badgeBgClass} ${PLATFORMS.youtube.badgeTextClass}`}
                >
                  <PlatformIcon platform="youtube" className="h-6 w-6" />
                </div>
                <div>
                  <h2 className="text-base font-semibold text-white">
                    YouTube Live
                  </h2>
                  <p className="text-xs text-zinc-400">
                    {ytAcc?.status === "connected"
                      ? ytAcc.handle
                      : `${channels.length} public channel(s)`}
                  </p>
                </div>
              </div>
              <span
                className={`rounded-full border px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${
                  ytAcc?.status === "connected"
                    ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                    : "border-white/10 bg-zinc-800 text-zinc-400"
                }`}
              >
                {ytAcc?.status === "connected" ? "Connected" : "Ready"}
              </span>
            </div>

            {/* Instant Zero-Key Public YouTube Channel Sync */}
            <div className="rounded-xl border border-indigo-500/25 bg-indigo-500/5 p-4 space-y-3">
              <div>
                <div className="text-xs font-semibold text-white">
                  Instant YouTube Channel Sync (No API Key Needed)
                </div>
                <p className="mt-0.5 text-[11px] text-zinc-400">
                  Add any YouTube <code className="text-zinc-200">@handle</code>{" "}
                  or channel URL to pull its latest real videos into Live Watch.
                </p>
              </div>
              <form
                onSubmit={(e) => handleConnectChannel(e)}
                className="flex gap-2"
              >
                <input
                  type="text"
                  value={channelInput}
                  onChange={(e) => setChannelInput(e.target.value)}
                  placeholder="e.g. @NASA or https://youtube.com/@mkbhd"
                  className="min-w-0 flex-1 rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-xs text-white placeholder:text-zinc-500 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={busy === "yt_channel" || !channelInput.trim()}
                  className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-indigo-600 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-40"
                >
                  <Plus className="h-3.5 w-3.5" />
                  {busy === "yt_channel" ? "Syncing..." : "Connect"}
                </button>
              </form>
              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <span className="text-zinc-500">Quick add:</span>
                {["@NASA", "@Fireship", "@mkbhd"].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    disabled={busy === "yt_channel"}
                    onClick={(e) => handleConnectChannel(e, preset)}
                    className="rounded-full border border-white/10 bg-zinc-950 px-2.5 py-0.5 text-zinc-300 hover:border-indigo-400/50 hover:text-white"
                  >
                    {preset}
                  </button>
                ))}
              </div>

              {channels.length > 0 && (
                <div className="space-y-1.5 pt-2 border-t border-white/10">
                  {channels.map((ch) => (
                    <div
                      key={ch.channelId}
                      className="flex items-center justify-between rounded-lg bg-zinc-950/80 px-3 py-2 text-xs"
                    >
                      <div>
                        <span className="font-medium text-white">
                          {ch.title}
                        </span>
                        <span className="ml-2 text-[11px] text-zinc-500">
                          {ch.handle} · Synced{" "}
                          {formatRelativeTime(ch.lastSyncedAt)}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRemoveChannel(ch.channelId)}
                        className="text-zinc-500 hover:text-rose-400"
                        title="Remove channel"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Optional YouTube API Key & OAuth Form */}
            <form
              onSubmit={handleSaveYouTubeKeys}
              className="rounded-xl border border-white/10 bg-zinc-950 p-4 space-y-3"
            >
              <div className="flex items-center justify-between text-xs">
                <span className="inline-flex items-center gap-1.5 font-medium text-zinc-200">
                  <KeyRound className="h-3.5 w-3.5 text-amber-400" />
                  Optional: YouTube Data API Key & OAuth
                </span>
                <span
                  className={
                    config?.YOUTUBE_API_KEY || ytAcc?.liveConfigured
                      ? "text-emerald-400"
                      : "text-zinc-400"
                  }
                >
                  {config?.YOUTUBE_API_KEY ? "API Key Active" : "Not Set"}
                </span>
              </div>
              <input
                type="password"
                value={ytApiKey}
                onChange={(e) => setYtApiKey(e.target.value)}
                placeholder={
                  config?.YOUTUBE_API_KEY
                    ? "YOUTUBE_API_KEY is saved (paste to replace)"
                    : "YOUTUBE_API_KEY (enables live YouTube global search)"
                }
                className="w-full rounded-lg border border-white/10 bg-zinc-900 px-3 py-2 text-xs text-white placeholder:text-zinc-500 focus:outline-none"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={ytClientId}
                  onChange={(e) => setYtClientId(e.target.value)}
                  placeholder={
                    config?.YOUTUBE_CLIENT_ID
                      ? "Client ID saved"
                      : "OAuth Client ID"
                  }
                  className="rounded-lg border border-white/10 bg-zinc-900 px-3 py-2 text-xs text-white placeholder:text-zinc-500 focus:outline-none"
                />
                <input
                  type="password"
                  value={ytClientSecret}
                  onChange={(e) => setYtClientSecret(e.target.value)}
                  placeholder={
                    config?.YOUTUBE_CLIENT_SECRET
                      ? "Client Secret saved"
                      : "OAuth Client Secret"
                  }
                  className="rounded-lg border border-white/10 bg-zinc-900 px-3 py-2 text-xs text-white placeholder:text-zinc-500 focus:outline-none"
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-400">
                <span>
                  Redirect:{" "}
                  <code className="text-zinc-200">
                    {`${origin}/api/oauth/youtube/callback`}
                  </code>
                </span>
                <button
                  type="submit"
                  disabled={
                    busy === "yt_keys" ||
                    (!ytApiKey.trim() &&
                      !ytClientId.trim() &&
                      !ytClientSecret.trim())
                  }
                  className="inline-flex items-center gap-1 rounded-lg bg-zinc-800 px-3 py-1.5 text-xs font-medium text-white hover:bg-zinc-700 disabled:opacity-40"
                >
                  <Save className="h-3.5 w-3.5" />
                  Save Keys
                </button>
              </div>
            </form>
          </div>

          <div className="flex flex-wrap items-center gap-2 border-t border-white/10 pt-4">
            {ytAcc?.liveConfigured ? (
              <a
                href="/api/oauth/youtube/authorize"
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-500"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                Connect Google OAuth
              </a>
            ) : (
              <a
                href={PLATFORMS.youtube.docsUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-zinc-950 px-3 py-2 text-xs font-medium text-zinc-200 hover:bg-zinc-800"
              >
                YouTube API Docs
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            )}
            {ytAcc?.status === "connected" && (
              <>
                <button
                  type="button"
                  disabled={busy === "youtube"}
                  onClick={() => handleSync("youtube")}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-xs font-medium text-zinc-200 hover:bg-zinc-800"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${busy === "youtube" ? "animate-spin" : ""}`}
                  />
                  Sync Now
                </button>
                <button
                  type="button"
                  disabled={busy === "youtube"}
                  onClick={() => handleDisconnect("youtube")}
                  className="ml-auto inline-flex items-center gap-1 rounded-xl border border-rose-500/20 bg-rose-500/10 px-2.5 py-2 text-xs font-medium text-rose-300 hover:bg-rose-500/20"
                >
                  <Unplug className="h-3.5 w-3.5" />
                  Disconnect
                </button>
              </>
            )}
          </div>
        </div>

        {/* INSTAGRAM LIVE CARD */}
        <div className="flex flex-col justify-between rounded-2xl border border-white/10 bg-zinc-900/60 p-6 space-y-5">
          <div className="space-y-5">
            <div className="flex items-start justify-between">
              <div className="flex items-center gap-3">
                <div
                  className={`flex h-12 w-12 items-center justify-center rounded-xl border ${PLATFORMS.instagram.badgeBgClass} ${PLATFORMS.instagram.badgeTextClass}`}
                >
                  <PlatformIcon platform="instagram" className="h-6 w-6" />
                </div>
                <div>
                  <h2 className="text-base font-semibold text-white">
                    Instagram Live
                  </h2>
                  <p className="text-xs text-zinc-400">
                    {igAcc?.status === "connected"
                      ? igAcc.handle
                      : "Paste public Reels on Live Watch or connect OAuth"}
                  </p>
                </div>
              </div>
              <span
                className={`rounded-full border px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${
                  igAcc?.status === "connected"
                    ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                    : "border-white/10 bg-zinc-800 text-zinc-400"
                }`}
              >
                {igAcc?.status === "connected" ? "Connected" : "Embed Ready"}
              </span>
            </div>

            <div className="rounded-xl border border-pink-500/20 bg-pink-500/5 p-4 text-xs space-y-2">
              <div className="font-semibold text-white">
                Public Instagram Reels & Posts Work Immediately
              </div>
              <p className="text-[11px] leading-relaxed text-zinc-300">
                Paste any public{" "}
                <code className="text-pink-200">instagram.com/reel/...</code> or{" "}
                <code className="text-pink-200">instagram.com/p/...</code> link
                on{" "}
                <Link href="/" className="underline text-white">
                  Live Watch
                </Link>{" "}
                to stream it cleanly. To sync &amp; download MP4s of your own
                Instagram Business/Creator Reels, save your Meta App keys below
                and connect OAuth.
              </p>
            </div>

            {igAcc?.status === "connected" && (
              <div className="grid grid-cols-2 gap-3 rounded-xl border border-white/10 bg-zinc-950 p-3 text-xs">
                <div>
                  <div className="text-[11px] text-zinc-500">Followers</div>
                  <div className="mt-0.5 font-mono font-semibold text-white">
                    {formatCompactNumber(igAcc.followerCount)}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-zinc-500">Last Synced</div>
                  <div className="mt-0.5 text-zinc-200">
                    {formatRelativeTime(igAcc.lastSyncedAt)}
                  </div>
                </div>
              </div>
            )}

            {/* Meta App Credentials Form */}
            <form
              onSubmit={handleSaveMetaKeys}
              className="rounded-xl border border-white/10 bg-zinc-950 p-4 space-y-3"
            >
              <div className="flex items-center justify-between text-xs">
                <span className="inline-flex items-center gap-1.5 font-medium text-zinc-200">
                  <KeyRound className="h-3.5 w-3.5 text-amber-400" />
                  Meta App Credentials (Instagram Graph API)
                </span>
                <span
                  className={
                    igAcc?.liveConfigured ? "text-emerald-400" : "text-zinc-400"
                  }
                >
                  {igAcc?.liveConfigured ? "Keys Saved" : "Not Set"}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={metaAppId}
                  onChange={(e) => setMetaAppId(e.target.value)}
                  placeholder={
                    config?.META_APP_ID ? "META_APP_ID saved" : "META_APP_ID"
                  }
                  className="rounded-lg border border-white/10 bg-zinc-900 px-3 py-2 text-xs text-white placeholder:text-zinc-500 focus:outline-none"
                />
                <input
                  type="password"
                  value={metaAppSecret}
                  onChange={(e) => setMetaAppSecret(e.target.value)}
                  placeholder={
                    config?.META_APP_SECRET
                      ? "META_APP_SECRET saved"
                      : "META_APP_SECRET"
                  }
                  className="rounded-lg border border-white/10 bg-zinc-900 px-3 py-2 text-xs text-white placeholder:text-zinc-500 focus:outline-none"
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-400">
                <span>
                  Redirect:{" "}
                  <code className="text-zinc-200">
                    {`${origin}/api/oauth/instagram/callback`}
                  </code>
                </span>
                <button
                  type="submit"
                  disabled={
                    busy === "ig_keys" ||
                    (!metaAppId.trim() && !metaAppSecret.trim())
                  }
                  className="inline-flex items-center gap-1 rounded-lg bg-zinc-800 px-3 py-1.5 text-xs font-medium text-white hover:bg-zinc-700 disabled:opacity-40"
                >
                  <Save className="h-3.5 w-3.5" />
                  Save Keys
                </button>
              </div>
            </form>
          </div>

          <div className="flex flex-wrap items-center gap-2 border-t border-white/10 pt-4">
            {igAcc?.liveConfigured ? (
              <a
                href="/api/oauth/instagram/authorize"
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-500"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                {igAcc.status === "connected"
                  ? "Reconnect Instagram OAuth"
                  : "Connect Instagram OAuth"}
              </a>
            ) : (
              <a
                href={PLATFORMS.instagram.docsUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-zinc-950 px-3 py-2 text-xs font-medium text-zinc-200 hover:bg-zinc-800"
              >
                Meta Instagram Docs
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            )}
            {igAcc?.status === "connected" && (
              <>
                <button
                  type="button"
                  disabled={busy === "instagram"}
                  onClick={() => handleSync("instagram")}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-xs font-medium text-zinc-200 hover:bg-zinc-800"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${busy === "instagram" ? "animate-spin" : ""}`}
                  />
                  Sync Reels
                </button>
                <button
                  type="button"
                  disabled={busy === "instagram"}
                  onClick={() => handleDisconnect("instagram")}
                  className="ml-auto inline-flex items-center gap-1 rounded-xl border border-rose-500/20 bg-rose-500/10 px-2.5 py-2 text-xs font-medium text-rose-300 hover:bg-rose-500/20"
                >
                  <Unplug className="h-3.5 w-3.5" />
                  Disconnect
                </button>
              </>
            )}
          </div>
        </div>
      </div>
      </section>
    </div>
  );
}
