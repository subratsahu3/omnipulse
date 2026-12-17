"use client";

import { Activity, KeyRound, Lock, LogOut, ShieldCheck } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { useState } from "react";

export function notifyAdminSessionChanged() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("omnipulse:admin-changed"));
  }
}

export function AdminLoginPanel({
  authenticated,
  adminUsername,
  onSuccess,
  onSignedOut,
  showVisitorsLink = true,
  compact = false,
}: {
  authenticated: boolean;
  adminUsername: string | null;
  onSuccess?: (username: string) => void;
  onSignedOut?: () => void;
  showVisitorsLink?: boolean;
  compact?: boolean;
}) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    if (!username.trim() || !password) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username: username.trim(),
          password,
        }),
      });
      const data = (await res.json()) as {
        authenticated?: boolean;
        username?: string;
        error?: string;
      };
      if (!res.ok || !data.authenticated) {
        setError(data.error || "Invalid username or password");
        return;
      }
      setPassword("");
      setUsername("");
      notifyAdminSessionChanged();
      if (onSuccess) onSuccess(data.username || "Admin");
    } catch {
      setError("Network error verifying credentials");
    } finally {
      setBusy(false);
    }
  }

  async function handleLogout() {
    setBusy(true);
    try {
      await fetch("/api/admin/session", { method: "DELETE" });
      notifyAdminSessionChanged();
      if (onSignedOut) onSignedOut();
    } finally {
      setBusy(false);
    }
  }

  if (authenticated) {
    return (
      <div className="liquid-glass rounded-2xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="liquid-glass-pill flex h-10 w-10 items-center justify-center rounded-xl text-[#4cc38a]">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2 text-sm font-medium text-[#ededf0]">
                <span>Administrator session active</span>
                <span className="inline-flex items-center gap-1.5 rounded-md bg-white/[0.06] px-2 py-0.5 font-mono text-xs text-[#ededf0]">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#4cc38a]" />
                  {adminUsername || "Admin"}
                </span>
              </div>
              <p className="mt-0.5 text-xs text-[#9ca0ad]">
                Private Visitor telemetry and webhook controls are unlocked for
                this browser session
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {showVisitorsLink && (
              <Link
                href="/analytics"
                className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#f4f4f6] px-3.5 text-xs font-medium text-[#0b0c10] hover:bg-white transition-colors"
              >
                <Activity className="h-3.5 w-3.5" />
                Open Visitors
              </Link>
            )}
            <motion.button
              type="button"
              whileTap={{ scale: 0.98 }}
              disabled={busy}
              onClick={() => void handleLogout()}
              className="liquid-glass-pill inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-medium text-[#ededf0] disabled:opacity-40"
            >
              <LogOut className="h-3.5 w-3.5 text-[#9ca0ad]" />
              Sign out
            </motion.button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`liquid-glass rounded-2xl p-5 sm:p-6 ${
        compact ? "max-w-md w-full" : ""
      }`}
    >
      <div className="flex items-start gap-3">
        <div className="liquid-glass-pill flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-[#9ca0ad]">
          <Lock className="h-5 w-5" />
        </div>
        <div>
          <h2 className="text-base font-medium text-[#ededf0]">
            Administrator login
          </h2>
          <p className="mt-0.5 text-xs text-[#9ca0ad]">
            Private owner access for live FingerprintJS visitor monitoring and
            notification alerts
          </p>
        </div>
      </div>

      {error && (
        <div className="mt-4 flex items-center gap-2 rounded-xl border border-[#e5484d]/30 bg-[#e5484d]/10 px-3 py-2 text-xs text-[#ededf0]">
          <span className="h-1.5 w-1.5 rounded-full bg-[#e5484d]" />
          <span>{error}</span>
        </div>
      )}

      <form onSubmit={handleLogin} className="mt-4 space-y-3">
        <div
          className={
            compact
              ? "space-y-3"
              : "grid gap-3 sm:grid-cols-2 lg:grid-cols-5 lg:items-end"
          }
        >
          <div className={compact ? "" : "lg:col-span-2"}>
            <label className="mb-1.5 block text-xs text-[#9ca0ad]">
              Username
            </label>
            <input
              type="text"
              autoComplete="username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="Administrator username"
              required
              className="w-full rounded-xl border border-white/10 bg-black/50 px-3 py-2 text-xs sm:text-sm text-[#ededf0] placeholder:text-[#767b89] focus:border-white/25 focus:outline-none"
            />
          </div>

          <div className={compact ? "" : "lg:col-span-2"}>
            <label className="mb-1.5 block text-xs text-[#9ca0ad]">
              Password
            </label>
            <input
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Administrator password"
              required
              className="w-full rounded-xl border border-white/10 bg-black/50 px-3 py-2 text-xs sm:text-sm text-[#ededf0] placeholder:text-[#767b89] focus:border-white/25 focus:outline-none"
            />
          </div>

          <div className={compact ? "" : "lg:col-span-1"}>
            <motion.button
              type="submit"
              whileTap={{ scale: 0.985 }}
              disabled={busy || !username.trim() || !password}
              className="inline-flex h-9 sm:h-10 w-full items-center justify-center gap-1.5 rounded-xl bg-[#f4f4f6] px-4 text-xs font-medium text-[#0b0c10] hover:bg-white disabled:opacity-40 transition-colors"
            >
              <KeyRound className="h-3.5 w-3.5" />
              <span>{busy ? "Signing in" : "Sign in"}</span>
            </motion.button>
          </div>
        </div>
      </form>
    </div>
  );
}
