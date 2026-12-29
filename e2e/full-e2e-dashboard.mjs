// Consolidated E2E telemetry harness against the LIVE VPS deploy.
// Path: login (OAuth2 PKCE, real IdP) -> upload a real 2D MP4 to /Processing/upload ->
// poll transcode job -> VideoMetadata -> gated playback via the media-delivery Worker (hls.js)
// -> unauthorized (no-token) 403. Emits a single self-contained HTML dashboard + structured JSON.
// The subscribe(test-mode) segment is DEFERRED (Stripe/Connect dedicated session) and recorded as such.
//
// Usage: CLIENT_ID=<guid> RUN_STAMP=<ts> node full-e2e-dashboard.mjs
// DASHBOARD_EMAIL and DASHBOARD_PASS (an account that may upload) must be set as well, see README.md.
import { chromium } from "playwright";
import crypto from "crypto";
import { execSync } from "child_process";
import { writeFileSync, readFileSync, mkdirSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { requireEnv } from "./helpers/env.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const OUT = resolve(__dirname, "telemetry-output");
mkdirSync(OUT, { recursive: true });
const HLS_DIST = resolve(__dirname, "..", "node_modules", "hls.js", "dist", "hls.min.js");

const CLIENT_HOST = "myhub.com.pl";
const API = "api.myhub.com.pl";
const CID = process.env.CLIENT_ID;
const RURI = "https://myhub.com.pl/sign-in-landing";
const [EMAIL, PASS] = requireEnv("DASHBOARD_EMAIL", "DASHBOARD_PASS");
const STAMP = process.env.RUN_STAMP || "run";
if (!CID) { console.error("CLIENT_ID env required"); process.exit(2); }

const b64url = (b) => b.toString("base64").replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
const verifier = b64url(crypto.randomBytes(32));
const challenge = b64url(crypto.createHash("sha256").update(verifier).digest());

const report = { schemaVersion: 1, runStamp: STAMP, target: `https://${CLIENT_HOST}`, steps: [] };
const stepT = {};
function step(name, ok, detail, extra = {}) {
  report.steps.push({ name, ok, detail, ...extra });
  console.log(`[${ok === null ? "SKIP" : ok ? "PASS" : "FAIL"}] ${name}: ${detail}`);
}

console.log("generating 720p test clip...");
const mp4 = resolve(OUT, `e2e-source-${STAMP}.mp4`);
execSync(`ffmpeg -y -f lavfi -i testsrc=size=1280x720:rate=30:duration=5 -f lavfi -i sine=frequency=440:duration=5 -c:v libx264 -preset veryfast -pix_fmt yuv420p -c:a aac -shortest "${mp4}"`, { stdio: "ignore" });

const browser = await chromium.launch({ headless: true });
const context = await browser.newContext();
const page = await context.newPage();
const consoleErrors = [];
page.on("console", (m) => { if (m.type() === "error") consoleErrors.push(m.text()); });
page.on("pageerror", (e) => consoleErrors.push(String(e)));

try {
  // ---------- 1. LOGIN (real IdP; ASP.NET Identity application cookie authorizes API calls) ----------
  let t = Date.now();
  await page.goto(
    `https://${API}/auth/authorize?client_id=${CID}&redirect_uri=${encodeURIComponent(RURI)}&response_type=code&state=e2e&code_challenge=${challenge}&code_challenge_method=S256`,
    { waitUntil: "domcontentloaded" }
  );
  const emailSel = (await page.$("#Input_Email")) ? "#Input_Email" : 'input[name="Input.Email"]';
  const passSel = (await page.$("#Input_Password")) ? "#Input_Password" : 'input[name="Input.Password"]';
  await page.fill(emailSel, EMAIL);
  await page.fill(passSel, PASS);
  await page.click('button[type="submit"]');
  await page.waitForTimeout(2500); // let login + OAuth redirects settle
  stepT.login = Date.now() - t;
  // Prove auth against a protected endpoint (401 = unauthenticated; 404 = authenticated, no such job).
  const authProbe = await context.request.get(`https://${API}/Processing/00000000-0000-0000-0000-000000000000`);
  const authed = authProbe.status() !== 401;
  step("login", authed, `IdP form login -> protected endpoint HTTP ${authProbe.status()} (${authed ? "authenticated" : "401"}) in ${stepT.login}ms`, { ms: stepT.login });

  // ---------- 2. UPLOAD to /Processing/upload ----------
  t = Date.now();
  const up = await context.request.post(`https://${API}/Processing/upload`, {
    headers: { Origin: `https://${CLIENT_HOST}`, "X-CSRF": "1" }, // as the SPA sends; 403 csrf_failed without them
    multipart: {
      file: { name: "e2e.mp4", mimeType: "video/mp4", buffer: readFileSync(mp4) },
      title: "E2E Test Video",
      description: "automated end-to-end run",
      length: "00:00:05",
      videoType: "Premium",
      videoFormat: "TwoD",
    },
  });
  const upJson = up.ok() ? await up.json() : {};
  const jobId = upJson.jobId;
  stepT.upload = Date.now() - t;
  step("upload", up.ok() && !!jobId, `HTTP ${up.status()}, jobId=${jobId || "-"} in ${stepT.upload}ms`, { jobId, ms: stepT.upload });

  // ---------- 3. TRANSCODE (poll job) ----------
  let job = null;
  const progressTimeline = [];
  t = Date.now();
  for (let i = 0; i < 120 && jobId; i++) {
    await page.waitForTimeout(2500);
    const jr = await context.request.get(`https://${API}/Processing/${jobId}`);
    if (!jr.ok()) continue;
    job = await jr.json();
    progressTimeline.push({ t_ms: Date.now() - t, status: job.status, pct: job.progressPercent ?? null });
    if (job.status === "Completed" || job.status === "Failed") break;
  }
  stepT.transcode = Date.now() - t;
  step("transcode", job?.status === "Completed", `final status=${job?.status}, reached ${job?.progressPercent ?? "-"}%, ${stepT.transcode}ms`, { progressTimeline, videoMetadataId: job?.videoMetadataId, ms: stepT.transcode });
  const metaId = job?.videoMetadataId;

  // ---------- 4. VIDEOMETADATA + PLAYBACK URL (Playback loads the VideoMetadata row) ----------
  let pb = null, pbStatus = 0;
  if (metaId) {
    const pr = await context.request.get(`https://${API}/Playback/${metaId}`);
    pbStatus = pr.status();
    if (pr.ok()) pb = await pr.json();
  }
  step("videometadata", !!pb?.url, pb?.url ? `VideoMetadata row created + resolved via /Playback (id ${metaId})` : `not resolved (HTTP ${pbStatus})`, { metaId });
  step("playback-url", !!pb?.url, `HTTP ${pbStatus}, host=${pb?.url ? new URL(pb.url).host : "-"}`);

  let playback = {};
  if (pb?.url) {
    await context.route(`https://${CLIENT_HOST}/__e2e_player`, (r) =>
      r.fulfill({ contentType: "text/html", body: `<!doctype html><video id="v" muted playsinline></video>` }));
    await page.goto(`https://${CLIENT_HOST}/__e2e_player`);
    await page.addScriptTag({ path: HLS_DIST });
    playback = await page.evaluate(async (url) => {
      const out = { manifestParsed: false, levels: [], playedSeconds: 0, fatalError: null, fragments: 0 };
      const t0 = performance.now();
      const v = document.getElementById("v");
      const m = new URL(url), token = m.searchParams.get("token"), exp = m.searchParams.get("exp");
      const hls = new window.Hls({
        xhrSetup: (xhr, u) => {
          const p = new URL(u, url);
          if (token && !p.searchParams.has("token")) { p.searchParams.set("token", token); if (exp) p.searchParams.set("exp", exp); }
          xhr.open("GET", p.toString(), true);
        },
      });
      hls.on(window.Hls.Events.MANIFEST_PARSED, (_e, d) => { out.manifestParsed = true; out.manifestParse_ms = Math.round(performance.now() - t0); out.levels = d.levels.map((l) => l.height + "p"); v.play().catch(() => {}); });
      hls.on(window.Hls.Events.FRAG_LOADED, () => out.fragments++);
      hls.on(window.Hls.Events.ERROR, (_e, d) => { if (d.fatal) out.fatalError = d.type + "/" + d.details; });
      v.addEventListener("timeupdate", () => (out.playedSeconds = v.currentTime));
      hls.loadSource(url); hls.attachMedia(v);
      const start = Date.now();
      while (Date.now() - start < 25000) { if (out.fatalError || out.playedSeconds >= 3) break; await new Promise((r) => setTimeout(r, 400)); }
      out.playedSeconds = Number(out.playedSeconds.toFixed(2));
      return out;
    }, pb.url);
  }
  step("playback", !!playback.manifestParsed && (playback.playedSeconds || 0) >= 2 && !playback.fatalError,
    `manifest=${playback.manifestParsed}, levels=${JSON.stringify(playback.levels || [])}, played=${playback.playedSeconds || 0}s`, { playback });

  // ---------- 6. UNAUTHORIZED (delivery gate, no token) ----------
  let noTok = -1;
  if (pb?.url) {
    const bare = pb.url.split("?")[0];
    noTok = await page.evaluate(async (u) => { try { return (await fetch(u)).status; } catch { return -1; } }, bare);
  }
  step("unauthorized-blocked", noTok === 403, `unsigned media request -> ${noTok} (expect 403)`);

  // ---------- subscribe(test-mode): DEFERRED ----------
  step("subscribe-testmode", null, "DEFERRED to the dedicated Stripe/Connect session (Connect onboarding + checkout + Test Clocks + ApplicationFee not run here)");

  report.consoleErrors = consoleErrors;
  report.finishedAtStamp = STAMP;
  const scored = report.steps.filter((s) => s.ok !== null);
  report.pass = scored.every((s) => s.ok);
  report.summary = `${scored.filter((s) => s.ok).length}/${scored.length} steps passed`;

  writeFileSync(resolve(OUT, `e2e-report-${STAMP}.json`), JSON.stringify(report, null, 2));
  writeFileSync(resolve(OUT, `e2e-dashboard-${STAMP}.html`), renderHtml(report));
  console.log(`\n${report.summary} -> ${report.pass ? "E2E_OK" : "E2E_FAILED"}`);
  console.log(`dashboard: e2e/telemetry-output/e2e-dashboard-${STAMP}.html`);
  await browser.close();
  process.exit(report.pass ? 0 : 1);
} catch (err) {
  console.error("E2E_HARNESS_ERROR", err);
  writeFileSync(resolve(OUT, `e2e-report-${STAMP}.json`), JSON.stringify({ ...report, error: String(err) }, null, 2));
  await browser.close();
  process.exit(1);
}

function renderHtml(r) {
  const badge = (ok) => ok === null ? '<span style="background:#94a3b8">DEFERRED</span>' : ok ? '<span style="background:#16a34a">PASS</span>' : '<span style="background:#dc2626">FAIL</span>';
  const rows = r.steps.map((s) => `<tr><td><b>${s.name}</b></td><td>${badge(s.ok)}</td><td>${s.ms ? s.ms + "ms" : ""}</td><td>${esc(s.detail)}</td></tr>`).join("");
  const prog = (r.steps.find((s) => s.name === "transcode")?.progressTimeline || [])
    .map((p) => `${Math.round(p.t_ms / 1000)}s:${p.status}${p.pct != null ? "(" + p.pct + "%)" : ""}`).join(" -> ");
  const pb = r.steps.find((s) => s.name === "playback")?.playback || {};
  return `<!doctype html><html><head><meta charset="utf-8"><title>MyHub E2E — ${esc(r.runStamp)}</title>
<style>body{font-family:system-ui,Segoe UI,sans-serif;margin:0;background:#0f172a;color:#e2e8f0}
.wrap{max-width:900px;margin:0 auto;padding:24px}h1{font-size:20px}
.hero{padding:16px 20px;border-radius:12px;background:${r.pass ? "#064e3b" : "#7f1d1d"};margin:16px 0}
table{width:100%;border-collapse:collapse;background:#1e293b;border-radius:10px;overflow:hidden}
td,th{padding:10px 12px;border-bottom:1px solid #334155;text-align:left;font-size:14px;vertical-align:top}
span{color:#fff;padding:2px 8px;border-radius:6px;font-size:12px;font-weight:600}
.card{background:#1e293b;border-radius:10px;padding:14px 16px;margin:14px 0}code{color:#93c5fd}
details{margin-top:16px}pre{white-space:pre-wrap;word-break:break-word;font-size:12px;background:#0b1220;padding:12px;border-radius:8px;max-height:340px;overflow:auto}</style></head>
<body><div class="wrap">
<h1>MyHub SFW MVP — live E2E telemetry</h1>
<div class="hero"><b>${r.pass ? "✔ PASS" : "�’ FAIL"}</b> — ${esc(r.summary)} · target <code>${esc(r.target)}</code> · run <code>${esc(r.runStamp)}</code></div>
<table><tr><th>Step</th><th>Result</th><th>Time</th><th>Detail</th></tr>${rows}</table>
<div class="card"><b>Transcode progress</b><br><code>${esc(prog || "—")}</code></div>
<div class="card"><b>Playback telemetry</b><br>manifest parsed: <code>${pb.manifestParsed}</code> · ladder: <code>${esc(JSON.stringify(pb.levels || []))}</code> · played: <code>${pb.playedSeconds || 0}s</code> · fragments: <code>${pb.fragments || 0}</code> · fatal: <code>${esc(String(pb.fatalError))}</code></div>
<details><summary>Raw JSON</summary><pre>${esc(JSON.stringify(r, null, 2))}</pre></details>
</div></body></html>`;
}
function esc(s) { return String(s == null ? "" : s).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c])); }
