"use client";

import {
  Activity,
  BellRing,
  CheckCircle2,
  Eye,
  Fingerprint,
  Globe,
  MonitorSmartphone,
  Play,
  RefreshCw,
  Send,
  Trash2,
  Users,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { formatRelativeTime } from "@/lib/format";
import type { AnalyticsSummary } from "@/lib/services/analytics-service";

export default function VisitorAnalyticsPage() {
  const [summary, setSummary] = useState<AnalyticsSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [webhookUrl, setWebhookUrl] = useState("");
  const [savingWebhook, setSavingWebhook] = useState(false);
  const [testingWebhook, setTestingWebhook] = useState(false);
  const [notice, setNotice] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  const loadAnalytics = useCallback(async () => {
    try {
      const res = await fetch("/api/analytics", { cache: "no-store" });
      if (res.ok) {
        const data = (await res.json()) as AnalyticsSummary;
        setSummary(data);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAnalytics();
    const timer = window.setInterval(() => void loadAnalytics(), 15_000);
    return () => window.clearInterval(timer);
  }, [loadAnalytics]);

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
          text: d.error || "Failed to save webhook URL.",
        });
        return;
      }
      setWebhookUrl("");
      setNotice({
        type: "ok",
        text: webhookUrl.trim()
          ? "Saved notification webhook! Click Send Test Alert to verify."
          : "Cleared analytics notification webhook.",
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
        text: data.message || "Test webhook completed.",
      });
    } finally {
      setTestingWebhook(false);
    }
  }

  async function handleClearLogs() {
    await fetch("/api/analytics", { method: "DELETE" });
    setNotice({ type: "ok", text: "Cleared visitor telemetry logs." });
    await loadAnalytics();
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-zinc-900/70 p-5">
        <div>
          <div className="inline-flex items-center gap-2 text-lg font-bold text-white">
            <Fingerprint className="h-5 w-5 text-rose-400" />
            Live Visitors &amp; Watch Monitor
          </div>
          <p className="mt-1 text-xs text-zinc-400">
            Powered by open-source <strong>FingerprintJS</strong> visitor IDs,
            active watch tracking, and instant phone/Discord push alerts.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void loadAnalytics()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-xs font-medium text-zinc-200 hover:bg-zinc-800"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
          <button
            type="button"
            onClick={() => void handleClearLogs()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-xs font-medium text-rose-300 hover:bg-rose-500/15"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Clear Logs
          </button>
        </div>
      </div>

      {notice && (
        <div
          className={`rounded-xl border px-4 py-2.5 text-xs ${
            notice.type === "ok"
              ? "border-emerald-500/30 bg-emerald-500/15 text-emerald-200"
              : "border-rose-500/30 bg-rose-500/15 text-rose-200"
          }`}
        >
          {notice.text}
        </div>
      )}

      {/* KPI Metrics */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-emerald-500/25 bg-emerald-950/20 p-4">
          <div className="flex items-center justify-between text-xs text-emerald-300">
            <span>Live Visitors (5m)</span>
            <Activity className="h-4 w-4" />
          </div>
          <div className="mt-2 text-2xl font-bold text-white">
            {summary?.liveNowCount ?? (loading ? "..." : 0)}
          </div>
        </div>

        <div className="rounded-2xl border border-white/10 bg-zinc-900/70 p-4">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span>Unique Fingerprints</span>
            <Fingerprint className="h-4 w-4 text-rose-400" />
          </div>
          <div className="mt-2 text-2xl font-bold text-white">
            {summary?.totalUniqueVisitors ?? 0}
          </div>
        </div>

        <div className="rounded-2xl border border-white/10 bg-zinc-900/70 p-4">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span>Today&apos;s Page Visits</span>
            <Users className="h-4 w-4 text-indigo-400" />
          </div>
          <div className="mt-2 text-2xl font-bold text-white">
            {summary?.todayVisits ?? 0}
          </div>
        </div>

        <div className="rounded-2xl border border-white/10 bg-zinc-900/70 p-4">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span>Video Watches</span>
            <Play className="h-4 w-4 text-amber-400" />
          </div>
          <div className="mt-2 text-2xl font-bold text-white">
            {summary?.watchesCount ?? 0}
          </div>
        </div>
      </div>

      {/* Push Notifications Webhook Card */}
      <div className="rounded-2xl border border-white/10 bg-zinc-900/70 p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex items-center gap-2 text-sm font-semibold text-white">
            <BellRing className="h-4 w-4 text-amber-400" />
            Instant Phone / Discord / Webhook Alerts
          </div>
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
              summary?.webhookConfigured
                ? "border border-emerald-500/30 bg-emerald-500/15 text-emerald-200"
                : "border border-white/10 bg-zinc-950 text-zinc-400"
            }`}
          >
            <CheckCircle2 className="h-3 w-3" />
            {summary?.webhookConfigured ? "Alerts Active" : "Not Configured"}
          </span>
        </div>

        <p className="text-xs text-zinc-400">
          Paste a free <strong>ntfy.sh</strong> topic URL (e.g.{" "}
          <code className="text-zinc-200">https://ntfy.sh/my-omnipulse-alerts</code>
          ), a <strong>Discord Webhook</strong>, or Slack URL to get instant updates
          whenever someone opens the site or watches a video.
        </p>

        <form onSubmit={handleSaveWebhook} className="flex flex-col gap-2 sm:flex-row">
          <input
            type="url"
            value={webhookUrl}
            onChange={(e) => setWebhookUrl(e.target.value)}
            placeholder={
              summary?.webhookConfigured
                ? "Webhook saved (paste new URL to replace, or submit blank to clear)"
                : "https://ntfy.sh/your-private-topic or Discord webhook URL"
            }
            className="min-w-0 flex-1 rounded-xl border border-white/15 bg-zinc-950 px-3.5 py-2.5 text-xs text-white placeholder:text-zinc-500 focus:border-indigo-500 focus:outline-none"
          />
          <button
            type="submit"
            disabled={savingWebhook}
            className="shrink-0 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
          >
            {savingWebhook ? "Saving..." : "Save Alert URL"}
          </button>
          <button
            type="button"
            disabled={testingWebhook || !summary?.webhookConfigured}
            onClick={() => void handleTestWebhook()}
            className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-4 py-2.5 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/25 disabled:opacity-40"
          >
            <Send className="h-3.5 w-3.5" />
            {testingWebhook ? "Sending..." : "Send Test Alert"}
          </button>
        </form>
      </div>

      {/* Live Watchers & Unique FingerprintJS Visitors */}
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-2xl border border-white/10 bg-zinc-900/70 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="inline-flex items-center gap-2 text-sm font-semibold text-white">
              <Eye className="h-4 w-4 text-emerald-400" />
              Unique Visitors (FingerprintJS)
            </h2>
            <span className="text-[11px] text-zinc-400">
              {summary?.visitors.length ?? 0} tracked
            </span>
          </div>

          <div className="max-h-[420px] space-y-2 overflow-y-auto pr-1">
            {!summary || summary.visitors.length === 0 ? (
              <div className="py-10 text-center text-xs text-zinc-500">
                No visitor fingerprints recorded yet. Browse or watch a video to see live telemetry.
              </div>
            ) : (
              summary.visitors.map((v) => (
                <div
                  key={v.visitorId}
                  className="rounded-xl border border-white/10 bg-zinc-950/80 p-3 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className={`h-2 w-2 shrink-0 rounded-full ${
                          v.isLive ? "bg-emerald-400" : "bg-zinc-600"
                        }`}
                      />
                      <code className="truncate text-xs font-semibold text-rose-300">
                        {v.visitorId}
                      </code>
                    </div>
                    <span className="shrink-0 text-[11px] text-zinc-400">
                      {formatRelativeTime(v.lastSeenAt)}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-[11px] text-zinc-400">
                    <span className="inline-flex items-center gap-1 text-zinc-200">
                      <MonitorSmartphone className="h-3 w-3 text-indigo-400" />
                      {v.deviceType} · {v.os} · {v.browser}
                    </span>
                    {v.screenSize && <span>({v.screenSize})</span>}
                    {v.timezone && (
                      <span className="inline-flex items-center gap-1">
                        <Globe className="h-3 w-3" />
                        {v.timezone}
                      </span>
                    )}
                    <span>IP: {v.ipMasked}</span>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px]">
                    <span className="truncate text-emerald-300">
                      {v.lastMediaTitle
                        ? `Watching: ${v.lastMediaTitle}`
                        : `On page: ${v.lastPage}`}
                    </span>
                    <span className="shrink-0 text-zinc-500">
                      {v.visitsCount} visits · {v.watchesCount} watches ·{" "}
                      {v.downloadsCount} saves
                    </span>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>

        <section className="rounded-2xl border border-white/10 bg-zinc-900/70 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="inline-flex items-center gap-2 text-sm font-semibold text-white">
              <Activity className="h-4 w-4 text-indigo-400" />
              Recent Activity Stream
            </h2>
            <span className="text-[11px] text-zinc-400">Auto-refreshes every 15s</span>
          </div>

          <div className="max-h-[420px] space-y-2 overflow-y-auto pr-1">
            {!summary || summary.recentEvents.length === 0 ? (
              <div className="py-10 text-center text-xs text-zinc-500">
                Waiting for visitor activity...
              </div>
            ) : (
              summary.recentEvents.map((ev) => (
                <div
                  key={ev.id}
                  className="flex items-start justify-between gap-3 rounded-xl border border-white/10 bg-zinc-950/70 px-3 py-2 text-xs"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-2">
                      <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-bold uppercase text-indigo-300">
                        {ev.eventType}
                      </span>
                      <span className="truncate font-medium text-zinc-200">
                        {ev.mediaTitle || ev.pagePath}
                      </span>
                    </div>
                    <div className="truncate text-[11px] text-zinc-500">
                      {ev.visitorId} · {ev.browser}/{ev.os} · {ev.sourceHost}
                    </div>
                  </div>
                  <span className="shrink-0 text-[10px] text-zinc-500">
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
