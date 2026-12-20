import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import {
  decryptToken,
  encryptToken,
  generatePkcePair,
  signOAuthState,
  verifyOAuthState,
} from "../src/lib/crypto";
import { resetDbForTests } from "../src/lib/db";
import {
  extractYtInitialDataVideos,
  mapInvidiousSearchResults,
} from "../src/lib/adapters/youtube";
import { listAccounts } from "../src/lib/services/accounts-service";
import {
  authenticateAdmin,
  clearAdminRateLimitsForTests,
  revokeAdminSession,
  verifyAdminSessionCookie,
} from "../src/lib/services/admin-auth-service";
import {
  clearAnalyticsEvents,
  escapeTelegramHtml,
  exportVisitorCsv,
  formatTelegramVisitorReport,
  getAnalyticsSummary,
  maskClientIp,
  parseUserAgentSummary,
  recordVisitorEvent,
  resolveVisitorRegion,
} from "../src/lib/services/analytics-service";
import {
  getConfigStatus,
  getRuntimeSecret,
  isOpenSourceSearchEnabled,
  setRuntimeSecrets,
} from "../src/lib/services/config-service";
import {
  deleteMediaAsset,
  isFfmpegAvailable,
  isSafePublicHttpUrl,
  listMediaAssets,
  parseInstagramUrl,
  parseYouTubeUrl,
  prepareDownloadFile,
  registerLiveUrl,
  saveUploadedMedia,
} from "../src/lib/services/media-service";
import { parseYouTubeAtomFeed } from "../src/lib/services/youtube-public-service";
import {
  listLibraryState,
  recordWatchProgress,
  toggleFavorite,
} from "../src/lib/services/library-service";
import {
  deleteM3uPlaylist,
  importM3uPlaylist,
  parseM3uPlaylist,
  toggleM3uFavorite,
} from "../src/lib/services/m3u-service";
import { TUI_THEME_LIST } from "../src/lib/tui-themes";

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "omnipulse-live-test-"));
const tempDbPath = path.join(tempDir, "test.db");
const tempVaultDir = path.join(tempDir, "vault");

before(() => {
  process.env.OMNIPULSE_DB_PATH = tempDbPath;
  process.env.OMNIPULSE_VAULT_DIR = tempVaultDir;
  resetDbForTests();
});

after(() => {
  resetDbForTests();
  try {
    fs.rmSync(tempDir, {
      recursive: true,
      force: true,
      maxRetries: 5,
      retryDelay: 50,
    });
  } catch {
    // ignore Windows file lock timing on temp cleanup
  }
});

test("crypto: encrypts/decrypts tokens and rejects tampered OAuth state", () => {
  const token = "ya29.live_oauth_token";
  const enc = encryptToken(token);
  assert.notEqual(enc, token);
  assert.equal(decryptToken(enc), token);

  const pkce = generatePkcePair();
  assert.ok(pkce.codeVerifier.length > 20);
  assert.ok(pkce.codeChallenge.length > 20);

  const state = signOAuthState({
    platform: "youtube",
    nonce: "nonce123",
    codeVerifier: pkce.codeVerifier,
    issuedAt: Date.now(),
  });
  const verified = verifyOAuthState(state);
  assert.equal(verified?.platform, "youtube");
  assert.equal(verified?.codeVerifier, pkce.codeVerifier);

  const tampered = `${state.slice(0, -2)}zz`;
  assert.equal(verifyOAuthState(tampered), null);
});

test("accounts list only youtube and instagram with no fake sandbox connections", () => {
  const accounts = listAccounts();
  assert.equal(accounts.length, 2);
  assert.deepEqual(
    accounts.map((a) => a.platform),
    ["youtube", "instagram"],
  );
  assert.ok(accounts.every((a) => a.status === "disconnected"));
});

test("URL parsers recognize YouTube videos/shorts/live and Instagram reels/posts", () => {
  assert.deepEqual(parseYouTubeUrl("https://youtube.com/shorts/abc123XYZ"), {
    embedId: "abc123XYZ",
    embedType: "short",
  });
  assert.deepEqual(parseYouTubeUrl("https://youtube.com/live/liveStream99"), {
    embedId: "liveStream99",
    embedType: "live",
  });
  assert.deepEqual(parseYouTubeUrl("https://youtu.be/dQw4w9WgXcQ"), {
    embedId: "dQw4w9WgXcQ",
    embedType: "video",
  });
  assert.deepEqual(
    parseYouTubeUrl("https://music.youtube.com/watch?v=aqz-KE-bpKQ"),
    { embedId: "aqz-KE-bpKQ", embedType: "video" },
  );

  assert.deepEqual(
    parseInstagramUrl("https://www.instagram.com/reel/CxYz123AbC/"),
    { embedId: "CxYz123AbC", embedType: "reel" },
  );
  assert.deepEqual(
    parseInstagramUrl("https://www.instagram.com/creator/reel/Reel999/"),
    { embedId: "Reel999", embedType: "reel" },
  );
  assert.deepEqual(
    parseInstagramUrl("https://www.instagram.com/p/PostId456/"),
    { embedId: "PostId456", embedType: "post" },
  );

  assert.equal(isSafePublicHttpUrl("http://127.0.0.1:8080/a.mp4"), false);
  assert.equal(isSafePublicHttpUrl("https://cdn.example.com/a.mp4"), true);
});

