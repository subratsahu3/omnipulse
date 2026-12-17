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
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { OmniPulseLogo, OmniPulseMark } from "./OmniPulseLogo";
import { VisitorTracker } from "./VisitorTracker";

interface NavItem {
  href: string;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
  adminOnly?: boolean;
}

const ALL_NAV_ITEMS: NavItem[] = [
  { href: "/", label: "Watch", shortLabel: "Watch", icon: Clapperboard },
  {
    href: "/youtube",
    label: "Music & feeds",
    shortLabel: "Music",
    icon: Music2,
  },
  { href: "/downloads", label: "Downloads", shortLabel: "Saves", icon: Download },
  {
    href: "/analytics",
    label: "Visitors",
    shortLabel: "Visitors",
    icon: Activity,
    adminOnly: true,
  },
  { href: "/connect", label: "Accounts", shortLabel: "Accounts", icon: Link2 },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [syncing, setSyncing] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [adminUser, setAdminUser] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const syncAdmin = () => {
      fetch("/api/admin/session", { cache: "no-store" })
        .then((res) => (res.ok ? res.json() : null))
        .then(
          (data: { authenticated?: boolean; username?: string | null } | null) => {
            if (!active || !data) return;
            setIsAdmin(Boolean(data.authenticated));
            setAdminUser(
              data.authenticated ? data.username || "Admin" : null,
            );
          },
        )
        .catch(() => {
          // keep default logged-out visibility on network error
        });
    };

    syncAdmin();
    window.addEventListener("omnipulse:admin-changed", syncAdmin);
    return () => {
      active = false;
      window.removeEventListener("omnipulse:admin-changed", syncAdmin);
    };
  }, []);

  const navItems = ALL_NAV_ITEMS.filter((item) => !item.adminOnly || isAdmin);

  const activeNav = ALL_NAV_ITEMS.find((n) =>
    n.href === "/" ? pathname === "/" : pathname.startsWith(n.href),
  );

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
        setToast("Connect YouTube or Instagram in Accounts to sync");
      } else {
        const count = syncedOk.reduce((acc, r) => acc + r.itemsSynced, 0);
        setToast(`Synced ${count} item(s) across ${syncedOk.length} network(s)`);
      }
      router.refresh();
      window.dispatchEvent(new CustomEvent("omnipulse:synced"));
    } catch {
      setToast("Sync failed");
    } finally {
      setSyncing(false);
      setTimeout(() => setToast(null), 3800);
    }
  }

  function renderNavList(layoutPrefix: string) {
    return (
      <div className="flex h-full flex-col p-4">
        <Link href="/" className="mb-6 block px-2">
          <OmniPulseLogo />
        </Link>

        <div className="px-2 pb-2 text-xs text-[#767b89]">Library</div>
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
                className={`relative flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm transition-colors duration-150 ${
                  active
                    ? "font-medium text-[#ededf0]"
                    : "text-[#9ca0ad] hover:bg-white/[0.04] hover:text-[#ededf0]"
                }`}
              >
                {active && (
                  <motion.span
                    layoutId={`${layoutPrefix}-active-pill`}
                    transition={{ type: "spring", visualDuration: 0.28, bounce: 0.12 }}
                    className="liquid-glass-pill absolute inset-0 rounded-xl"
                    aria-hidden="true"
                  />
                )}
                <Icon className="relative z-10 h-4 w-4 shrink-0" />
                <span className="relative z-10">{item.label}</span>
              </Link>
            );
          })}
        </nav>
      </div>
    );
  }

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen bg-[#08090c] text-[#ededf0] flex">
        <VisitorTracker />

        {/* Desktop Liquid Glass Sidebar */}
        <aside className="hidden lg:block w-60 shrink-0 border-r border-white/[0.07] bg-[#0b0c10]/90 backdrop-blur-2xl">
          <div className="sticky top-0 h-screen">{renderNavList("sidebar")}</div>
        </aside>

        {/* Mobile Drawer */}
        <AnimatePresence>
          {mobileOpen && (
            <div className="fixed inset-0 z-50 flex lg:hidden">
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.18 }}
                className="fixed inset-0 bg-black/70 backdrop-blur-sm"
                onClick={() => setMobileOpen(false)}
              />
              <motion.div
                initial={{ x: -240, opacity: 0.6 }}
                animate={{ x: 0, opacity: 1 }}
                exit={{ x: -240, opacity: 0.6 }}
                transition={{ type: "spring", visualDuration: 0.28, bounce: 0.08 }}
                className="liquid-glass-elevated relative z-10 w-60 border-r border-white/10"
              >
                <button
                  type="button"
                  onClick={() => setMobileOpen(false)}
                  className="absolute right-3 top-4 rounded-lg p-1.5 text-[#9ca0ad] hover:bg-white/10 hover:text-white transition-colors"
                  aria-label="Close navigation"
                >
                  <X className="h-4 w-4" />
                </button>
                {renderNavList("drawer")}
              </motion.div>
            </div>
          )}
        </AnimatePresence>

        <div className="flex min-w-0 flex-1 flex-col">
          {/* Frosted Glass Header (56px) */}
          <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-white/[0.07] bg-[#08090c]/75 px-4 backdrop-blur-2xl sm:px-6">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setMobileOpen(true)}
                className="liquid-glass-pill rounded-lg p-2 text-[#9ca0ad] hover:text-white lg:hidden transition-colors"
                aria-label="Open menu"
              >
                <Menu className="h-4 w-4" />
              </button>
              <Link href="/" className="lg:hidden">
                <OmniPulseMark className="h-7 w-7" />
              </Link>
              <div className="text-sm font-medium text-[#9ca0ad]">
                {activeNav?.label || "OmniPulse"}
              </div>
            </div>

            <div className="flex items-center gap-2">
              {isAdmin && adminUser && (
                <Link
                  href="/analytics"
                  className="liquid-glass-pill hidden sm:inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs text-[#ededf0]"
                >
                  <span className="h-1.5 w-1.5 rounded-full bg-[#4cc38a]" />
                  <span className="font-mono">{adminUser}</span>
                </Link>
              )}
              <AnimatePresence>
                {toast && (
                  <motion.span
                    initial={{ opacity: 0, y: -4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.18 }}
                    className="liquid-glass-pill hidden md:inline-flex items-center rounded-lg px-3 py-1.5 text-xs text-[#ededf0]"
                  >
                    {toast}
                  </motion.span>
                )}
              </AnimatePresence>

              <motion.button
                type="button"
                whileTap={{ scale: 0.97 }}
                onClick={handleLiveSync}
                disabled={syncing}
                className="liquid-glass-pill inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-medium text-[#ededf0] transition-colors disabled:opacity-50"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 text-[#9ca0ad] ${syncing ? "animate-spin" : ""}`}
                />
                <span className="hidden sm:inline">
                  {syncing ? "Syncing" : "Sync"}
                </span>
              </motion.button>

              <Link
                href="/downloads"
                className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#f4f4f6] px-3 text-xs font-medium text-[#0b0c10] transition-colors hover:bg-white"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Saves</span>
              </Link>
            </div>
          </header>

          <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-6 pb-24 sm:px-6 lg:px-8 lg:pb-8">
            {children}
          </main>
        </div>

        {/* Mobile Floating Liquid Glass Dock */}
        <nav
          aria-label="Mobile bottom navigation"
          className={`liquid-glass-elevated fixed inset-x-3 bottom-3 z-40 grid rounded-2xl p-1 lg:hidden ${
            isAdmin ? "grid-cols-5" : "grid-cols-4"
          }`}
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
                className={`relative flex flex-col items-center justify-center gap-0.5 rounded-xl py-2 text-[11px] transition-colors ${
                  active ? "font-medium text-white" : "text-[#9ca0ad]"
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="mobile-tab-active"
                    transition={{ type: "spring", visualDuration: 0.28, bounce: 0.12 }}
                    className="liquid-glass-pill absolute inset-0 rounded-xl"
                    aria-hidden="true"
                  />
                )}
                <Icon className="relative z-10 h-4 w-4" />
                <span className="relative z-10">{item.shortLabel}</span>
              </Link>
            );
          })}
        </nav>
      </div>
    </MotionConfig>
  );
}
