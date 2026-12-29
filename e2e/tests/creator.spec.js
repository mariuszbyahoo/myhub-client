import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { cfg } from "../helpers/env.js";
import { login, playbackStatus } from "../helpers/auth.js";
import { dbScalar } from "../helpers/db.js";
import { ensureSubscriptionPlan, ensureVideoNoPrice } from "../helpers/fixtures.js";

// Creator journeys C1-C5 (spec: ppp_test_suite.md). Auth = demo-admin (ADMIN_EMAIL + CREATOR_PASS).
// Upload runs through the real /Processing/upload endpoint with the admin's Identity cookie (obtained
// via the UI login, which bootstraps it from stac) — same path C1 exercises in the UI.
const here = path.dirname(fileURLToPath(import.meta.url));
const clip = readFileSync(path.join(here, "..", "fixtures", "testclip.mp4"));

test.describe.configure({ mode: "serial" });
let jobId; // shared across C1->C2->C3->C5

async function adminAuth(page) {
  await login(page, cfg.admin.email, cfg.admin.pass);
  // ensure the Identity application cookie is bootstrapped (the upload gate uses it, not stac)
  await page.context().request.get(`${cfg.apiBase}/auth/isAuthenticated?clientId=`);
}

test("C1 — admin uploads a 2D clip; a transcode job is created", async ({ page }) => {
  await adminAuth(page);
  const res = await page.context().request.post(`${cfg.apiBase}/Processing/upload`, {
    headers: cfg.spaHeaders,
    multipart: {
      file: { name: "testclip.mp4", mimeType: "video/mp4", buffer: clip },
      title: "E2E creator upload",
      description: "ppp C1 upload",
      videoFormat: "2D",
      videoType: "Premium",
    },
  });
  expect(res.status()).toBe(200);
  const body = await res.json();
  jobId = body.jobId;
  expect(jobId).toBeTruthy();
  expect(["Queued", "Uploading", "Processing"]).toContain(body.status);
});

test("C2 — transcode completes; HLS ladder produced (status done, HLS path recorded)", async ({ page }) => {
  await adminAuth(page);
  let status, vmId;
  for (let i = 0; i < 40; i++) {
    const r = await page.context().request.get(`${cfg.apiBase}/Processing/${jobId}`);
    const j = await r.json();
    status = j.status;
    vmId = j.videoMetadataId;
    if (/(Completed|Done|Succeeded|Ready|Published)/i.test(status)) break;
    if (/(Failed|Error)/i.test(status)) throw new Error("transcode failed: " + JSON.stringify(j));
    await page.waitForTimeout(2000);
  }
  expect(status).toMatch(/(Completed|Done|Succeeded|Ready|Published)/i);
  // HLS master recorded in ppp-db (only written after the ladder is uploaded to R2)
  const hls = dbScalar(`SELECT "HlsMasterPlaylistPath" FROM "VideosMetadata" WHERE "Id"='${vmId}'`);
  expect(hls).toMatch(/master\.m3u8$/);
});

test("C3 — the transcoded video is published to the library (subscriber can reach it)", async ({ page }) => {
  const vmId = dbScalar(`SELECT "VideoMetadataId" FROM "ProcessingJobs" WHERE "Id"='${jobId}'`);
  expect(vmId).toBeTruthy();
  // visible in the library listing
  const listed = dbScalar(`SELECT count(*) FROM "VideosMetadata" WHERE "Id"='${vmId}'`);
  expect(listed).toBe("1");
  // and a subscriber is authorized to play it
  await login(page, cfg.consumer.email, cfg.consumer.pass);
  expect(await playbackStatus(page, vmId)).toBe(200);
});

