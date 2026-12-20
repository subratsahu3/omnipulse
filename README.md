<div align="center">
  <img src="./public/icon.svg" alt="OmniPulse Logo" width="88" height="88" />
  <h1>OmniPulse</h1>
  <p><strong>Ad-Free Social Video Hub, Free Open-Source Global YouTube Search &amp; Standalone Android MovieBox-TUI App</strong></p>
  <p>
    <a href="https://subratsahu3.github.io/omnipulse/"><strong>Live GitHub Page</strong></a> ·
    <a href="https://github.com/subratsahu3/omnipulse/releases/latest"><strong>Download Android APK (v1.3.0)</strong></a>
  </p>
</div>

---

## Highlights

- **Apple Liquid Glass UI & Cinema Player**: Frosted obsidian surfaces (`motion/react` spring transitions), custom video player HUD (timeline scrub, `-10s`/`+10s`, playback speed `0.75x–2x`, PiP, Fullscreen, Theater wide toggle), and a 1-click **Download & Formats** dock directly on the player (`Best MP4`, `720p`, `480p`, `MP3 320k`, `M4A`, and HLS `.m3u8` remuxing via `ffmpeg`).
- **Unified Spotlight Search & Feed**: Single Spotlight bar with `Search` / `Paste URL` / `Follow` modes, federated healthy **Invidious** + Direct Innertube search auto-failover (or optional YouTube Data API v3 / Google OAuth), and separated category + channel filters.
- **Private Administrator & Telegram Visitor Monitor**: Restricted owner-only `/analytics` section gated behind salted `scrypt` authentication (`/connect`), **FingerprintJS** telemetry, and AES-256-GCM encrypted **Private Telegram Bot** visitor lists, watch history digests, and live alerts.
- **YouTube & Music Hub (`/youtube`)**: Combined Video & Music view with OS Media Session controls, no-login YouTube RSS channel subscriptions (`@handle` or URL), Hide Shorts toggle, Favorites, and Watch History.
- **Standalone Android App (`android-tui/`)**: Universal Kotlin/Android (`minSdk 24`–`targetSdk 35`) app with virtual HTTPS embed origin, 3-mode player switcher, player Download button via `DownloadManager`, plus optional M3U TUI mode.

---

## Public Links

- **GitHub Pages Site**: https://subratsahu3.github.io/omnipulse/
- **Android APK Release**: https://github.com/subratsahu3/omnipulse/releases/latest

---

## Run the Web Hub Locally

```bash
npm install
npm run build
npm run start
```

Open `http://localhost:3000` in your browser.
Optional unit tests:

```bash
npm test
```

## Build the Android TUI APK (`android-tui/`)

Requires Android SDK + Gradle + JDK 17+:

```bash
cd android-tui
gradle testDebugUnitTest assembleDebug
```
