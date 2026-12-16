"use client";

import Hls from "hls.js";
import { useEffect, useRef } from "react";

export function HlsVideoPlayer({
  src,
  poster,
  className = "aspect-video w-full bg-black",
  onProgress,
  initialTime = 0,
  autoPlay = false,
}: {
  src: string;
  poster?: string;
  className?: string;
  initialTime?: number;
  autoPlay?: boolean;
  onProgress?: (currentTime: number, duration: number | null) => void;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const lastSavedRef = useRef(0);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !src) return;

    let hls: Hls | null = null;
    const isHls = src.toLowerCase().includes(".m3u8");

    if (isHls && Hls.isSupported()) {
      hls = new Hls({ enableWorker: true });
      hls.loadSource(src);
      hls.attachMedia(video);
    } else {
      video.src = src;
    }

    const onLoaded = () => {
      if (initialTime > 1 && Number.isFinite(video.duration) && initialTime < video.duration - 2) {
        video.currentTime = initialTime;
      }
    };
    video.addEventListener("loadedmetadata", onLoaded);

    return () => {
      video.removeEventListener("loadedmetadata", onLoaded);
      if (hls) {
        hls.destroy();
      }
    };
  }, [src, initialTime]);

  return (
    <video
      ref={videoRef}
      poster={poster}
      controls
      autoPlay={autoPlay}
      playsInline
      onTimeUpdate={(e) => {
        if (!onProgress) return;
        const el = e.currentTarget;
        const now = Date.now();
        if (now - lastSavedRef.current > 4000) {
          lastSavedRef.current = now;
          onProgress(
            el.currentTime,
            Number.isFinite(el.duration) ? el.duration : null,
          );
        }
      }}
      className={className}
    />
  );
}
