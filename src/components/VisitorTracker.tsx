"use client";

import FingerprintJS from "@fingerprintjs/fingerprintjs";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

const FP_SESSION_KEY = "omnipulse_fp_visitor_id";
let cachedVisitorIdPromise: Promise<string> | null = null;
let activeWatchSession: {
  mediaId: string;
  mediaTitle: string;
  platform: string;
} | null = null;

export function setActiveWatchSession(
  watch: { mediaId: string; mediaTitle: string; platform: string } | null,
): void {
  activeWatchSession = watch;
}

export async function getVisitorFingerprintId(): Promise<string> {
  if (typeof window === "undefined") return "server";
  const existing = window.sessionStorage.getItem(FP_SESSION_KEY);
  if (existing) return existing;

  if (!cachedVisitorIdPromise) {
    cachedVisitorIdPromise = FingerprintJS.load()
      .then((fp) => fp.get())
      .then((res) => {
        const id = `fp_${res.visitorId}`;
        try {
          window.sessionStorage.setItem(FP_SESSION_KEY, id);
        } catch {
          // ignore storage quota
        }
        return id;
      })
      .catch(() => {
        let fallback = window.localStorage.getItem("omnipulse_fallback_vid");
        if (!fallback) {
          fallback = `web_${Math.random().toString(36).slice(2, 12)}`;
          try {
            window.localStorage.setItem("omnipulse_fallback_vid", fallback);
          } catch {
            // ignore
          }
        }
        return fallback;
      });
  }
  return cachedVisitorIdPromise;
}

export async function trackVisitorEvent(input: {
  eventType: "visit" | "watch" | "search" | "download" | "apk_download";
  pagePath?: string;
  mediaTitle?: string;
  mediaId?: string;
  platform?: string;
}): Promise<void> {
  if (typeof window === "undefined") return;
  try {
    const visitorId = await getVisitorFingerprintId();
    const screenSize = `${window.screen?.width || 0}x${window.screen?.height || 0}`;
    const timezone =
      Intl.DateTimeFormat().resolvedOptions().timeZone || "Unknown";
    const language = navigator.language || "en";
    const referrer = document.referrer || "";

    await fetch("/api/analytics", {
      method: "POST",
      keepalive: true,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        visitorId,
        eventType: input.eventType,
        pagePath: input.pagePath || window.location.pathname,
        mediaTitle: input.mediaTitle || "",
        mediaId: input.mediaId || "",
        platform: input.platform || "",
        screenSize,
        timezone,
        language,
        referrer,
        sourceHost: window.location.host || "localhost",
      }),
    });
  } catch {
    // Non-blocking analytics beacon
  }
}

export function VisitorTracker() {
  const pathname = usePathname();
  const lastTrackedPathRef = useRef<string>("");

  useEffect(() => {
    if (!pathname) return;
    if (lastTrackedPathRef.current === pathname) return;
    lastTrackedPathRef.current = pathname;
    void trackVisitorEvent({
      eventType: "visit",
      pagePath: pathname,
    });
  }, [pathname]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      if (activeWatchSession) {
        void trackVisitorEvent({
          eventType: "watch",
          mediaId: activeWatchSession.mediaId,
          mediaTitle: activeWatchSession.mediaTitle,
          platform: activeWatchSession.platform,
        });
      }
    }, 60_000);
    return () => window.clearInterval(timer);
  }, []);

  return null;
}
