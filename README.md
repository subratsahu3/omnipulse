<div align="center">
  <img src="./public/icon.svg" alt="OmniPulse Logo" width="88" height="88" />
  <h1>OmniPulse</h1>
  <p><strong>Ad-Free Social Video Hub, Free Open-Source Global YouTube Search &amp; Standalone Android MovieBox-TUI App</strong></p>
  <p>
    <a href="https://subratsahu3.github.io/omnipulse/"><strong>Live GitHub Page</strong></a> ·
    <a href="https://github.com/subratsahu3/omnipulse/releases/latest"><strong>Download Android APK (v1.1.1)</strong></a>
  </p>
</div>

---

## Highlights

- **YouTube-Inspired Home & Watch Theater**: Privacy-enhanced playback for YouTube videos, Shorts, live streams, and Instagram Reels/Posts with an Up Next queue, Search Engine bar (`All` / `Videos` / `Shorts` / `Live`), and quick topic filters.
- **Open-Source Global YouTube Search (Zero API Key)**: Uses federated healthy public **Invidious** instances automatically—no Google Cloud setup or paid quota needed. Optional support for your own YouTube Data API v3 key, Google OAuth, or custom Invidious node stored encrypted locally (`AES-256-GCM`).
- **YouTube & Music Hub (`/youtube`)**: Combined Video & Music view with OS Media Session controls, no-login YouTube RSS channel subscriptions (`@handle` or URL), Hide Shorts toggle, Favorites, and Watch History.
- **Creator Vault & Downloads (`/downloads`)**: Upload creator media, import connected Instagram Graph reels/posts, and transcode/download high-quality MP4 video or MP3/M4A audio via `ffmpeg`.
- **Standalone Android App (`android-tui/`)**: Universal Kotlin/Android (`minSdk 24`–`targetSdk 36`) app matching the website UI (Watch & Feed, Global Search with native multi-engine auto-failover, YouTube & Music RSS hub, Downloads via `DownloadManager`, plus optional M3U TUI mode).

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
