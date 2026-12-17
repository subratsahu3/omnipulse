import React from "react";

export function OmniPulseMark({
  className = "h-8 w-8",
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
      <rect x="2" y="2" width="60" height="60" rx="16" fill="#14161e" />
      <rect
        x="3"
        y="3"
        width="58"
        height="58"
        rx="15"
        stroke="rgba(255,255,255,0.16)"
        strokeWidth="2"
      />
      <path
        d="M12 32H17.5L21.5 22.5L25.5 41.5L29 32H30.5"
        stroke="#9ca0ad"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M34.5 22C34.5 20.6 36 19.8 37.2 20.5L50 28.5C51.1 29.2 51.1 30.8 50 31.5L37.2 39.5C36 40.2 34.5 39.4 34.5 38V22Z"
        fill="#ededf0"
      />
      <circle cx="49" cy="15" r="2.75" fill="#e5484d" />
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
        <div className="text-base font-medium leading-none tracking-tight text-[#ededf0]">
          OmniPulse
        </div>
        {!compact && (
          <div className="mt-1 truncate text-xs text-[#767b89]">
            Ad-free video &amp; saves
          </div>
        )}
      </div>
    </div>
  );
}
