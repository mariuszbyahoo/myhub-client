// Playwright performance + telemetry harness for 2D HLS playback.
//
// Not a pass/fail test — it drives a real headless Chromium through hls.js playback of a
// token-protected HLS master served by the media-delivery Worker, and records a schema-versioned
// JSON dataset (page/element load times, playback stalls/rebuffering, per-fragment + API timings,
// quality-level switches, console logs/errors) designed to feed a later Python/pandas pipeline.
// It also asserts the plan's must-haves (plays, quality ladder present, delivery gate blocks
// un-tokenized access) and exits non-zero on failure.
//
// Usage: PLAYBACK_URL="https://media.myhub.com.pl/videos/{id}/master.m3u8?token=..&exp=.." \
//        node playback-telemetry.mjs
import { chromium } from "playwright";
import { fileURLToPath } from "url";
import { dirname, resolve } from "path";
import { writeFileSync, mkdirSync } from "fs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const HLS_DIST = resolve(__dirname, "..", "node_modules", "hls.js", "dist", "hls.min.js");
const OUT_DIR = resolve(__dirname, "telemetry-output");
const PLAYBACK_URL = process.env.PLAYBACK_URL;
const STAMP = process.env.RUN_STAMP || "run"; // pass a timestamp in; keep runs deterministic here

if (!PLAYBACK_URL) {
  console.error("PLAYBACK_URL env is required");
  process.exit(2);
}

const telemetry = {
  schemaVersion: 1,
  runStamp: STAMP,
  playbackUrl: PLAYBACK_URL,
  page: {},
  playback: {},
  fragments: [],
  network: [],
  consoleLogs: [],
  consoleErrors: [],
  asserts: {},
};

function shorten(u) { return String(u).split("?")[0]; }

const browser = await chromium.launch({ headless: true });
const context = await browser.newContext();
const page = await context.newPage();

page.on("console", (msg) => {
  const e = { type: msg.type(), text: msg.text() };
  telemetry.consoleLogs.push(e);
  if (msg.type() === "error") telemetry.consoleErrors.push(e);
});
page.on("pageerror", (err) => telemetry.consoleErrors.push({ type: "pageerror", text: String(err) }));
page.on("response", (resp) => {
  const url = resp.url();
  if (url.includes("/videos/")) telemetry.network.push({ url: shorten(url), status: resp.status() });
});

