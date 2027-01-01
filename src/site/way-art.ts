import type { WayName } from '../ways/way';

/**
 * Handcrafted original anime-kinetic mini-illustrations for each effect card (viewBox 96x64).
 * Uses thick dark ink outlines, two-tone cel shading, speed lines, and unique per-way IDs.
 */
export const WAY_ART: Readonly<Record<WayName, string>> = {
  smoke: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 64" fill="none">
    <defs>
      <radialGradient id="wa-smoke-bg" cx="50%" cy="48%" r="55%">
        <stop offset="0%" stop-color="#e2e8f0" stop-opacity="0.34"/>
        <stop offset="100%" stop-color="#0f172a" stop-opacity="0"/>
      </radialGradient>
      <linearGradient id="wa-smoke-plume" x1="20" y1="6" x2="72" y2="48" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stop-color="#f8fafc"/>
        <stop offset="68%" stop-color="#cbd5e1"/>
        <stop offset="100%" stop-color="#64748b"/>
      </linearGradient>
      <linearGradient id="wa-smoke-bark" x1="28" y1="34" x2="68" y2="54" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stop-color="#9a6440"/>
        <stop offset="100%" stop-color="#4e2e1a"/>
      </linearGradient>
    </defs>
    <rect width="96" height="64" fill="url(#wa-smoke-bg)"/>
    <g stroke="#f1f5f9" stroke-opacity="0.35" stroke-width="1.4" stroke-linecap="round">
      <path d="M4 12l16 7M92 10L75 18M6 48l14-6M90 46l-13-6M48 2v9M24 4l7 8M74 5l-7 8"/>
    </g>
    <path d="M22 44c-6.5 0-11.5-4.3-11.5-9.8 0-4.9 3.9-8.9 9.1-9.6 2.1-6.9 8.7-12 16.5-12 5.4 0 10.2 2.4 13.4 6.1 1.6-.6 3.3-1 5.1-1 7.2 0 13.1 4.9 13.6 11.2 4.5 1.3 7.8 5.2 7.8 9.8 0 5.6-4.9 10.3-11.2 10.3H22Z" fill="url(#wa-smoke-plume)" stroke="#090b10" stroke-width="2.6" stroke-linejoin="round"/>
    <path d="M20 38c3.2 2.4 7.7 3.2 12.2 2.2 3.1 3.4 8.5 5 14 4.2 5.5 2.4 13 2.3 18.8-1 4.8 1 9.4-.4 12.6-3.2 1 2.2-.8 5.1-3.8 5.6H22c-3.8 0-6.2-3.5-2-7.8Z" fill="#64748b" fill-opacity="0.42"/>
    <path d="M27 25c2.2-4.2 6.8-6.8 12-6.8 3.6 0 6.8 1.2 9.4 3.2M55 26c3.8-.5 7.4 1.3 9.2 4.2" stroke="#ffffff" stroke-width="2.2" stroke-linecap="round"/>
    <g transform="rotate(-14 48 45)">
      <rect x="26" y="36" width="42" height="16" rx="7" fill="url(#wa-smoke-bark)" stroke="#090b10" stroke-width="2.4"/>
      <path d="M36 40h18M34 45h22M39 49h12" stroke="#361e10" stroke-width="1.6" stroke-linecap="round"/>
      <ellipse cx="64" cy="44" rx="6" ry="8" fill="#dfb689" stroke="#090b10" stroke-width="2.2"/>
      <ellipse cx="64" cy="44" rx="2.8" ry="4" fill="none" stroke="#8a5b38" stroke-width="1.4"/>
      <circle cx="64" cy="44" r="1.1" fill="#5b3820"/>
    </g>
    <circle cx="14" cy="22" r="2.2" fill="#f8fafc" stroke="#090b10" stroke-width="1.3"/>
    <circle cx="84" cy="25" r="2.6" fill="#f8fafc" stroke="#090b10" stroke-width="1.3"/>
  </svg>`,

  crows: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 64" fill="none">
    <defs>
      <radialGradient id="wa-crows-sky" cx="50%" cy="46%" r="52%">
        <stop offset="0%" stop-color="#ff3b5c" stop-opacity="0.58"/>
        <stop offset="55%" stop-color="#9f1239" stop-opacity="0.28"/>
        <stop offset="100%" stop-color="#090b10" stop-opacity="0"/>
      </radialGradient>
      <pattern id="wa-crows-dots" width="6" height="6" patternUnits="userSpaceOnUse">
        <circle cx="2" cy="2" r="1" fill="#090b10" fill-opacity="0.32"/>
      </pattern>
    </defs>
    <rect width="96" height="64" fill="url(#wa-crows-sky)"/>
    <circle cx="48" cy="30" r="22" fill="#e11d48" stroke="#090b10" stroke-width="2.4"/>
    <circle cx="48" cy="30" r="21" fill="url(#wa-crows-dots)"/>
    <path d="M29 40c6 7 14 11 23 11 10 0 18-7 18-17 0-8-4-15-10-19-4 14-16 24-31 25Z" fill="#881337" fill-opacity="0.65"/>
    <g stroke="#fda4af" stroke-opacity="0.45" stroke-width="1.4" stroke-linecap="round">
      <path d="M4 50L34 38M92 14L66 25M8 14l18 8"/>
    </g>
    <path d="M23 36c6.5-9.5 15.5-12 22-4.5 4.2-9 13.8-11.5 23-5.8-8.2 2-13.4 6.6-17.8 14-5.2-3-9.8-3.4-13.8-.8-3.5-2.6-7.8-3.6-13.4-2.9Z" fill="#090b10" stroke="#ff6b81" stroke-width="1.2" stroke-linejoin="round"/>
    <path d="M9 22c4.4-5.6 10.2-6.6 14.5-1.6 2.8-5.4 9.2-6.8 14.8-2.4-5.4 1-8.8 3.8-11.8 8.2-3.4-1.8-6.6-2-9.2-.4-2.4-1.8-5-2.7-8.3-3.8Z" fill="#090b10"/>
    <path d="M58 14c3.6-4.4 8.2-5 11.8-1.2 2.2-4.2 7.2-5 11.8-1.8-4.2.8-6.8 2.8-9.2 6.4-2.6-1.4-5.2-1.6-7.4-.3-2-1.6-4.1-2.3-7-3.1Z" fill="#090b10"/>
    <path d="M18 52c3.5-1.4 6.4-.8 8.8 1.2-3.5 1.2-6.4.8-8.8-1.2ZM72 48c3.6-1.5 6.8-.9 9.5 1.3-3.6 1.2-6.8.8-9.5-1.3ZM44 55c2.8-1.1 5.2-.6 7.2 1-2.8 1-5.2.6-7.2-1Z" fill="#090b10"/>
  </svg>`,

  spiral: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 64" fill="none">
    <defs>
      <radialGradient id="wa-spiral-bg" cx="50%" cy="50%" r="54%">
        <stop offset="0%" stop-color="#e9d5ff" stop-opacity="0.72"/>
        <stop offset="42%" stop-color="#7c3aed" stop-opacity="0.42"/>
        <stop offset="100%" stop-color="#090b10" stop-opacity="0"/>
      </radialGradient>
    </defs>
    <rect width="96" height="64" fill="url(#wa-spiral-bg)"/>
    <g stroke="#c4b5fd" stroke-opacity="0.38" stroke-width="1.3" stroke-linecap="round">
      <path d="M6 12l24 11M90 10L66 22M8 54l22-11M88 52L66 41"/>
    </g>
    <path d="M48 32c0-4 3.4-7 7.6-7 7.2 0 12.6 6.2 12.6 13.6 0 10.6-9.4 18.6-21 18.6-15.4 0-27.2-11.8-27.2-26.4C20 13.6 34.8 4 52.8 4 65 4 75.5 9.6 81.5 18.4" stroke="#090b10" stroke-width="6.5" stroke-linecap="round"/>
    <path d="M48 32c0-4 3.4-7 7.6-7 7.2 0 12.6 6.2 12.6 13.6 0 10.6-9.4 18.6-21 18.6-15.4 0-27.2-11.8-27.2-26.4C20 13.6 34.8 4 52.8 4 65 4 75.5 9.6 81.5 18.4" stroke="#a78bfa" stroke-width="3.4" stroke-linecap="round"/>
    <path d="M48 32c-.3 3.4-3.2 5.8-6.6 5.6-5.6-.3-9.6-5.2-9.2-11.2.6-8.6 8.2-15 17.4-14.4 12.2.8 21.4 11 20.6 23.2" stroke="#f5f3ff" stroke-width="2.2" stroke-linecap="round" stroke-opacity="0.9"/>
    <circle cx="48" cy="32" r="7.5" fill="#090b10" stroke="#e9d5ff" stroke-width="2"/>
    <circle cx="48" cy="32" r="3.2" fill="#7c3aed"/>
    <circle cx="46.5" cy="30.5" r="1.2" fill="#f5f3ff"/>
  </svg>`,

  fire: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 64" fill="none">
    <defs>
      <radialGradient id="wa-fire-bg" cx="50%" cy="62%" r="54%">
        <stop offset="0%" stop-color="#ff6b2b" stop-opacity="0.58"/>
        <stop offset="65%" stop-color="#b91c1c" stop-opacity="0.22"/>
        <stop offset="100%" stop-color="#090b10" stop-opacity="0"/>
      </radialGradient>
      <linearGradient id="wa-fire-outer" x1="48" y1="5" x2="48" y2="58" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stop-color="#fde047"/>
        <stop offset="42%" stop-color="#ff6b2b"/>
        <stop offset="100%" stop-color="#991b1b"/>
      </linearGradient>
    </defs>
    <rect width="96" height="64" fill="url(#wa-fire-bg)"/>
    <g stroke="#fdba74" stroke-opacity="0.45" stroke-width="1.4" stroke-linecap="round">
      <path d="M16 56l10-12M80 56L70 44M20 14l9 10M78 16l-9 9"/>
    </g>
    <path d="M51 5c1.8 10-6.2 15-9.8 21.6-1.4-3.2-3-5.6-4.5-7.6-5.8 5.4-10.2 13-10.2 21.2 0 11.4 9.8 18.8 22 18.8s22-7.4 22-18.8c0-10.4-7.6-17.2-12-22.8-.6 3.6-1.8 6-3.6 7.4C58.2 18 56.6 10.6 51 5Z" fill="url(#wa-fire-outer)" stroke="#090b10" stroke-width="2.6" stroke-linejoin="round"/>
    <path d="M48 22c2 6.2-3 9.8-5.4 14.2-1-1.8-1.9-3.4-2.8-4.6-3.4 3.4-5.4 7.4-5.4 11.8 0 6.8 6.1 11.6 13.6 11.6s13.6-4.8 13.6-11.6c0-6.8-5.2-11.4-8.2-15.8-.7 2.4-1.8 3.8-3 4.6-.5-3.8-.8-7-2.4-10.2Z" fill="#ffd166" stroke="#090b10" stroke-width="1.8" stroke-linejoin="round"/>
    <ellipse cx="48" cy="48.5" rx="6" ry="7.2" fill="#fffbeb"/>
    <polygon points="24,14 27,20 21,19" fill="#fde047" stroke="#090b10" stroke-width="1.2"/>
    <polygon points="75,18 78,24 72,22" fill="#fb923c" stroke="#090b10" stroke-width="1.2"/>
    <circle cx="66" cy="9" r="2.2" fill="#fde047" stroke="#090b10" stroke-width="1.1"/>
  </svg>`,

  sand: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 64" fill="none">
    <defs>
      <radialGradient id="wa-sand-bg" cx="50%" cy="56%" r="54%">
        <stop offset="0%" stop-color="#facc15" stop-opacity="0.42"/>
        <stop offset="100%" stop-color="#090b10" stop-opacity="0"/>
      </radialGradient>
      <linearGradient id="wa-sand-wave" x1="12" y1="20" x2="84" y2="56" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stop-color="#fef08a"/>
        <stop offset="52%" stop-color="#eab308"/>
        <stop offset="100%" stop-color="#92400e"/>
      </linearGradient>
    </defs>
    <rect width="96" height="64" fill="url(#wa-sand-bg)"/>
    <g stroke="#fde68a" stroke-opacity="0.4" stroke-width="1.5" stroke-linecap="round">
      <path d="M6 26l22-5M10 16l28-4M68 10l22-4"/>
    </g>
    <path d="M8 54C18 32 34 18 54 18c11 0 19 4.5 26 11-11-4.2-22.5-2.6-32 4 12.5-1.2 24 2.8 32 11.2-13.5-4.4-26.5-2.4-37.2 9.8H8Z" fill="url(#wa-sand-wave)" stroke="#090b10" stroke-width="2.6" stroke-linejoin="round"/>
    <path d="M16 44c11-11.5 26-16.8 41-14.2" stroke="#fef9c3" stroke-width="2.2" stroke-linecap="round"/>
    <path d="M26 52c10-6 21-8.5 33-7" stroke="#78350f" stroke-opacity="0.45" stroke-width="1.8" stroke-linecap="round"/>
    <g fill="#fde047" stroke="#090b10" stroke-width="1.2">
      <polygon points="62,14 67,16 64,20"/>
      <polygon points="76,18 81,20 77,24"/>
      <polygon points="84,30 89,33 85,37"/>
      <circle cx="52" cy="11" r="2.2"/>
      <circle cx="71" cy="10" r="1.8"/>
      <circle cx="88" cy="22" r="1.8"/>
    </g>
  </svg>`,

  lightning: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 64" fill="none">
    <defs>
      <radialGradient id="wa-bolt-bg" cx="50%" cy="50%" r="54%">
        <stop offset="0%" stop-color="#38bdf8" stop-opacity="0.6"/>
        <stop offset="58%" stop-color="#0284c7" stop-opacity="0.22"/>
        <stop offset="100%" stop-color="#090b10" stop-opacity="0"/>
      </radialGradient>
      <linearGradient id="wa-bolt-fill" x1="28" y1="6" x2="68" y2="58" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stop-color="#ffffff"/>
        <stop offset="48%" stop-color="#7dd3fc"/>
        <stop offset="100%" stop-color="#0284c7"/>
      </linearGradient>
    </defs>
    <rect width="96" height="64" fill="url(#wa-bolt-bg)"/>
    <circle cx="48" cy="32" r="21" stroke="#38bdf8" stroke-opacity="0.45" stroke-width="1.6" stroke-dasharray="6 4"/>
    <path d="M56 4 24 36h20L36 60l36-34H51L56 4Z" fill="url(#wa-bolt-fill)" stroke="#090b10" stroke-width="2.8" stroke-linejoin="round"/>
    <path d="M52 12 34 32h14l-5 16" stroke="#ffffff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
    <g stroke="#bae6fd" stroke-width="2" stroke-linecap="round">
      <path d="M12 20l10 4M18 14l4 8M74 16l10-5M76 44l10 4M16 48l10-4"/>
    </g>
  </svg>`,

  water: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 64" fill="none">
    <defs>
      <radialGradient id="wa-water-bg" cx="50%" cy="56%" r="54%">
        <stop offset="0%" stop-color="#22d3ee" stop-opacity="0.48"/>
        <stop offset="100%" stop-color="#090b10" stop-opacity="0"/>
      </radialGradient>
      <linearGradient id="wa-water-wave" x1="16" y1="12" x2="78" y2="54" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stop-color="#a5f3fc"/>
        <stop offset="48%" stop-color="#06b6d4"/>
        <stop offset="100%" stop-color="#155e75"/>
      </linearGradient>
    </defs>
    <rect width="96" height="64" fill="url(#wa-water-bg)"/>
    <g stroke="#a5f3fc" stroke-opacity="0.38" stroke-width="1.4" stroke-linecap="round">
      <path d="M8 22l12-8M74 10l12 8"/>
    </g>
    <path d="M10 54C10 30 26 12 48 12c14 0 24.5 6.8 29 17.5-6.2-6-13.8-7.6-20.4-4.6-8 3.6-10.2 13-4.8 19.4 6.4-2 13.8-.4 19.6 4.4 5-1.8 10.2-1.2 14.6 1.6V54H10Z" fill="url(#wa-water-wave)" stroke="#090b10" stroke-width="2.6" stroke-linejoin="round"/>
    <path d="M22 36c4.6-10.2 14.8-16 26-14.8 6.8.7 12.8 3.6 16.8 7.8" stroke="#ecfeff" stroke-width="2.6" stroke-linecap="round"/>
    <path d="M36 50c8-2.2 17-1.4 26 1.6" stroke="#ecfeff" stroke-opacity="0.65" stroke-width="1.8" stroke-linecap="round"/>
    <path d="M72 18c4 0 7.2 2.4 7.2 5.4-2.8-1.4-5.4-1.4-7.2 0-1.6-2-.8-4.2 0-5.4Z" fill="#ecfeff" stroke="#090b10" stroke-width="1.4"/>
    <circle cx="82" cy="30" r="2.6" fill="#67e8f9" stroke="#090b10" stroke-width="1.4"/>
    <circle cx="24" cy="18" r="2.2" fill="#cffafe" stroke="#090b10" stroke-width="1.3"/>
  </svg>`,
};
