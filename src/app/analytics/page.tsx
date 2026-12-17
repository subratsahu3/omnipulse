"use client";

import {
  Activity,
  BellRing,
  CheckCircle2,
  Eye,
  Fingerprint,
  Globe,
  LogOut,
  MonitorSmartphone,
  Play,
  RefreshCw,
  Send,
  ShieldAlert,
  Trash2,
  Users,
} from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  AdminLoginPanel,
  notifyAdminSessionChanged,
} from "@/components/AdminLoginPanel";
import { formatRelativeTime } from "@/lib/format";
import type { AnalyticsSummary } from "@/lib/services/analytics-service";

export default function VisitorAnalyticsPage() {
  const [authChecked, setAuthChecked] = useState(false);
  const [authenticated, setAuthenticated] = useState(false);
  const [adminUsername, setAdminUsername] = useState<string | null>(null);

  const [summary, setSummary] = useState<AnalyticsSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [webhookUrl, setWebhookUrl] = useState("");
  const [savingWebhook, setSavingWebhook] = useState(false);
  const [testingWebhook, setTestingWebhook] = useState(false);

  const [tgBotToken, setTgBotToken] = useState("");
  const [tgChatId, setTgChatId] = useState("");
  const [savingTg, setSavingTg] = useState(false);
  const [detectingTg, setDetectingTg] = useState(false);
  const [sendingTg, setSendingTg] = useState<"test" | "digest" | null>(null);
  const [notice, setNotice] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  const loadAnalytics = useCallback(async () => {
    try {
      const res = await fetch("/api/analytics", { cache: "no-store" });
      if (res.status === 401) {
        setAuthenticated(false);
        setAdminUsername(null);
        setSummary(null);
        return;
      }
      if (res.ok) {
        const data = (await res.json()) as AnalyticsSummary;
        setSummary(data);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const syncSession = () => {
      fetch("/api/admin/session", { cache: "no-store" })
        .then((res) => (res.ok ? res.json() : null))
        .then(
          (data: { authenticated?: boolean; username?: string | null } | null) => {
            if (!active) return;
            const isOk = Boolean(data?.authenticated);
            setAuthenticated(isOk);
            setAdminUsername(isOk ? data?.username || "Admin" : null);
            setAuthChecked(true);
            if (isOk) {
              void loadAnalytics();
            } else {
              setSummary(null);
              setLoading(false);
            }
          },
        )
        .catch(() => {
          if (!active) return;
          setAuthChecked(true);
          setAuthenticated(false);
          setLoading(false);
        });
    };

    syncSession();
    window.addEventListener("omnipulse:admin-changed", syncSession);
    return () => {
      active = false;
      window.removeEventListener("omnipulse:admin-changed", syncSession);
    };
  }, [loadAnalytics]);

  useEffect(() => {
    if (!authenticated) return;
    const timer = window.setInterval(() => void loadAnalytics(), 15_000);
    return () => window.clearInterval(timer);
  }, [authenticated, loadAnalytics]);

  async function handleSaveWebhook(e: React.FormEvent) {
    e.preventDefault();
    setSavingWebhook(true);
    setNotice(null);
    try {
      const res = await fetch("/api/config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ANALYTICS_WEBHOOK_URL: webhookUrl.trim() }),
      });
      if (!res.ok) {
        const d = (await res.json()) as { error?: string };
        setNotice({
          type: "err",
          text: d.error || "Failed to save webhook URL",
        });
        return;
      }
      setWebhookUrl("");
      setNotice({
        type: "ok",
        text: webhookUrl.trim()
          ? "Saved notification webhook — click Test alert to verify"
          : "Cleared analytics notification webhook",
      });
      await loadAnalytics();
    } finally {
      setSavingWebhook(false);
    }
  }

  async function handleTestWebhook() {
    setTestingWebhook(true);
    setNotice(null);
    try {
      const res = await fetch("/api/analytics?test=1", { method: "POST" });
      const data = (await res.json()) as { ok?: boolean; message?: string };
      setNotice({
        type: data.ok ? "ok" : "err",
        text: data.message || "Test webhook completed",
      });
    } finally {
      setTestingWebhook(false);
    }
  }

  async function handleClearLogs() {
    const res = await fetch("/api/analytics", { method: "DELETE" });
    if (res.ok) {
      setNotice({ type: "ok", text: "Cleared visitor telemetry logs" });
      await loadAnalytics();
    }
  }

  async function handleAdminSignOut() {
    await fetch("/api/admin/session", { method: "DELETE" });
    notifyAdminSessionChanged();
    setAuthenticated(false);
    setAdminUsername(null);
    setSummary(null);
  }

  async function handleSaveTelegram(e: React.FormEvent) {
    e.preventDefault();
    setSavingTg(true);
    setNotice(null);
    try {
      const payload: Record<string, string> = {};
      if (tgBotToken.trim()) payload.TELEGRAM_BOT_TOKEN = tgBotToken.trim();
      if (tgChatId.trim()) payload.TELEGRAM_CHAT_ID = tgChatId.trim();
      if (Object.keys(payload).length === 0) {
        setNotice({
          type: "err",
          text: "Enter your Telegram Bot Token or numeric Chat ID",
        });
        return;
      }
      const res = await fetch("/api/config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const d = (await res.json()) as { error?: string };
        setNotice({ type: "err", text: d.error || "Failed saving Telegram bot" });
        return;
      }
      setTgBotToken("");
      setTgChatId("");
      setNotice({
        type: "ok",
        text: "Encrypted Telegram Bot settings saved privately",
      });
      await loadAnalytics();
    } finally {
      setSavingTg(false);
    }
  }

  async function handleClearTelegram() {
    setSavingTg(true);
    setNotice(null);
    try {
      const res = await fetch("/api/config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          TELEGRAM_BOT_TOKEN: "",
          TELEGRAM_CHAT_ID: "",
        }),
      });
      if (res.ok) {
        setTgBotToken("");
        setTgChatId("");
        setNotice({ type: "ok", text: "Removed saved Telegram credentials" });
        await loadAnalytics();
      }
    } finally {
      setSavingTg(false);
    }
  }

  async function handleDetectTelegramChat() {
    setDetectingTg(true);
    setNotice(null);
    try {
      const res = await fetch("/api/analytics/telegram", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "detect_chat",
          botToken: tgBotToken.trim() || undefined,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        chatId?: string;
        message?: string;
      };
      if (data.ok && data.chatId) {
        setTgChatId(data.chatId);
      }
      setNotice({
        type: data.ok ? "ok" : "err",
        text: data.message || "Chat lookup completed",
      });
    } finally {
      setDetectingTg(false);
    }
  }

  async function handleTelegramDispatch(action: "test" | "digest") {
    setSendingTg(action);
    setNotice(null);
    try {
      const res = await fetch("/api/analytics/telegram", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const data = (await res.json()) as { ok?: boolean; message?: string };
      setNotice({
        type: data.ok ? "ok" : "err",
        text: data.message || "Telegram dispatch finished",
      });
    } finally {
      setSendingTg(null);
    }
  }

  if (!authChecked) {
    return (
      <div className="liquid-glass flex h-64 items-center justify-center rounded-2xl text-xs text-[#9ca0ad]">
        Verifying administrator access
      </div>
    );
  }

  if (!authenticated) {
    return (
      <div className="mx-auto max-w-2xl space-y-5 py-6">
        <div className="liquid-glass rounded-2xl p-6 space-y-2">
          <div className="flex items-center gap-2 text-sm font-medium text-[#ededf0]">
            <ShieldAlert className="h-4 w-4 text-[#e5484d]" />
            Private visitor section
          </div>
          <p className="text-xs leading-relaxed text-[#9ca0ad]">
            Live FingerprintJS visitor logs, active watchers, and notification
            alerts are visible only to the site administrator. Sign in below or
            from the{" "}
            <Link href="/connect" className="underline text-[#ededf0]">
              Accounts
            </Link>{" "}
            page.
          </p>
        </div>

        <AdminLoginPanel
          authenticated={false}
          adminUsername={null}
          showVisitorsLink={false}
          onSuccess={(user) => {
            setAuthenticated(true);
            setAdminUsername(user);
            void loadAnalytics();
          }}
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="liquid-glass flex flex-wrap items-center justify-between gap-3 rounded-2xl p-5">
        <div>
          <div className="flex items-center gap-2.5 text-lg font-medium text-[#ededf0]">
            <Fingerprint className="h-5 w-5 text-[#9ca0ad]" />
            <span>Visitors &amp; live monitor</span>
            <span className="inline-flex items-center gap-1.5 rounded-md bg-white/[0.06] px-2 py-0.5 font-mono text-xs text-[#ededf0]">
              <span className="h-1.5 w-1.5 rounded-full bg-[#4cc38a]" />
              {adminUsername || "Admin"}
            </span>
          </div>
          <p className="mt-1 text-xs text-[#9ca0ad]">
            Private FingerprintJS visitor identities, active streams, and instant
            push alerts
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void loadAnalytics()}
            className="liquid-glass-pill inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-medium text-[#ededf0]"
          >
            <RefreshCw className="h-3.5 w-3.5 text-[#9ca0ad]" />
            Refresh
          </button>
          <button
            type="button"
            onClick={() => void handleClearLogs()}
            className="liquid-glass-pill inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-medium text-[#ededf0] hover:text-[#e5484d]"
          >
            <Trash2 className="h-3.5 w-3.5 text-[#9ca0ad]" />
            Clear logs
          </button>
          <button
            type="button"
            onClick={() => void handleAdminSignOut()}
            className="liquid-glass-pill inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-medium text-[#9ca0ad] hover:text-white"
          >
            <LogOut className="h-3.5 w-3.5" />
            Lock
          </button>
        </div>
      </div>

      {notice && (
        <div className="liquid-glass flex items-center justify-between rounded-xl px-4 py-2.5 text-xs">
          <div className="flex items-center gap-2">
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                notice.type === "ok" ? "bg-[#4cc38a]" : "bg-[#e5484d]"
              }`}
            />
            <span className="text-[#ededf0]">{notice.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="text-[#9ca0ad] hover:text-white"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* KPI Metrics */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[
          {
            label: "Live visitors (5m)",
            value: summary?.liveNowCount ?? (loading ? "..." : 0),
            icon: Activity,
          },
          {
            label: "Unique fingerprints",
            value: summary?.totalUniqueVisitors ?? 0,
            icon: Fingerprint,
          },
          {
            label: "Today's visits",
            value: summary?.todayVisits ?? 0,
            icon: Users,
          },
          {
            label: "Video watches",
            value: summary?.watchesCount ?? 0,
            icon: Play,
          },
        ].map((stat) => {
          const Icon = stat.icon;
          return (
            <div key={stat.label} className="liquid-glass rounded-2xl p-4">
              <div className="flex items-center justify-between text-xs text-[#9ca0ad]">
                <span>{stat.label}</span>
                <Icon className="h-4 w-4 text-[#767b89]" />
              </div>
              <div className="mt-2 text-2xl font-medium tabular-nums text-[#ededf0]">
                {stat.value}
              </div>
            </div>
          );
        })}
      </div>

      {/* Push Notifications Webhook Card */}
      <div className="liquid-glass rounded-2xl p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex items-center gap-2 text-sm font-medium text-[#ededf0]">
            <BellRing className="h-4 w-4 text-[#9ca0ad]" />
            Phone, Discord &amp; Webhook alerts
          </div>
          <span className="liquid-glass-pill inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs text-[#ededf0]">
            <CheckCircle2
              className={`h-3.5 w-3.5 ${
                summary?.webhookConfigured ? "text-[#4cc38a]" : "text-[#767b89]"
              }`}
            />
            {summary?.webhookConfigured ? "Alerts active" : "Not configured"}
          </span>
        </div>

        <p className="text-xs text-[#9ca0ad]">
          Paste a private{" "}
          <code className="text-[#ededf0]">https://ntfy.sh/your-topic</code> or
          Discord webhook URL to receive instant notifications when anyone opens
          the site or plays a video
        </p>

        <form onSubmit={handleSaveWebhook} className="flex flex-col gap-2 sm:flex-row">
          <input
            type="url"
            value={webhookUrl}
            onChange={(e) => setWebhookUrl(e.target.value)}
            placeholder={
              summary?.webhookConfigured
                ? "Webhook saved (paste new URL to replace, or submit empty to clear)"
                : "https://ntfy.sh/your-private-topic or Discord webhook URL"
            }
            className="min-w-0 flex-1 rounded-xl border border-white/10 bg-black/50 px-3.5 py-2 text-xs text-[#ededf0] placeholder:text-[#767b89] focus:border-white/25 focus:outline-none"
          />
          <motion.button
            type="submit"
            whileTap={{ scale: 0.985 }}
            disabled={savingWebhook}
            className="h-9 shrink-0 rounded-xl bg-[#f4f4f6] px-4 text-xs font-medium text-[#0b0c10] hover:bg-white disabled:opacity-50"
          >
            {savingWebhook ? "Saving" : "Save webhook"}
          </motion.button>
          <button
            type="button"
            disabled={testingWebhook || !summary?.webhookConfigured}
            onClick={() => void handleTestWebhook()}
            className="liquid-glass-pill inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-xl px-4 text-xs font-medium text-[#ededf0] disabled:opacity-40"
          >
            <Send className="h-3.5 w-3.5 text-[#9ca0ad]" />
            {testingWebhook ? "Sending" : "Test alert"}
          </button>
        </form>
      </div>

      {/* Private Telegram Bot Updates & Visitor History Digest */}
      <div className="liquid-glass rounded-2xl p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex items-center gap-2 text-sm font-medium text-[#ededf0]">
            <Send className="h-4 w-4 text-[#9ca0ad]" />
            Private Telegram Bot updates
          </div>
          <span className="liquid-glass-pill inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs text-[#ededf0]">
            <CheckCircle2
              className={`h-3.5 w-3.5 ${
                summary?.telegramConfigured ? "text-[#4cc38a]" : "text-[#767b89]"
              }`}
            />
            {summary?.telegramConfigured ? "Private chat active" : "Not configured"}
          </span>
        </div>

        <p className="text-xs leading-relaxed text-[#9ca0ad]">
          Create a bot via <code className="text-[#ededf0]">@BotFather</code>,
          send <code className="text-[#ededf0]">/start</code> to it from your
          private Telegram account, then save your encrypted token and numeric
          Chat ID below. Live visits and full visitor history reports are sent
          exclusively to that Chat ID.
        </p>

        <form onSubmit={handleSaveTelegram} className="space-y-2.5">
          <div className="grid gap-2.5 sm:grid-cols-2">
            <input
              type="password"
              value={tgBotToken}
              onChange={(e) => setTgBotToken(e.target.value)}
              placeholder={
                summary?.telegramTokenSaved
                  ? "Bot Token encrypted & saved (paste to replace)"
                  : "Telegram Bot Token (from @BotFather)"
              }
              className="rounded-xl border border-white/10 bg-black/50 px-3.5 py-2 text-xs text-[#ededf0] placeholder:text-[#767b89] focus:border-white/25 focus:outline-none"
            />
            <div className="flex gap-2">
              <input
                type="text"
                value={tgChatId}
                onChange={(e) => setTgChatId(e.target.value)}
                placeholder={
                  summary?.telegramChatSaved
                    ? "Private Chat ID saved (paste to replace)"
                    : "Your numeric Telegram Chat ID"
                }
                className="min-w-0 flex-1 rounded-xl border border-white/10 bg-black/50 px-3.5 py-2 text-xs font-mono text-[#ededf0] placeholder:font-sans placeholder:text-[#767b89] focus:border-white/25 focus:outline-none"
              />
              <button
                type="button"
                disabled={detectingTg}
                onClick={() => void handleDetectTelegramChat()}
                className="liquid-glass-pill shrink-0 rounded-xl px-3 text-xs font-medium text-[#ededf0] disabled:opacity-40"
              >
                {detectingTg ? "Checking" : "Detect ID"}
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <motion.button
              type="submit"
              whileTap={{ scale: 0.985 }}
              disabled={savingTg || (!tgBotToken.trim() && !tgChatId.trim())}
              className="h-9 rounded-xl bg-[#f4f4f6] px-4 text-xs font-medium text-[#0b0c10] hover:bg-white disabled:opacity-40"
            >
              {savingTg ? "Saving" : "Save Telegram bot"}
            </motion.button>

            <motion.button
              type="button"
              whileTap={{ scale: 0.985 }}
              disabled={sendingTg !== null || !summary?.telegramConfigured}
              onClick={() => void handleTelegramDispatch("digest")}
              className="liquid-glass-pill inline-flex h-9 items-center gap-1.5 rounded-xl px-4 text-xs font-medium text-[#ededf0] disabled:opacity-40"
            >
              <Send className="h-3.5 w-3.5 text-[#4cc38a]" />
              {sendingTg === "digest"
                ? "Sending report"
                : "Send visitor list & history"}
            </motion.button>

            <button
              type="button"
              disabled={sendingTg !== null || !summary?.telegramConfigured}
              onClick={() => void handleTelegramDispatch("test")}
              className="liquid-glass-pill inline-flex h-9 items-center gap-1.5 rounded-xl px-3.5 text-xs font-medium text-[#9ca0ad] hover:text-white disabled:opacity-40"
            >
              {sendingTg === "test" ? "Sending" : "Test"}
            </button>

            {(summary?.telegramTokenSaved || summary?.telegramChatSaved) && (
              <button
                type="button"
                disabled={savingTg}
                onClick={() => void handleClearTelegram()}
                className="ml-auto text-xs text-[#767b89] hover:text-[#e5484d] transition-colors"
              >
                Clear bot
              </button>
            )}
          </div>
        </form>
      </div>

      {/* Live Watchers & Unique FingerprintJS Visitors */}
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="liquid-glass rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="inline-flex items-center gap-2 text-sm font-medium text-[#ededf0]">
              <Eye className="h-4 w-4 text-[#9ca0ad]" />
              Unique visitors
            </h2>
            <span className="font-mono text-xs tabular-nums text-[#767b89]">
              {summary?.visitors.length ?? 0}
            </span>
          </div>

          <div className="max-h-[420px] space-y-2 overflow-y-auto pr-1">
            {!summary || summary.visitors.length === 0 ? (
              <div className="py-10 text-center text-xs text-[#767b89]">
                No visitor fingerprints recorded yet
              </div>
            ) : (
              summary.visitors.map((v) => (
                <div
                  key={v.visitorId}
                  className="rounded-xl border border-white/[0.08] bg-black/45 p-3 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className={`h-2 w-2 shrink-0 rounded-full ${
                          v.isLive ? "bg-[#4cc38a]" : "bg-[#767b89]"
                        }`}
                      />
                      <code className="truncate font-mono text-xs text-[#ededf0]">
                        {v.visitorId}
                      </code>
                    </div>
                    <span className="shrink-0 text-xs tabular-nums text-[#767b89]">
                      {formatRelativeTime(v.lastSeenAt)}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-xs text-[#9ca0ad]">
                    <span className="inline-flex items-center gap-1 text-[#ededf0]">
                      <MonitorSmartphone className="h-3 w-3 text-[#9ca0ad]" />
                      {v.deviceType} · {v.os} · {v.browser}
                    </span>
                    {v.screenSize && <span>({v.screenSize})</span>}
                    {v.timezone && (
                      <span className="inline-flex items-center gap-1">
                        <Globe className="h-3 w-3" />
                        {v.timezone}
                      </span>
                    )}
                    <span className="font-mono tabular-nums">{v.ipMasked}</span>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
                    <span className="truncate text-[#4cc38a]">
                      {v.lastMediaTitle
                        ? `Watching: ${v.lastMediaTitle}`
                        : `On page: ${v.lastPage}`}
                    </span>
                    <span className="shrink-0 tabular-nums text-[#767b89]">
                      {v.visitsCount} visits · {v.watchesCount} watches ·{" "}
                      {v.downloadsCount} saves
                    </span>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>

        <section className="liquid-glass rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="inline-flex items-center gap-2 text-sm font-medium text-[#ededf0]">
              <Activity className="h-4 w-4 text-[#9ca0ad]" />
              Recent activity
            </h2>
            <span className="text-xs text-[#767b89]">Auto-refresh 15s</span>
          </div>

          <div className="max-h-[420px] space-y-2 overflow-y-auto pr-1">
            {!summary || summary.recentEvents.length === 0 ? (
              <div className="py-10 text-center text-xs text-[#767b89]">
                Waiting for visitor activity
              </div>
            ) : (
              summary.recentEvents.map((ev) => (
                <div
                  key={ev.id}
                  className="flex items-start justify-between gap-3 rounded-xl border border-white/[0.08] bg-black/45 px-3 py-2 text-xs"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-2">
                      <span className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[10px] text-[#ededf0]">
                        {ev.eventType}
                      </span>
                      <span className="truncate font-medium text-[#ededf0]">
                        {ev.mediaTitle || ev.pagePath}
                      </span>
                    </div>
                    <div className="truncate font-mono text-[11px] text-[#767b89]">
                      {ev.visitorId} · {ev.browser}/{ev.os} · {ev.sourceHost}
                    </div>
                  </div>
                  <span className="shrink-0 tabular-nums text-[11px] text-[#767b89]">
                    {formatRelativeTime(ev.createdAt)}
                  </span>
                </div>
              ))
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
