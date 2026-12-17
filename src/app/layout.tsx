import type { Metadata, Viewport } from "next";
import { AppShell } from "@/components/AppShell";
import "./globals.css";

export const metadata: Metadata = {
  title: "OmniPulse — Ad-Free Video, Shorts & Social Hub",
  description:
    "Unified ad-free media hub and search engine for YouTube, Shorts, Instagram Reels, and Creator Downloads.",
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "OmniPulse",
  },
  icons: {
    icon: [{ url: "/icon.svg", type: "image/svg+xml" }],
    apple: "/icon.svg",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
  viewportFit: "cover",
  themeColor: "#08090c",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="h-full dark antialiased">
      <body className="min-h-full bg-[#08090c] text-[#ededf0] font-sans selection:bg-white/20 selection:text-white">
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