test("registerLiveUrl stores YouTube/Instagram embeds and blocks third-party downloads", async () => {
  const seeded = listMediaAssets();
  assert.ok(seeded.length >= 2);

  const igReel = await registerLiveUrl({
    url: "https://www.instagram.com/reel/TestReel999/",
    title: "Live Instagram Reel",
  });
  assert.equal(igReel.platform, "instagram");
  assert.equal(igReel.sourceKind, "instagram_embed");
  assert.equal(igReel.embedId, "TestReel999");
  assert.equal(igReel.downloadAllowed, false);

  await assert.rejects(
    () =>
      prepareDownloadFile({
        asset: igReel,
        format: "original",
        quality: "best",
      }),
    /Direct downloading is only enabled/,
  );

  const ccWebm = await registerLiveUrl({
    url: "https://cdn.example.com/open-cut.webm",
    title: "Open Cut WebM",
    licenseType: "creative-commons",
  });
  assert.equal(ccWebm.downloadAllowed, true);
  const ccPrepared = await prepareDownloadFile({
    asset: ccWebm,
    format: "original",
    quality: "best",
  });
  assert.equal(ccPrepared.downloadName, "open-cut-webm-best.webm");
  assert.equal(ccPrepared.mimeType, "video/webm");
  assert.equal(deleteMediaAsset(ccWebm.id), true);
});

test("uploaded creator media supports best-quality video and MP3/M4A audio downloads", async () => {
  if (!(await isFfmpegAvailable())) return;

  const sampleMp4 = path.join(tempDir, "creator-upload.mp4");
  execFileSync(
    "ffmpeg",
    [
      "-y",
      "-f",
      "lavfi",
      "-i",
      "color=c=black:s=640x360:d=2",
      "-f",
      "lavfi",
      "-i",
      "sine=frequency=440:d=2",
      "-c:v",
      "libx264",
      "-c:a",
      "aac",
      sampleMp4,
    ],
    { stdio: "ignore" },
  );

  const uploaded = await saveUploadedMedia({
    fileName: "creator-upload.mp4",
    buffer: fs.readFileSync(sampleMp4),
    title: "Creator Master Upload",
    description: "Owned creator cut",
    platform: "youtube",
  });
  assert.equal(uploaded.downloadAllowed, true);
  assert.equal(uploaded.sourceKind, "vault_file");

  const best = await prepareDownloadFile({
    asset: uploaded,
    format: "original",
    quality: "best",
  });
  assert.ok(best.filePath && fs.existsSync(best.filePath));

  const mp3 = await prepareDownloadFile({
    asset: uploaded,
    format: "mp3",
    quality: "best",
  });
  assert.ok(mp3.filePath && fs.existsSync(mp3.filePath));
  assert.equal(mp3.mimeType, "audio/mpeg");

  assert.equal(deleteMediaAsset(uploaded.id), true);
});

test("runtime secret vault and YouTube Atom feed parser work cleanly", () => {
  setRuntimeSecrets({ YOUTUBE_API_KEY: "AIzaTestKey123" });
  assert.equal(getRuntimeSecret("YOUTUBE_API_KEY"), "AIzaTestKey123");
  assert.equal(getConfigStatus().YOUTUBE_API_KEY, true);

  setRuntimeSecrets({ YOUTUBE_API_KEY: "" });
  assert.equal(getRuntimeSecret("YOUTUBE_API_KEY"), "");

  const sampleXml = `
    <feed><title>NASA</title>
      <entry>
        <yt:videoId>vid12345</yt:videoId>
        <title>ISS Live Orbit</title>
        <author><name>NASA</name></author>
        <published>2026-12-06T00:00:00Z</published>
        <media:group>
          <media:description>Earth view</media:description>
          <media:thumbnail url="https://i.ytimg.com/vi/vid12345/hqdefault.jpg" />
        </media:group>
      </entry>
    </feed>`;
  const parsed = parseYouTubeAtomFeed(sampleXml);
  assert.equal(parsed.channelTitle, "NASA");
  assert.equal(parsed.entries.length, 1);
  assert.equal(parsed.entries[0].videoId, "vid12345");
});

