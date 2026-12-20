"use client";

import Hls from "hls.js";
import {
  Loader2,
  Maximize,
  Minimize,
  Pause,
  PictureInPicture2,
  Play,
  RotateCcw,
  RotateCw,
  Volume2,
  VolumeX,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useCallback, useEffect, useId, useRef, useState } from "react";

function formatClock(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return "0:00";
  const total = Math.floor(sec);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  }
  return `${m}:${String(s).padStart(2, "0")}`;
}

const PLAYBACK_RATES = [0.75, 1, 1.25, 1.5, 2] as const;

export function HlsVideoPlayer({
  src,
  poster,
  className = "aspect-video w-full bg-black",
  onProgress,
  onEnded,
  initialTime = 0,
  autoPlay = false,
}: {
  src: string;
  poster?: string;
  className?: string;
  initialTime?: number;
  autoPlay?: boolean;
  onProgress?: (currentTime: number, duration: number | null) => void;
  onEnded?: () => void;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hlsRef = useRef<Hls | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const hideTimerRef = useRef<number | null>(null);
  const lastSavedRef = useRef(0);
  const scrubId = useId();

  const [playing, setPlaying] = useState(autoPlay);
  const [buffering, setBuffering] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [bufferedEnd, setBufferedEnd] = useState(0);
  const [muted, setMuted] = useState(false);
  const [volume, setVolume] = useState(1);
  const [rate, setRate] = useState<number>(1);
  const [showRates, setShowRates] = useState(false);
  const [hlsLevels, setHlsLevels] = useState<Array<{ index: number; label: string }>>([]);
  const [activeLevel, setActiveLevel] = useState<number>(-1);
  const [showQualities, setShowQualities] = useState(false);
  const [controlsVisible, setControlsVisible] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [scrubbing, setScrubbing] = useState(false);
  const [playbackError, setPlaybackError] = useState<string | null>(null);

  const scheduleHide = useCallback(() => {
    if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
    setControlsVisible(true);
    hideTimerRef.current = window.setTimeout(() => {
      const v = videoRef.current;
      if (v && !v.paused && !scrubbing) {
        setControlsVisible(false);
        setShowRates(false);
        setShowQualities(false);
      }
    }, 2600);
  }, [scrubbing]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !src) return;

    let hls: Hls | null = null;
    const isHls = src.toLowerCase().includes(".m3u8");
    setPlaybackError(null);
    setBuffering(true);
    setHlsLevels([]);
    setActiveLevel(-1);

    if (isHls && Hls.isSupported()) {
      hls = new Hls({ enableWorker: true });
      hlsRef.current = hls;
      hls.loadSource(src);
      hls.attachMedia(video);
      hls.on(Hls.Events.MANIFEST_PARSED, (_evt, data) => {
        const levels = (data.levels || []).map((lvl, idx) => ({
          index: idx,
          label: lvl.height ? `${lvl.height}p` : `L${idx + 1}`,
        }));
        setHlsLevels(levels);
      });
      hls.on(Hls.Events.ERROR, (_evt, data) => {
        if (data.fatal) {
          setPlaybackError("Stream failed to load");
          setBuffering(false);
        }
      });
    } else {
      hlsRef.current = null;
      video.src = src;
    }

    const onLoaded = () => {
      setBuffering(false);
      if (Number.isFinite(video.duration)) setDuration(video.duration);
      if (
        initialTime > 1 &&
        Number.isFinite(video.duration) &&
        initialTime < video.duration - 2
      ) {
        video.currentTime = initialTime;
      }
      if (autoPlay) {
        void video.play().catch(() => {
          setPlaying(false);
        });
      }
    };

    const onPlay = () => {
      setPlaying(true);
      setBuffering(false);
      scheduleHide();
    };
    const onPause = () => {
      setPlaying(false);
      setControlsVisible(true);
    };
    const onWaiting = () => setBuffering(true);
    const onCanPlay = () => setBuffering(false);
    const onError = () => {
      setBuffering(false);
      setPlaybackError("Unable to decode media stream");
    };
    const onProgressBuf = () => {
      if (video.buffered.length > 0) {
        setBufferedEnd(video.buffered.end(video.buffered.length - 1));
      }
    };

    video.addEventListener("loadedmetadata", onLoaded);
    video.addEventListener("play", onPlay);
    video.addEventListener("pause", onPause);
    video.addEventListener("waiting", onWaiting);
    video.addEventListener("canplay", onCanPlay);
    video.addEventListener("error", onError);
    video.addEventListener("progress", onProgressBuf);

    return () => {
      video.removeEventListener("loadedmetadata", onLoaded);
      video.removeEventListener("play", onPlay);
      video.removeEventListener("pause", onPause);
      video.removeEventListener("waiting", onWaiting);
      video.removeEventListener("canplay", onCanPlay);
      video.removeEventListener("error", onError);
      video.removeEventListener("progress", onProgressBuf);
      hlsRef.current = null;
      if (hls) hls.destroy();
    };
  }, [src, initialTime, autoPlay, scheduleHide]);

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, []);

  const togglePlay = useCallback(() => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) {
      void v.play().catch(() => {});
    } else {
      v.pause();
    }
    scheduleHide();
  }, [scheduleHide]);

  const skipBy = useCallback(
    (delta: number) => {
      const v = videoRef.current;
      if (!v) return;
      const maxDur = Number.isFinite(v.duration) ? v.duration : v.currentTime + delta;
      v.currentTime = Math.max(0, Math.min(maxDur, v.currentTime + delta));
      setCurrentTime(v.currentTime);
      scheduleHide();
    },
    [scheduleHide],
  );

  const toggleMute = useCallback(() => {
    const v = videoRef.current;
    if (!v) return;
    v.muted = !v.muted;
    setMuted(v.muted);
    scheduleHide();
  }, [scheduleHide]);

  const toggleFullscreen = useCallback(() => {
    const el = containerRef.current;
    if (!el) return;
    if (!document.fullscreenElement) {
      void el.requestFullscreen?.().catch(() => {});
    } else {
      void document.exitFullscreen?.().catch(() => {});
    }
    scheduleHide();
  }, [scheduleHide]);

  const togglePiP = useCallback(async () => {
    const v = videoRef.current;
    if (!v || !document.pictureInPictureEnabled) return;
    try {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
      } else {
        await v.requestPictureInPicture();
      }
    } catch {
      // ignore PiP unavailable errors
    }
  }, []);

  const seekFromClientX = useCallback((clientX: number) => {
    const track = trackRef.current;
    const v = videoRef.current;
    if (!track || !v || !Number.isFinite(v.duration) || v.duration <= 0) return;
    const rect = track.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    v.currentTime = ratio * v.duration;
    setCurrentTime(v.currentTime);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      if (!containerRef.current) return;
      if (e.key === " " || e.key.toLowerCase() === "k") {
        e.preventDefault();
        togglePlay();
      } else if (e.key === "ArrowLeft" || e.key.toLowerCase() === "j") {
        e.preventDefault();
        skipBy(-10);
      } else if (e.key === "ArrowRight" || e.key.toLowerCase() === "l") {
        e.preventDefault();
        skipBy(10);
      } else if (e.key.toLowerCase() === "m") {
        e.preventDefault();
        toggleMute();
      } else if (e.key.toLowerCase() === "f") {
        e.preventDefault();
        toggleFullscreen();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [togglePlay, skipBy, toggleMute, toggleFullscreen]);

  const progressPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;
  const bufferedPct = duration > 0 ? Math.min(100, (bufferedEnd / duration) * 100) : 0;

  return (
    <div
      ref={containerRef}
      onMouseMove={scheduleHide}
      onMouseLeave={() => {
        if (playing && !scrubbing) {
          setControlsVisible(false);
          setShowRates(false);
        }
      }}
      onTouchStart={scheduleHide}
      className={`group relative overflow-hidden bg-black select-none ${className}`}
    >
      <video
        ref={videoRef}
        poster={poster}
        playsInline
        onClick={togglePlay}
        onDoubleClick={toggleFullscreen}
        onEnded={() => {
          setPlaying(false);
          setControlsVisible(true);
          if (onEnded) onEnded();
        }}
        onTimeUpdate={(e) => {
          const el = e.currentTarget;
          setCurrentTime(el.currentTime);
          if (Number.isFinite(el.duration)) setDuration(el.duration);
          if (!onProgress) return;
          const now = Date.now();
          if (now - lastSavedRef.current > 4000) {
            lastSavedRef.current = now;
            onProgress(
              el.currentTime,
              Number.isFinite(el.duration) ? el.duration : null,
            );
          }
        }}
        className="h-full w-full cursor-pointer object-contain"
      />

      {/* Buffering or Error Center Overlay */}
      <AnimatePresence>
        {(buffering || playbackError || !playing) && (
          <motion.div
            initial={{ opacity: 0, scale: 0.92 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.92 }}
            transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
            className="pointer-events-none absolute inset-0 flex items-center justify-center"
          >
            {playbackError ? (
              <div className="liquid-glass-elevated pointer-events-auto rounded-2xl px-4 py-3 text-center text-xs text-[#ededf0]">
                {playbackError}
              </div>
            ) : buffering ? (
              <div className="liquid-glass-elevated flex h-12 w-12 items-center justify-center rounded-full">
                <Loader2 className="h-5 w-5 animate-spin text-white" />
              </div>
            ) : !playing ? (
              <button
                type="button"
                onClick={togglePlay}
                aria-label="Play video"
                className="liquid-glass-elevated pointer-events-auto flex h-14 w-14 items-center justify-center rounded-full text-white transition-transform duration-150 active:scale-95"
              >
                <Play className="ml-0.5 h-6 w-6 fill-white" />
              </button>
            ) : null}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Apple Liquid Glass Floating Control HUD */}
      <AnimatePresence>
        {(controlsVisible || !playing) && (
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8 }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            className="absolute inset-x-3 bottom-3 z-20 rounded-2xl liquid-glass-elevated px-3.5 py-2.5"
          >
            {/* Interactive Scrub Bar */}
            <div
              ref={trackRef}
              role="slider"
              tabIndex={0}
              aria-label="Seek timeline"
              aria-valuemin={0}
              aria-valuemax={Math.round(duration || 0)}
              aria-valuenow={Math.round(currentTime)}
              id={scrubId}
              onPointerDown={(e) => {
                setScrubbing(true);
                seekFromClientX(e.clientX);
                e.currentTarget.setPointerCapture(e.pointerId);
              }}
              onPointerMove={(e) => {
                if (scrubbing) seekFromClientX(e.clientX);
              }}
              onPointerUp={() => {
                setScrubbing(false);
                scheduleHide();
              }}
              className="group/track relative mb-2 flex h-4 cursor-pointer items-center"
            >
              <div className="relative h-1 w-full overflow-hidden rounded-full bg-white/15 transition-[height] duration-150 group-hover/track:h-1.5">
                <div
                  className="absolute inset-y-0 left-0 rounded-full bg-white/25"
                  style={{ width: `${bufferedPct}%` }}
                />
                <div
                  className="absolute inset-y-0 left-0 rounded-full bg-[#ededf0]"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
              <div
                className="pointer-events-none absolute h-3 w-3 -translate-x-1/2 rounded-full bg-white opacity-0 shadow-sm transition-opacity duration-150 group-hover/track:opacity-100"
                style={{ left: `${progressPct}%` }}
              />
            </div>

            {/* Bottom Controls Row */}
            <div className="flex items-center justify-between gap-2 text-xs text-[#ededf0]">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={togglePlay}
                  aria-label={playing ? "Pause" : "Play"}
                  className="flex h-8 w-8 items-center justify-center rounded-lg hover:bg-white/10 active:scale-95 transition-all"
                >
                  {playing ? (
                    <Pause className="h-4 w-4 fill-current" />
                  ) : (
                    <Play className="h-4 w-4 fill-current" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => skipBy(-10)}
                  aria-label="Back 10 seconds"
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-[#9ca0ad] hover:bg-white/10 hover:text-white active:scale-95 transition-colors"
                >
                  <RotateCcw className="h-4 w-4" />
                </button>

                <button
                  type="button"
                  onClick={() => skipBy(10)}
                  aria-label="Forward 10 seconds"
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-[#9ca0ad] hover:bg-white/10 hover:text-white active:scale-95 transition-colors"
                >
                  <RotateCw className="h-4 w-4" />
                </button>

                <div className="hidden sm:flex items-center gap-1.5 group/vol">
                  <button
                    type="button"
                    onClick={toggleMute}
                    aria-label={muted ? "Unmute" : "Mute"}
                    className="flex h-8 w-8 items-center justify-center rounded-lg text-[#9ca0ad] hover:bg-white/10 hover:text-white transition-colors"
                  >
                    {muted || volume === 0 ? (
                      <VolumeX className="h-4 w-4" />
                    ) : (
                      <Volume2 className="h-4 w-4" />
                    )}
                  </button>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={muted ? 0 : volume}
                    aria-label="Volume"
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      setVolume(val);
                      if (videoRef.current) {
                        videoRef.current.volume = val;
                        videoRef.current.muted = val === 0;
                        setMuted(val === 0);
                      }
                    }}
                    className="h-1 w-16 cursor-pointer accent-white"
                  />
                </div>

                <span className="ml-1 font-mono text-[11px] tabular-nums text-[#9ca0ad]">
                  {formatClock(currentTime)}
                  <span className="text-[#767b89]"> / {formatClock(duration)}</span>
                </span>
              </div>

              <div className="relative flex items-center gap-1">
                {hlsLevels.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowQualities((v) => !v);
                      setShowRates(false);
                    }}
                    className="h-7 rounded-lg px-2 font-mono text-[11px] tabular-nums text-[#9ca0ad] hover:bg-white/10 hover:text-white transition-colors"
                  >
                    {activeLevel === -1
                      ? "Auto"
                      : hlsLevels.find((l) => l.index === activeLevel)?.label ||
                        "HD"}
                  </button>
                )}

                <AnimatePresence>
                  {showQualities && hlsLevels.length > 0 && (
                    <motion.div
                      initial={{ opacity: 0, y: 6, scale: 0.96 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: 6, scale: 0.96 }}
                      transition={{ duration: 0.15 }}
                      className="liquid-glass-elevated absolute bottom-10 right-24 flex flex-col rounded-xl p-1"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setActiveLevel(-1);
                          if (hlsRef.current) hlsRef.current.currentLevel = -1;
                          setShowQualities(false);
                        }}
                        className={`rounded-lg px-3 py-1 text-left font-mono text-xs transition-colors ${
                          activeLevel === -1
                            ? "bg-white/15 text-white"
                            : "text-[#9ca0ad] hover:bg-white/10 hover:text-white"
                        }`}
                      >
                        Auto
                      </button>
                      {hlsLevels.map((lvl) => (
                        <button
                          key={lvl.index}
                          type="button"
                          onClick={() => {
                            setActiveLevel(lvl.index);
                            if (hlsRef.current) {
                              hlsRef.current.currentLevel = lvl.index;
                            }
                            setShowQualities(false);
                          }}
                          className={`rounded-lg px-3 py-1 text-left font-mono text-xs tabular-nums transition-colors ${
                            activeLevel === lvl.index
                              ? "bg-white/15 text-white"
                              : "text-[#9ca0ad] hover:bg-white/10 hover:text-white"
                          }`}
                        >
                          {lvl.label}
                        </button>
                      ))}
                    </motion.div>
                  )}
                </AnimatePresence>

                <button
                  type="button"
                  onClick={() => {
                    setShowRates((v) => !v);
                    setShowQualities(false);
                  }}
                  className="h-7 rounded-lg px-2 font-mono text-[11px] tabular-nums text-[#9ca0ad] hover:bg-white/10 hover:text-white transition-colors"
                >
                  {rate}x
                </button>

                <AnimatePresence>
                  {showRates && (
                    <motion.div
                      initial={{ opacity: 0, y: 6, scale: 0.96 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: 6, scale: 0.96 }}
                      transition={{ duration: 0.15 }}
                      className="liquid-glass-elevated absolute bottom-10 right-14 flex flex-col rounded-xl p-1"
                    >
                      {PLAYBACK_RATES.map((r) => (
                        <button
                          key={r}
                          type="button"
                          onClick={() => {
                            setRate(r);
                            if (videoRef.current) videoRef.current.playbackRate = r;
                            setShowRates(false);
                          }}
                          className={`rounded-lg px-3 py-1 text-left font-mono text-xs tabular-nums transition-colors ${
                            rate === r
                              ? "bg-white/15 text-white"
                              : "text-[#9ca0ad] hover:bg-white/10 hover:text-white"
                          }`}
                        >
                          {r}x
                        </button>
                      ))}
                    </motion.div>
                  )}
                </AnimatePresence>

                <button
                  type="button"
                  onClick={() => void togglePiP()}
                  aria-label="Picture in picture"
                  className="hidden sm:flex h-8 w-8 items-center justify-center rounded-lg text-[#9ca0ad] hover:bg-white/10 hover:text-white transition-colors"
                >
                  <PictureInPicture2 className="h-4 w-4" />
                </button>

                <button
                  type="button"
                  onClick={toggleFullscreen}
                  aria-label={isFullscreen ? "Exit fullscreen" : "Fullscreen"}
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-[#9ca0ad] hover:bg-white/10 hover:text-white transition-colors"
                >
                  {isFullscreen ? (
                    <Minimize className="h-4 w-4" />
                  ) : (
                    <Maximize className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