// ── C4-C5 need the premium/Stripe fixtures (admin sets a ContentPrice via the dashboard; a real
// Stripe test price). Structured per spec; enabled with the price-fixture pass. ──────────────────
test.describe.serial("set premium price (C4)", () => {
  const VIDC4 = "a1050000-0000-0000-0000-0000000000c4";
  test.beforeAll(() => {
    ensureSubscriptionPlan(); // PremiumPriceControl reads the product from FetchSubscriptionPlan
    ensureVideoNoPrice(VIDC4, "PPP C4 video (e2e)"); // starts with no ContentPrice
  });

  test("C4 — admin sets a premium price via the editor UI; ContentPrice writes + tile shows zł + purchasable", async ({ page }) => {
    expect(dbScalar(`SELECT count(*) FROM "ContentPrices" WHERE "TargetType"=0 AND "TargetId"='${VIDC4}'`)).toBe("0");
    await adminAuth(page);
    // open the video editor; the admin-only PremiumPriceControl renders there
    await page.goto(`/editor/${VIDC4}`, { waitUntil: "commit" });
    await page.locator('input[name="premiumPriceAmount"]').waitFor({ state: "visible", timeout: 30000 });
    await page.fill('input[name="premiumPriceAmount"]', "20");
    await page.getByRole("button", { name: /Ustaw cenę premium|Set premium price/i }).click();
    // the ContentPrice row wrote in real ppp-db (Stripe price -> video mapping)
    await expect
      .poll(() => dbScalar(`SELECT count(*) FROM "ContentPrices" WHERE "TargetType"=0 AND "TargetId"='${VIDC4}' AND "Active"`), { timeout: 30000 })
      .toBe("1");
    // and it becomes purchasable: the premium tile renders the zł price + the "Kup dostęp" CTA (ties into T5).
    // Verify in a fresh context so the consumer login is fully decoupled from the admin session above.
    const consumerCtx = await page.context().browser().newContext({ baseURL: cfg.baseURL, ignoreHTTPSErrors: true });
    const cpage = await consumerCtx.newPage();
    try {
      await login(cpage, cfg.consumer.email, cfg.consumer.pass);
      const tile = cpage.locator(".powalka-tile", { hasText: "PPP C4 video (e2e)" });
      await expect(tile.getByText(/zł/)).toBeVisible({ timeout: 30000 });
      await expect(tile.getByText(/Kup dostęp|Buy access/i)).toBeVisible();
    } finally {
      await consumerCtx.close();
    }
  });
});
test("C5 — full creator->viewer cycle (upload -> transcode -> publish -> subscriber plays)", async ({ page }) => {
  // Self-contained cycle: admin uploads -> transcode completes -> the video is in the library ->
  // a subscriber is authorized to play it.
  await adminAuth(page);
  const up = await page.context().request.post(`${cfg.apiBase}/Processing/upload`, {
    headers: cfg.spaHeaders,
    multipart: {
      file: { name: "testclip.mp4", mimeType: "video/mp4", buffer: clip },
      title: "E2E full cycle",
      description: "ppp C5",
      videoFormat: "2D",
      videoType: "Premium",
    },
  });
  expect(up.status()).toBe(200);
  const jid = (await up.json()).jobId;

  let status, vmId;
  for (let i = 0; i < 45; i++) {
    const j = await (await page.context().request.get(`${cfg.apiBase}/Processing/${jid}`)).json();
    status = j.status;
    vmId = j.videoMetadataId;
    if (/(Completed|Done|Succeeded|Ready|Published)/i.test(status)) break;
    if (/(Failed|Error)/i.test(status)) throw new Error("transcode failed: " + JSON.stringify(j));
    await page.waitForTimeout(2000);
  }
  expect(status).toMatch(/(Completed|Done|Succeeded|Ready|Published)/i);
  expect(dbScalar(`SELECT "HlsMasterPlaylistPath" FROM "VideosMetadata" WHERE "Id"='${vmId}'`)).toMatch(/master\.m3u8$/);

  // viewer half: drop the admin session, then a subscriber can reach the freshly-created video
  await page.context().clearCookies();
  await login(page, cfg.consumer.email, cfg.consumer.pass);
  expect(await playbackStatus(page, vmId)).toBe(200);
});