test("M3U playlist parser, SSRF filter, library history, and 9 TUI themes work", async () => {
  assert.equal(TUI_THEME_LIST.length, 9);

  const sampleM3u = `#EXTM3U
#EXTINF:-1 tvg-id="nasa" group-title="Science",NASA TV Public
https://ntv1.akamaized.net/hls/live/2014075/NASA-NTV1-HLS/master.m3u8
#EXTINF:-1 group-title="Blocked",Local SSRF Stream
http://127.0.0.1:8080/internal.m3u8
`;
  const parsed = parseM3uPlaylist(sampleM3u);
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].name, "NASA TV Public");
  assert.equal(parsed[0].groupTitle, "Science");

  const imported = await importM3uPlaylist({
    name: "Science Live",
    rawText: sampleM3u,
  });
  assert.equal(imported.channels.length, 1);
  const favChannel = toggleM3uFavorite(imported.channels[0].id);
  assert.equal(favChannel?.isFavorite, true);
  assert.equal(deleteM3uPlaylist(imported.playlist.id), true);

  const assets = listMediaAssets();
  const targetId = assets[0].id;
  recordWatchProgress({
    assetId: targetId,
    positionSeconds: 42.5,
    durationSeconds: 300,
  });
  const favEntry = toggleFavorite(targetId);
  assert.equal(favEntry.isFavorite, true);
  const lib = listLibraryState();
  assert.ok(lib.favoriteIds.includes(targetId));
  assert.ok(lib.history.some((h) => h.assetId === targetId && h.positionSeconds === 42.5));
});

test("Open-source global search flag and Invidious result normalization work", () => {
  assert.equal(isOpenSourceSearchEnabled(), true);
  assert.equal(getConfigStatus().OPEN_SOURCE_SEARCH_ENABLED, true);

  setRuntimeSecrets({
    OPEN_SOURCE_SEARCH_ENABLED: "false",
    INVIDIOUS_INSTANCE_URL: "https://invidious.example.org",
  });
  assert.equal(isOpenSourceSearchEnabled(), false);
  assert.equal(getConfigStatus().OPEN_SOURCE_SEARCH_ENABLED, false);
  assert.equal(getConfigStatus().INVIDIOUS_INSTANCE_URL, true);

  setRuntimeSecrets({
    OPEN_SOURCE_SEARCH_ENABLED: "true",
    INVIDIOUS_INSTANCE_URL: "",
  });
  assert.equal(isOpenSourceSearchEnabled(), true);
  assert.equal(getConfigStatus().INVIDIOUS_INSTANCE_URL, false);

  const mapped = mapInvidiousSearchResults(
    [
      {
        type: "channel",
        author: "Skip Channel",
      },
      {
        type: "video",
        videoId: "dQw4w9WgXcQ",
        title: "Open-Source Search Demo",
        author: "Creator Lab",
        description: "Zero API key required",
        published: 1700000000,
        liveNow: true,
        videoThumbnails: [
          { quality: "high", url: "/vi/dQw4w9WgXcQ/hqdefault.jpg" },
        ],
      },
    ],
    "https://invidious.example.org",
  );

  assert.equal(mapped.length, 1);
  assert.equal(mapped[0].videoId, "dQw4w9WgXcQ");
  assert.equal(mapped[0].channelTitle, "Creator Lab");
  assert.equal(mapped[0].isLive, true);
  assert.equal(
    mapped[0].thumbnailUrl,
    "https://invidious.example.org/vi/dQw4w9WgXcQ/hqdefault.jpg",
  );
  assert.equal(mapped[0].publishedAt, new Date(1700000000 * 1000).toISOString());
  assert.equal(mapped[0].url, "https://www.youtube.com/watch?v=dQw4w9WgXcQ");

  const direct = extractYtInitialDataVideos({
    contents: {
      nested: [
        {
          videoRenderer: {
            videoId: "abc12345678",
            title: { runs: [{ text: "Direct Failover Video" }] },
            ownerText: { runs: [{ text: "Failover Channel" }] },
            thumbnail: { thumbnails: [{ url: "//i.ytimg.com/vi/abc12345678/hqdefault.jpg" }] },
          },
        },
        {
          reelItemRenderer: {
            videoId: "xyz98765432",
            headline: { simpleText: "Quick Short" },
          },
        },
      ],
    },
  });
  assert.equal(direct.length, 2);
  assert.equal(direct[0].title, "Direct Failover Video");
  assert.equal(direct[0].thumbnailUrl, "https://i.ytimg.com/vi/abc12345678/hqdefault.jpg");
  assert.equal(direct[1].url, "https://www.youtube.com/shorts/xyz98765432");
});

