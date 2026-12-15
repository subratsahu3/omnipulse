"use client";

import {
  Activity,
  Clapperboard,
  Download,
  Link2,
  Menu,
  Music2,
  RefreshCw,
  X,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { OmniPulseLogo, OmniPulseMark } from "./OmniPulseLogo";
import { VisitorTracker } from "./VisitorTracker";

interface NavItem {
  href: string;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [syncing, setSyncing] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [mobileOpen, setMobileOpen] = useState(false);

  async function handleLiveSync() {
    setSyncing(true);
    try {
      const res = await fetch("/api/sync", { method: "POST" });
      const data = (await res.json()) as {
        results?: Array<{
          platform: string;
          ok: boolean;
          itemsSynced: number;
          message: string;
        }>;
      };
      const syncedOk = (data.results || []).filter((r) => r.ok);
      if (syncedOk.length === 0) {
        setToast("Connect YouTube or Instagram on /connect to sync feeds.");
      } else {
        const count = syncedOk.reduce((acc, r) => acc + r.itemsSynced, 0);
        setToast(
          `Synced ${count} item(s) across ${syncedOk.length} network(s).`,
        );
      }
      router.refresh();
      window.dispatchEvent(new CustomEvent("omnipulse:synced"));
    } catch {
      setToast("Sync failed.");
    } finally {
      setSyncing(false);
      setTimeout(() => setToast(null), 4000);
    }
  }

  const navItems: NavItem[] = [
    { href: "/", label: "Watch & Feed", shortLabel: "Watch", icon: Clapperboard },
    {
      href: "/youtube",
      label: "YouTube & Music",
      shortLabel: "Music",
      icon: Music2,
    },
    { href: "/downloads", label: "Downloads", shortLabel: "Saves", icon: Download },
    { href: "/analytics", label: "Visitors", shortLabel: "Visitors", icon: Activity },
    { href: "/connect", label: "Accounts", shortLabel: "Connect", icon: Link2 },
  ];

  const SidebarContent = (
    <div className="flex h-full flex-col p-4">
      <Link href="/" className="mb-6 block px-2">
        <OmniPulseLogo />
      </Link>

      <nav className="space-y-1">
        {navItems.map((item) => {
          const active =
            item.href === "/"
              ? pathname === "/"
              : pathname.startsWith(item.href);
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setMobileOpen(false)}
              className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors ${
                active
                  ? "bg-white/10 text-white shadow-inner"
                  : "text-zinc-400 hover:bg-white/5 hover:text-zinc-100"
              }`}
            >
              <Icon className="h-4 w-4" />
              {item.label}
            </Link>
          );
        })}
      </nav>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#09090b] text-zinc-100 flex">
      <VisitorTracker />
      <aside className="hidden lg:block w-60 shrink-0 border-r border-white/10 bg-[#0c0d12]">
        <div className="sticky top-0 h-screen">{SidebarContent}</div>
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/70 backdrop-blur-sm"
            onClick={() => setMobileOpen(false)}
          />
          <div className="relative z-10 w-60 bg-[#0c0d12] border-r border-white/10">
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              className="absolute right-3 top-4 rounded-lg p-1.5 text-zinc-400 hover:bg-white/10"
              aria-label="Close navigation"
            >
              <X className="h-5 w-5" />
            </button>
            {SidebarContent}
          </div>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex items-center justify-between gap-3 border-b border-white/10 bg-[#09090b]/85 px-4 py-3 backdrop-blur-md sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="rounded-lg border border-white/10 p-2 text-zinc-300 hover:bg-white/5 lg:hidden"
              aria-label="Open menu"
            >
              <Menu className="h-4 w-4" />
            </button>
            <Link href="/" className="lg:hidden">
              <OmniPulseMark className="h-7 w-7" />
            </Link>
            <div className="text-xs font-medium uppercase tracking-wider text-zinc-400">
              {navItems.find((n) =>
                n.href === "/" ? pathname === "/" : pathname.startsWith(n.href),
              )?.label || "OmniPulse"}
            </div>
          </div>

          <div className="flex items-center gap-2">
            {toast && (
              <span className="hidden md:inline-flex items-center rounded-full border border-indigo-500/30 bg-indigo-500/15 px-3 py-1 text-xs text-indigo-200">
                {toast}
              </span>
            )}
            <button
              type="button"
              onClick={handleLiveSync}
              disabled={syncing}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-zinc-900 px-3 py-2 text-xs font-medium text-zinc-200 hover:bg-zinc-800 disabled:opacity-50"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${syncing ? "animate-spin" : ""}`}
              />
              <span className="hidden sm:inline">
                {syncing ? "Syncing..." : "Sync Live"}
              </span>
            </button>
            <Link
              href="/youtube"
              className="inline-flex items-center gap-1.5 rounded-xl border border-red-500/40 bg-red-500/20 px-3 py-2 text-xs font-semibold text-red-200 hover:bg-red-500/30"
            >
              <Music2 className="h-3.5 w-3.5" />
              <span>YouTube &amp; Music</span>
            </Link>
          </div>
        </header>

        <main className="flex-1 px-3 py-5 pb-24 sm:px-6 lg:px-8 lg:pb-8">
          {children}
        </main>
      </div>

      {/* Mobile Bottom App Tab Bar */}
      <nav
        aria-label="Mobile bottom navigation"
        className="fixed bottom-0 inset-x-0 z-40 grid grid-cols-5 border-t border-white/10 bg-[#0c0d12]/95 backdrop-blur-md lg:hidden pb-[env(safe-area-inset-bottom)]"
      >
        {navItems.map((item) => {
          const active =
            item.href === "/"
              ? pathname === "/"
              : pathname.startsWith(item.href);
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`flex flex-col items-center justify-center gap-1 py-2.5 text-[11px] font-medium ${
                active ? "text-indigo-400" : "text-zinc-400"
              }`}
            >
              <Icon className="h-4 w-4" />
              <span>{item.shortLabel}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
