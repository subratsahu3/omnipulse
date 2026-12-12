import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "OmniPulse — Ad-Free Video & Social Hub",
    short_name: "OmniPulse",
    description:
      "Ad-free YouTube, Shorts, Music, Instagram Reels, and Creator Vault downloads.",
    start_url: "/",
    display: "standalone",
    background_color: "#09090b",
    theme_color: "#09090b",
    orientation: "portrait-primary",
    icons: [
      {
        src: "/icon.svg",
        sizes: "any",
        type: "image/svg+xml",
        purpose: "any",
      },
    ],
  };
}