try {
  // Serve the harness page FROM the origin the Worker allows (CORS), so cross-origin XHR to the
  // media host is permitted exactly as it would be for the real ClientApp at that origin.
  const ORIGIN = process.env.HARNESS_ORIGIN || "https://myhub.com.pl";
  const HARNESS_URL = `${ORIGIN}/__e2e_playback_harness`;
  const HARNESS_HTML = `<!doctype html><html><body style="margin:0">
    <video id="v" muted playsinline style="width:640px;height:360px"></video>
  </body></html>`;
  await page.route(HARNESS_URL, (route) =>
    route.fulfill({ contentType: "text/html", body: HARNESS_HTML }));
  await page.goto(HARNESS_URL);

  // page/element load timings via the Navigation Timing API
  telemetry.page = await page.evaluate(() => {
    const t = performance.getEntriesByType("navigation")[0] || {};
    return {
      domContentLoaded_ms: Math.round(t.domContentLoadedEventEnd || 0),
      load_ms: Math.round(t.loadEventEnd || 0),
      videoElementPresent: !!document.getElementById("v"),
    };
  });

  await page.addScriptTag({ path: HLS_DIST });

  // Set up hls.js with the token-appending xhrSetup (same contract as Player.js) and instrument.
  await page.evaluate((url) => {
    const w = window;
    w.__t = { manifestParsed: false, manifestParse_ms: null, levels: [], levelSwitches: [],
              firstFrame_ms: null, stalls: [], rebufferCount: 0, playedSeconds: 0, fatalError: null,
              fragStats: [] };
    const t0 = performance.now();
    const video = document.getElementById("v");
    const master = new URL(url);
    const token = master.searchParams.get("token");
    const exp = master.searchParams.get("exp");

    const hls = new w.Hls({
      xhrSetup: (xhr, u) => {
        const parsed = new URL(u, url);
        if (token && !parsed.searchParams.has("token")) {
          parsed.searchParams.set("token", token);
          if (exp) parsed.searchParams.set("exp", exp);
        }
        xhr.open("GET", parsed.toString(), true);
      },
    });

    hls.on(w.Hls.Events.MANIFEST_PARSED, (_e, data) => {
      w.__t.manifestParsed = true;
      w.__t.manifestParse_ms = Math.round(performance.now() - t0);
      w.__t.levels = data.levels.map((l) => ({ height: l.height, bitrate: l.bitrate }));
      video.play().catch(() => {});
    });
    hls.on(w.Hls.Events.LEVEL_SWITCHED, (_e, data) =>
      w.__t.levelSwitches.push({ level: data.level, at_ms: Math.round(performance.now() - t0) }));
    hls.on(w.Hls.Events.FRAG_LOADED, (_e, data) => {
      const s = data.frag && data.frag.stats;
      w.__t.fragStats.push({
        level: data.frag ? data.frag.level : null,
        load_ms: s ? Math.round((s.loading?.end ?? 0) - (s.loading?.start ?? 0)) : null,
        size_bytes: s ? (s.total ?? null) : null,
      });
    });
    hls.on(w.Hls.Events.ERROR, (_e, data) => { if (data.fatal) w.__t.fatalError = data.type + "/" + data.details; });

    let stallStart = null;
    video.addEventListener("waiting", () => { stallStart = performance.now(); w.__t.rebufferCount++; });
    video.addEventListener("playing", () => {
      if (w.__t.firstFrame_ms == null) w.__t.firstFrame_ms = Math.round(performance.now() - t0);
      if (stallStart != null) { w.__t.stalls.push({ duration_ms: Math.round(performance.now() - stallStart) }); stallStart = null; }
    });
    video.addEventListener("timeupdate", () => { w.__t.playedSeconds = video.currentTime; });

    hls.loadSource(url);
    hls.attachMedia(video);
    w.__hls = hls;
  }, PLAYBACK_URL);

  // Wait for playback to progress (or timeout), sampling telemetry.
  const deadline = 30000;
  const start = Date.now();
  let played = 0;
  while (Date.now() - start < deadline) {
    const snap = await page.evaluate(() => ({ played: window.__t.playedSeconds, fatal: window.__t.fatalError }));
    played = snap.played;
    if (snap.fatal) break;
    if (played >= 3) break;
    await page.waitForTimeout(500);
  }

  const t = await page.evaluate(() => window.__t);
  telemetry.playback = {
    manifestParsed: t.manifestParsed,
    manifestParse_ms: t.manifestParse_ms,
    levels: t.levels,
    levelSwitches: t.levelSwitches,
    firstFrame_ms: t.firstFrame_ms,
    stalls: t.stalls,
    rebufferCount: t.rebufferCount,
    playedSeconds: Number(t.playedSeconds?.toFixed?.(2) ?? t.playedSeconds),
    fatalError: t.fatalError,
  };
  telemetry.fragments = t.fragStats;

  // Delivery gate: an un-tokenized request from the browser must be blocked.
  const noTokenStatus = await page.evaluate(async (url) => {
    const bare = url.split("?")[0];
    const r = await fetch(bare).catch(() => null);
    return r ? r.status : -1;
  }, PLAYBACK_URL);

  telemetry.asserts = {
    manifestParsed: t.manifestParsed === true,
    ladderHasMultipleLevels: t.levels.length >= 2,
    playbackProgressed: (t.playedSeconds || 0) >= 2,
    noFatalError: t.fatalError == null,
    unauthorizedBlocked: noTokenStatus === 403,
  };

  mkdirSync(OUT_DIR, { recursive: true });
  const outFile = resolve(OUT_DIR, `playback-${STAMP}.json`);
  writeFileSync(outFile, JSON.stringify(telemetry, null, 2));

  const pass = Object.values(telemetry.asserts).every(Boolean);
  console.log("=== playback telemetry ===");
  console.log(`manifestParsed:      ${t.manifestParsed} (${t.manifestParse_ms}ms)`);
  console.log(`levels:              ${JSON.stringify(t.levels.map((l) => l.height + "p"))}`);
  console.log(`firstFrame_ms:       ${t.firstFrame_ms}`);
  console.log(`playedSeconds:       ${telemetry.playback.playedSeconds}`);
  console.log(`rebufferCount:       ${t.rebufferCount}; stalls: ${JSON.stringify(t.stalls)}`);
  console.log(`fragments loaded:    ${t.fragStats.length}`);
  console.log(`fatalError:          ${t.fatalError}`);
  console.log(`unauthorized(no tok) status: ${noTokenStatus} (expect 403)`);
  console.log(`consoleErrors:       ${telemetry.consoleErrors.length}`);
  console.log(`asserts:             ${JSON.stringify(telemetry.asserts)}`);
  console.log(`wrote ${outFile}`);
  console.log(pass ? "RESULT: PLAYBACK_TELEMETRY_OK" : "RESULT: PLAYBACK_TELEMETRY_FAILED");
  await browser.close();
  process.exit(pass ? 0 : 1);
} catch (err) {
  console.error("RESULT: PLAYBACK_HARNESS_ERROR", err);
  await browser.close();
  process.exit(1);
}
