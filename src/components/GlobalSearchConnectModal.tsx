"use client";

import {
  CheckCircle2,
  ExternalLink,
  Globe,
  KeyRound,
  RefreshCw,
  Server,
  ShieldCheck,
  Sparkles,
  X,
  Zap,
} from "lucide-react";
import Link from "next/link";
import { useState } from "react";

export function GlobalSearchConnectModal({
  open,
  globalConnected,
  openSourceEnabled = true,
  hasOfficialApi = false,
  hasCustomInstance = false,
  providerLabel = "Open-Source (Free)",
  oauthReady,
  onClose,
  onConnected,
}: {
  open: boolean;
  globalConnected: boolean;
  openSourceEnabled?: boolean;
  hasOfficialApi?: boolean;
  hasCustomInstance?: boolean;
  providerLabel?: string;
  oauthReady: boolean;
  onClose: () => void;
  onConnected: () => void;
}) {
  const [apiKey, setApiKey] = useState("");
  const [instanceUrl, setInstanceUrl] = useState("");
  const [saving, setSaving] = useState(false);
  const [probing, setProbing] = useState(false);
  const [probeResult, setProbeResult] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  async function handleQuickAutoConnect() {
    setProbing(true);
    setProbeResult(null);
    setError(null);
    try {
      if (!openSourceEnabled) {
        await fetch("/api/config", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ OPEN_SOURCE_SEARCH_ENABLED: "true" }),
        });
      }
      const res = await fetch("/api/youtube/search?probe=1", {
        cache: "no-store",
      });
      const data = (await res.json()) as {
        ok?: boolean;
        providerLabel?: string;
        instanceUsed?: string;
        latencyMs?: number;
        count?: number;
        error?: string;
      };
      if (data.ok) {
        setProbeResult({
          ok: true,
          text: `Connected ${data.providerLabel || "Engine"} (${data.instanceUsed || "auto"}) in ${data.latencyMs ?? 0}ms · ${data.count ?? 0} live results`,
        });
        onConnected();
      } else {
        setProbeResult({
          ok: false,
          text: data.error || "Live probe failed; local fallback remains active.",
        });
      }
    } catch {
      setProbeResult({
        ok: false,
        text: "Network unreachable while probing engines.",
      });
    } finally {
      setProbing(false);
    }
  }

  async function postConfig(payload: Record<string, string>) {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const data = (await res.json()) as { error?: string };
        setError(data.error || "Failed to update search settings.");
        return false;
      }
      onConnected();
      return true;
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveKey(e: React.FormEvent) {
    e.preventDefault();
    if (!apiKey.trim()) return;
    const ok = await postConfig({ YOUTUBE_API_KEY: apiKey.trim() });
    if (ok) {
      setApiKey("");
      onClose();
    }
  }

  async function handleClearKey() {
    const ok = await postConfig({ YOUTUBE_API_KEY: "" });
    if (ok) onClose();
  }

  async function handleToggleOpenSource(enable: boolean) {
    await postConfig({
      OPEN_SOURCE_SEARCH_ENABLED: enable ? "true" : "false",
    });
  }

  async function handleSaveInstance(e: React.FormEvent) {
    e.preventDefault();
    const ok = await postConfig({
      INVIDIOUS_INSTANCE_URL: instanceUrl.trim(),
      OPEN_SOURCE_SEARCH_ENABLED: "true",
    });
    if (ok) {
      setInstanceUrl("");
    }
  }

  async function handleClearInstance() {
    await postConfig({ INVIDIOUS_INSTANCE_URL: "" });
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-white/15 bg-zinc-900 p-6 shadow-2xl space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400">
              <Globe className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-white">
                Global YouTube Search Engine
              </h2>
              <p className="text-xs text-zinc-400">
                Free built-in open-source search or optional YouTube Data API v3.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-zinc-400 hover:bg-white/10"
            aria-label="Close modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div
          className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs ${
            globalConnected
              ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-200"
              : "border-amber-500/30 bg-amber-500/10 text-amber-200"
          }`}
        >
          <span className="inline-flex items-center gap-2 font-medium">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            {globalConnected
              ? `Active: ${providerLabel}`
              : "Currently searching subscribed local channels only"}
          </span>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              disabled={probing || saving}
              onClick={handleQuickAutoConnect}
              className="inline-flex items-center gap-1 rounded-lg border border-emerald-400/40 bg-emerald-500/20 px-2.5 py-1 text-[11px] font-semibold text-emerald-100 hover:bg-emerald-500/30 disabled:opacity-50"
            >
              {probing ? (
                <RefreshCw className="h-3 w-3 animate-spin" />
              ) : (
                <Zap className="h-3 w-3" />
              )}
              {probing ? "Testing..." : "Auto-Switch Fastest"}
            </button>
            {hasOfficialApi && (
              <button
                type="button"
                disabled={saving}
                onClick={handleClearKey}
                className="text-[11px] text-rose-300 hover:underline"
              >
                Remove Key
              </button>
            )}
          </div>
        </div>

        {probeResult && (
          <div
            className={`rounded-xl border px-3.5 py-2 text-[11px] ${
              probeResult.ok
                ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-200"
                : "border-rose-500/30 bg-rose-500/10 text-rose-200"
            }`}
          >
            {probeResult.text}
          </div>
        )}

        <div className="rounded-xl border border-white/10 bg-zinc-950/70 px-3.5 py-2.5 text-[11px] text-zinc-400">
          <span className="font-semibold text-zinc-200">Automatic Failover Order: </span>
          {hasOfficialApi ? "1. YouTube API v3 → " : ""}
          Invidious Parallel Pool → Direct YouTube Parser → Local Channels. If any
          node fails or hits quota, the next engine takes over automatically.
        </div>

        {/* Built-in Open-Source Keyless Search */}
        <div className="space-y-3 rounded-xl border border-emerald-500/25 bg-emerald-950/20 p-3.5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-300">
                <Sparkles className="h-3.5 w-3.5" />
                Open-Source Free Global Search (Zero API Key)
              </div>
              <p className="mt-1 text-[11px] leading-relaxed text-zinc-300">
                Uses federated public <strong>Invidious</strong> open-source API
                nodes automatically — no Google Cloud signup, billing, or API
                key required.
              </p>
            </div>
            <button
              type="button"
              disabled={saving}
              onClick={() => handleToggleOpenSource(!openSourceEnabled)}
              className={`shrink-0 rounded-lg px-3 py-1.5 text-[11px] font-semibold transition ${
                openSourceEnabled
                  ? "border border-emerald-400/40 bg-emerald-500/20 text-emerald-200 hover:bg-emerald-500/30"
                  : "border border-white/15 bg-zinc-800 text-zinc-200 hover:bg-zinc-700"
              }`}
            >
              {openSourceEnabled ? "Enabled" : "Enable Free"}
            </button>
          </div>

          <form onSubmit={handleSaveInstance} className="space-y-2 pt-1">
            <div className="flex items-center justify-between text-[11px] text-zinc-400">
              <span className="inline-flex items-center gap-1">
                <Server className="h-3 w-3 text-emerald-400" />
                Optional Custom Invidious Instance URL
              </span>
              {hasCustomInstance && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleClearInstance}
                  className="text-rose-300 hover:underline"
                >
                  Use Auto-Discovery
                </button>
              )}
            </div>
            <div className="flex gap-2">
              <input
                type="url"
                value={instanceUrl}
                onChange={(e) => setInstanceUrl(e.target.value)}
                placeholder={
                  hasCustomInstance
                    ? "Custom instance saved (enter new URL to replace)"
                    : "Auto-discovering healthy nodes (e.g. https://invidious.fdn.fr)"
                }
                className="min-w-0 flex-1 rounded-lg border border-white/15 bg-zinc-950 px-3 py-2 text-xs text-white placeholder:text-zinc-500 focus:border-emerald-500 focus:outline-none"
              />
              <button
                type="submit"
                disabled={saving || !instanceUrl.trim()}
                className="shrink-0 rounded-lg border border-white/15 bg-zinc-800 px-3 py-2 text-[11px] font-semibold text-zinc-200 hover:bg-zinc-700 disabled:opacity-40"
              >
                Save Node
              </button>
            </div>
          </form>
        </div>

        {/* Optional Official Google API Key */}
        <form onSubmit={handleSaveKey} className="space-y-2.5 border-t border-white/10 pt-3">
          <div className="flex items-center justify-between text-xs">
            <label className="inline-flex items-center gap-1.5 font-medium text-zinc-200">
              <KeyRound className="h-3.5 w-3.5 text-amber-400" />
              Optional: Own Free YouTube Data API v3 Key
            </label>
            <a
              href="https://console.cloud.google.com/apis/library/youtube.googleapis.com"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-[11px] text-indigo-400 hover:text-indigo-300"
            >
              Get Free Google Key <ExternalLink className="h-3 w-3" />
            </a>
          </div>
          <p className="text-[11px] text-zinc-400">
            Google does not provide a shared open-source key, so each user can
            either rely on Open-Source Free Search above or paste their own free
            Google Cloud key (10,000 units/day).
          </p>
          <input
            type="password"
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
            placeholder="AIzaSy..."
            required
            className="w-full rounded-xl border border-white/15 bg-zinc-950 px-3.5 py-2.5 text-xs text-white placeholder:text-zinc-500 focus:border-indigo-500 focus:outline-none"
          />
          {error && <p className="text-xs text-rose-400">{error}</p>}
          <button
            type="submit"
            disabled={saving || !apiKey.trim()}
            className="w-full rounded-xl bg-red-600 py-2.5 text-xs font-semibold text-white hover:bg-red-500 disabled:opacity-40"
          >
            {saving ? "Saving..." : "Use Official YouTube API v3 Key"}
          </button>
        </form>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-3 text-[11px] text-zinc-400">
          <span className="inline-flex items-center gap-1">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
            Encrypted with AES-256-GCM locally
          </span>
          {oauthReady ? (
            <a
              href="/api/oauth/youtube/authorize"
              className="font-semibold text-emerald-400 hover:text-emerald-300"
            >
              Or Connect Google OAuth →
            </a>
          ) : (
            <Link
              href="/connect"
              onClick={onClose}
              className="font-semibold text-indigo-400 hover:text-indigo-300"
            >
              Configure Google OAuth on /connect →
            </Link>
          )}
        </div>
      </div>
    </div>
  );
}
