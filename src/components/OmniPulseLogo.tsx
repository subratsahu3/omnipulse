import React from "react";

export function OmniPulseMark({
  className = "h-9 w-9",
}: {
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient
          id="omnipulse-ring"
          x1="6"
          y1="6"
          x2="58"
          y2="58"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#f43f5e" />
          <stop offset="52%" stopColor="#ec4899" />
          <stop offset="100%" stopColor="#6366f1" />
        </linearGradient>
        <linearGradient
          id="omnipulse-play"
          x1="22"
          y1="20"
          x2="46"
          y2="44"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="100%" stopColor="#fce7f3" />
        </linearGradient>
      </defs>
      <rect x="2" y="2" width="60" height="60" rx="16" fill="#0d0e14" />
      <rect
        x="3.5"
        y="3.5"
        width="57"
        height="57"
        rx="14.5"
        stroke="url(#omnipulse-ring)"
        strokeWidth="3"
      />
      {/* Stream pulse arc */}
      <path
        d="M12 32H17L20.5 22L25 42L28.5 32H30"
        stroke="#fb7185"
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* Crisp Play symbol */}
      <path
        d="M34 21.5C34 20.1 35.55 19.25 36.75 20L50.5 28.5C51.6 29.2 51.6 30.8 50.5 31.5L36.75 40C35.55 40.75 34 39.9 34 38.5V21.5Z"
        fill="url(#omnipulse-play)"
      />
      {/* Live beacon dot */}
      <circle cx="49.5" cy="14.5" r="3.2" fill="#34d399" />
    </svg>
  );
}

export function OmniPulseLogo({
  compact = false,
}: {
  compact?: boolean;
}) {
  return (
    <div className="flex items-center gap-2.5">
      <OmniPulseMark className={compact ? "h-8 w-8 shrink-0" : "h-9 w-9 shrink-0"} />
      <div className="min-w-0">
        <div className="flex items-center gap-1.5">
          <span className="bg-gradient-to-r from-white via-zinc-100 to-rose-200 bg-clip-text text-base font-bold tracking-tight text-transparent">
            OmniPulse
          </span>
        </div>
        {!compact && (
          <div className="truncate text-[10px] font-medium tracking-wide text-zinc-400">
            Ad-Free Video · Shorts · Reels
          </div>
        )}
      </div>
    </div>
  );
}
