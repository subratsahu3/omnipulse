"use client";

import {
  CheckCircle2,
  ExternalLink,
  Globe,
  KeyRound,
  RefreshCw,
  Server,
  ShieldCheck,
  X,
  Zap,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useState } from "react";

export function GlobalSearchConnectModal({
  open,
  globalConnected,
  openSourceEnabled = true,
  hasOfficialApi = false,
  hasCustomInstance = false,
  providerLabel = "Open-Source",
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
          text: `Connected ${data.providerLabel || "Engine"} (${data.instanceUsed || "auto"}) in ${data.latencyMs ?? 0}ms · ${data.count ?? 0} results`,
        });
        onConnected();
      } else {
        setProbeResult({
          ok: false,
          text: data.error || "Live probe failed; local fallback stays active",
        });
      }
    } catch {
      setProbeResult({
        ok: false,
        text: "Network unreachable while probing engines",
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
        setError(data.error || "Failed to update search settings");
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
    if (ok) setInstanceUrl("");
  }

  async function handleClearInstance() {
    await postConfig({ INVIDIOUS_INSTANCE_URL: "" });
  }

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-md"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, y: 12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.98 }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            className="liquid-glass-elevated max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="liquid-glass-pill flex h-10 w-10 items-center justify-center rounded-xl text-[#ededf0]">
                  <Globe className="h-5 w-5 text-[#9ca0ad]" />
                </div>
                <div>
                  <h2 className="text-base font-medium text-[#ededf0]">
                    Global search engine
                  </h2>
                  <p className="text-xs text-[#9ca0ad]">
                    Federated open-source search or optional YouTube API v3 key
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg p-1.5 text-[#9ca0ad] hover:bg-white/10 hover:text-white transition-colors"
                aria-label="Close modal"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/[0.08] bg-black/45 px-3.5 py-2.5 text-xs">
              <span className="inline-flex items-center gap-2 font-medium text-[#ededf0]">
                <span
                  className={`h-2 w-2 rounded-full ${
                    globalConnected ? "bg-[#4cc38a]" : "bg-[#e5484d]"
                  }`}
                />
                {globalConnected
                  ? `Active: ${providerLabel}`
                  : "Local subscribed channels only"}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={probing || saving}
                  onClick={handleQuickAutoConnect}
                  className="inline-flex h-7 items-center gap-1 rounded-lg bg-[#f4f4f6] px-2.5 text-xs font-medium text-[#0b0c10] hover:bg-white disabled:opacity-50"
                >
                  {probing ? (
                    <RefreshCw className="h-3 w-3 animate-spin" />
                  ) : (
                    <Zap className="h-3 w-3" />
                  )}
                  {probing ? "Testing" : "Test fastest"}
                </button>
                {hasOfficialApi && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={handleClearKey}
                    className="text-xs text-[#e5484d] hover:underline"
                  >
                    Remove key
                  </button>
                )}
              </div>
            </div>

            {probeResult && (
              <div className="flex items-center gap-2 rounded-xl border border-white/[0.08] bg-black/50 px-3.5 py-2 text-xs text-[#ededf0]">
                <CheckCircle2
                  className={`h-3.5 w-3.5 shrink-0 ${
                    probeResult.ok ? "text-[#4cc38a]" : "text-[#e5484d]"
                  }`}
                />
                <span>{probeResult.text}</span>
              </div>
            )}

            <div className="rounded-xl border border-white/[0.08] bg-black/35 px-3.5 py-2.5 text-xs text-[#9ca0ad]">
              <span className="font-medium text-[#ededf0]">Failover chain: </span>
              {hasOfficialApi ? "YouTube API v3 -> " : ""}
              Invidious Parallel Pool -&gt; Direct YouTube Parser -&gt; Local Channels
            </div>

            <div className="space-y-3 rounded-xl border border-white/[0.08] bg-black/40 p-3.5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="text-xs font-medium text-[#ededf0]">
                    Open-source keyless search
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-[#9ca0ad]">
                    Uses healthy public Invidious API nodes automatically with no
                    Google billing or signup
                  </p>
                </div>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => handleToggleOpenSource(!openSourceEnabled)}
                  className={`shrink-0 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                    openSourceEnabled
                      ? "bg-[#f4f4f6] text-[#0b0c10]"
                      : "liquid-glass-pill text-[#ededf0]"
                  }`}
                >
                  {openSourceEnabled ? "Enabled" : "Enable"}
                </button>
              </div>

              <form onSubmit={handleSaveInstance} className="space-y-2 pt-1">
                <div className="flex items-center justify-between text-xs text-[#9ca0ad]">
                  <span className="inline-flex items-center gap-1.5">
                    <Server className="h-3.5 w-3.5" />
                    Custom Invidious instance
                  </span>
                  {hasCustomInstance && (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={handleClearInstance}
                      className="text-xs text-[#e5484d] hover:underline"
                    >
                      Reset auto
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
                        ? "Custom node saved (enter new URL to replace)"
                        : "https://inv.nadeko.net"
                    }
                    className="min-w-0 flex-1 rounded-lg border border-white/10 bg-[#0b0c10] px-3 py-2 text-xs text-[#ededf0] placeholder:text-[#767b89] focus:border-white/25 focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={saving || !instanceUrl.trim()}
                    className="liquid-glass-pill shrink-0 rounded-lg px-3 py-2 text-xs font-medium text-[#ededf0] disabled:opacity-40"
                  >
                    Save node
                  </button>
                </div>
              </form>
            </div>

            <form
              onSubmit={handleSaveKey}
              className="space-y-2.5 border-t border-white/[0.08] pt-3"
            >
              <div className="flex items-center justify-between text-xs">
                <label className="inline-flex items-center gap-1.5 font-medium text-[#ededf0]">
                  <KeyRound className="h-3.5 w-3.5 text-[#9ca0ad]" />
                  Optional YouTube Data API v3 key
                </label>
                <a
                  href="https://console.cloud.google.com/apis/library/youtube.googleapis.com"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-xs text-[#9ca0ad] hover:text-white"
                >
                  Google Cloud <ExternalLink className="h-3 w-3" />
                </a>
              </div>
              <input
                type="password"
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                placeholder="AIzaSy..."
                required
                className="w-full rounded-xl border border-white/10 bg-[#0b0c10] px-3.5 py-2 text-xs text-[#ededf0] placeholder:text-[#767b89] focus:border-white/25 focus:outline-none"
              />
              {error && <p className="text-xs text-[#e5484d]">{error}</p>}
              <button
                type="submit"
                disabled={saving || !apiKey.trim()}
                className="h-9 w-full rounded-xl bg-[#f4f4f6] text-xs font-medium text-[#0b0c10] hover:bg-white disabled:opacity-40"
              >
                {saving ? "Saving" : "Save YouTube API key"}
              </button>
            </form>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.08] pt-3 text-xs text-[#9ca0ad]">
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck className="h-3.5 w-3.5 text-[#4cc38a]" />
                Encrypted locally with AES-256-GCM
              </span>
              {oauthReady ? (
                <a
                  href="/api/oauth/youtube/authorize"
                  className="font-medium text-[#ededf0] hover:underline"
                >
                  Connect Google OAuth
                </a>
              ) : (
                <Link
                  href="/connect"
                  onClick={onClose}
                  className="font-medium text-[#ededf0] hover:underline"
                >
                  OAuth settings
                </Link>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
