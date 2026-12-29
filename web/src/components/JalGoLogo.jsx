import React from "react";

export function JalGoLogo({ size = 34, showTagline = false, light = false }) {
  return (
    <div className="inline-flex items-center gap-2.5 select-none">
      <svg
        width={size}
        height={size}
        viewBox="0 0 64 64"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="shrink-0 drop-shadow-sm"
      >
        <defs>
          <linearGradient id="jgLogoGrad" x1="12" y1="6" x2="52" y2="58" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#38BDF8" />
            <stop offset="52%" stopColor="#1677FF" />
            <stop offset="100%" stopColor="#082E59" />
          </linearGradient>
        </defs>
        <rect width="64" height="64" rx="16" fill={light ? "rgba(255,255,255,0.14)" : "#082E59"} />
        <path
          d="M32 10C32 10 14 29.5 14 40.5C14 50.165 22.059 56 32 56C41.941 56 50 50.165 50 40.5C50 29.5 32 10 32 10Z"
          fill="url(#jgLogoGrad)"
        />
        <path d="M24 39.5C24 44.5 27.6 48 32.2 48" stroke="#E0F2FE" strokeWidth="3.2" strokeLinecap="round" />
        <path
          d="M29 31L36 37L29 43"
          stroke="#FFFFFF"
          strokeWidth="2.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      <div className="leading-tight">
        <span
          className={`block font-bold tracking-tight text-lg ${
            light ? "text-white" : "text-[#082E59] dark:text-white"
          }`}
        >
          Jal<span className="text-[#1677FF] dark:text-[#38BDF8]">Go</span>
        </span>
        {showTagline && (
          <span
            className={`block text-[10px] font-medium tracking-wide ${
              light ? "text-sky-200/90" : "text-slate-500 dark:text-slate-400"
            }`}
          >
            Water Delivered. Business Connected.
          </span>
        )}
      </div>
    </div>
  );
}