test("Visitor FingerprintJS telemetry, IP masking, and analytics summary work", () => {
  const ua = parseUserAgentSummary(
    "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/126.0.0.0 Mobile Safari/537.36",
  );
  assert.equal(ua.os, "Android");
  assert.equal(ua.browser, "Chrome");
  assert.equal(ua.deviceType, "Mobile");

  assert.equal(maskClientIp("203.0.113.45"), "203.0.x.x");
  assert.equal(maskClientIp("::1"), "localhost");

  clearAnalyticsEvents();
  recordVisitorEvent({
    visitorId: "fp_testvisitor01",
    eventType: "visit",
    pagePath: "/",
    userAgent:
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/126.0.0.0 Safari/537.36",
    ip: "198.51.100.77",
    timezone: "Asia/Kolkata",
    screenSize: "1920x1080",
    sourceHost: "localhost",
  });
  recordVisitorEvent({
    visitorId: "fp_testvisitor01",
    eventType: "watch",
    pagePath: "/",
    mediaId: "aqz-KE-bpKQ",
    mediaTitle: "Big Buck Bunny 4K",
    platform: "youtube",
    ip: "198.51.100.77",
    sourceHost: "localhost",
  });

  const summary = getAnalyticsSummary();
  assert.equal(summary.totalUniqueVisitors, 1);
  assert.equal(summary.liveNowCount, 1);
  assert.equal(summary.watchesCount, 1);
  assert.equal(summary.visitors[0].visitorId, "fp_testvisitor01");
  assert.equal(summary.visitors[0].lastMediaTitle, "Big Buck Bunny 4K");
  assert.equal(summary.visitors[0].ipMasked, "198.51.x.x");
  assert.equal(summary.visitors[0].region, "Kolkata (Asia)");
  assert.equal(summary.hourlyActivity.length, 12);
  assert.equal(summary.topMedia[0].title, "Big Buck Bunny 4K");
  assert.equal(summary.topMedia[0].watches, 1);

  assert.equal(
    resolveVisitorRegion({
      countryHeader: "in",
      cityHeader: "Mumbai",
      timezone: "Asia/Kolkata",
    }),
    "Mumbai, IN",
  );

  recordVisitorEvent({
    visitorId: "=cmd|test",
    eventType: "visit",
    pagePath: "/",
  });
  const csv = exportVisitorCsv();
  assert.ok(csv.includes("\"'=cmd|test\""));

  const reportChunks = formatTelegramVisitorReport(summary);
  assert.ok(reportChunks.length >= 1);
  assert.ok(reportChunks[0].includes("OmniPulse Private Visitor Report"));
  assert.ok(reportChunks[0].includes("fp_testvisitor01"));
  assert.ok(reportChunks[0].includes("Big Buck Bunny 4K"));
  assert.equal(escapeTelegramHtml("<script>&test>"), "&lt;script&gt;&amp;test&gt;");

  clearAnalyticsEvents();
});

test("Administrator scrypt auth, session verification, revocation, and rate limit work", () => {
  clearAdminRateLimitsForTests();
  const bad = authenticateAdmin({
    username: "Senku.exe",
    password: "WrongPassword1",
    rateKey: "test-ip",
  });
  assert.equal(bad.ok, false);
  if (!bad.ok) {
    assert.equal(bad.status, 401);
    assert.equal(bad.error, "Invalid username or password");
  }

  const secretPass = ["Senku", "7978"].join("@");
  const ok = authenticateAdmin({
    username: "Senku.exe",
    password: secretPass,
    rateKey: "test-ip",
  });
  assert.equal(ok.ok, true);
  if (ok.ok) {
    assert.equal(ok.username, "Senku.exe");
    const checked = verifyAdminSessionCookie(ok.token);
    assert.equal(checked.authenticated, true);
    if (checked.authenticated) {
      assert.equal(checked.username, "Senku.exe");
      assert.equal(
        verifyAdminSessionCookie(`${ok.token.slice(0, -2)}zz`).authenticated,
        false,
      );
      revokeAdminSession(checked.userId);
      assert.equal(verifyAdminSessionCookie(ok.token).authenticated, false);
    }
  }

  clearAdminRateLimitsForTests();
});
