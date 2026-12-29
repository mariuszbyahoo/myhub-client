// Purple test: repaint every colour token purple and look for anything that is still another colour.
// A hit is a hard-coded colour that a tenant's palette cannot reach.
//
//   CLIENT_URL=https://host API_URL=https://api.host node purple.mjs [outDir]
//
// VIEWER_EMAIL, VIEWER_PASSWORD: a confirmed, unsubscribed account; /subscribe sends visitors to the register form.
// Optional: BASIC_AUTH=user:password (client host),
// CHROMIUM_ARGS (e.g. --host-resolver-rules=...), INSECURE_TLS=1 for a local self-signed certificate.
// Writes nothing to the instance: the palette is swapped in the browser, on the /Settings/public response.
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright";
import { THEME_PRESETS } from "../src/branding/presets.js";

const CLIENT = process.env.CLIENT_URL.replace(/\/$/, "");
const API = process.env.API_URL.replace(/\/$/, "");
const OUT = process.argv[2];
const HUE = 285;

const lightness = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  return (Math.max(r, g, b) + Math.min(r, g, b)) / 2;
};
const purple = (hex) => {
  const l = lightness(hex);
  const a = 0.8 * Math.min(l, 1 - l);
  return "#" + [0, 8, 4].map((n) => {
    const k = (n + HUE / 30) % 12;
    return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))).toString(16).padStart(2, "0");
  }).join("");
};
const PALETTE = Object.fromEntries(Object.entries(THEME_PRESETS.MyHub)
  .filter(([name]) => name.startsWith("--c-")).map(([name, value]) => [name, purple(value)]));

function swapPalette({ palette }) {
  const original = window.fetch;
  window.fetch = async (...args) => {
    const res = await original(...args);
    const url = String(args[0]?.url || args[0]);
    if (url.includes("/Settings/public")) {
      const config = await res.json();
      config.paymentsEnabled = true;
      config.branding = { ...config.branding, tokenOverrides: { ...config.branding?.tokenOverrides, ...palette } };
      return new Response(JSON.stringify(config), { status: 200, headers: { "Content-Type": "application/json" } });
    }
    // The subscribe page needs a plan even where payments are off.
    if (url.includes("/FetchSubscriptionPlan") && !(await res.clone().json().catch(() => null))?.prices?.length) {
      return new Response(JSON.stringify({ id: "prod_x", name: "Plan", description: "Plan", prices: [
        { id: "price_x", productId: "prod_x", currency: "pln", unitAmount: 1999, isActive: true, recurringInterval: "month" }] }),
        { status: 200, headers: { "Content-Type": "application/json" } });
    }
    return res;
  };
}

// Pictures and emoji are content, not theme. Only url() backgrounds go: gradients must stay visible to the scan.
function hidePictures() {
  for (const el of document.querySelectorAll("img, video, canvas, iframe")) el.style.visibility = "hidden";
  const texts = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (texts.nextNode()) texts.currentNode.data = texts.currentNode.data.replace(/\p{Extended_Pictographic}/gu, "");
  for (const el of document.querySelectorAll("*")) {
    const bg = getComputedStyle(el).backgroundImage;
    if (bg.includes("url(")) el.style.backgroundImage = bg.replace(/url\("[^"]*"\)/g, "linear-gradient(transparent, transparent)");
  }
}

/** Share of clearly coloured pixels whose hue is not purple, and where the first ones are. */
async function offHue(lab, png) {
  return lab.evaluate(async ([data, hue]) => {
    const img = new Image();
    img.src = `data:image/png;base64,${data}`;
    await img.decode();
    const canvas = new OffscreenCanvas(img.width, img.height);
    const g = canvas.getContext("2d");
    g.drawImage(img, 0, 0);
    const px = g.getImageData(0, 0, img.width, img.height).data;
    const found = {};
    for (let i = 0; i < px.length; i += 4) {
      const [r, gr, b] = [px[i], px[i + 1], px[i + 2]];
      const max = Math.max(r, gr, b), d = max - Math.min(r, gr, b);
      if (max < 16 || d < 8 || d / max < 0.25) continue;
      const h = 60 * (max === r ? ((gr - b) / d + 6) % 6 : max === gr ? (b - r) / d + 2 : (r - gr) / d + 4);
      if (Math.abs(h - hue) <= 35) continue;
      const key = "#" + [r, gr, b].map((v) => v.toString(16).padStart(2, "0")).join("");
      (found[key] ||= { n: 0, x: (i / 4) % img.width, y: Math.floor(i / 4 / img.width) }).n++;
    }
    return Object.entries(found).map(([colour, v]) => ({ colour, ...v })).sort((a, b) => b.n - a.n);
  }, [png.toString("base64"), HUE]);
}

const browser = await chromium.launch({ args: (process.env.CHROMIUM_ARGS || "").split(/\s(?=--)/).filter(Boolean) });
const [user, ...rest] = (process.env.BASIC_AUTH || "").split(":");
const context = await browser.newContext({
  viewport: { width: 1280, height: 900 }, ignoreHTTPSErrors: process.env.INSECURE_TLS === "1",
  ...(user ? { httpCredentials: { username: user, password: rest.join(":"), origin: CLIENT } } : {}),
});
// An open consent dialog would dim everything under it.
await context.addCookies([{ name: "CookieConsent", value: "true", url: CLIENT }]);
await context.addInitScript(swapPalette, { palette: PALETTE });
const page = await context.newPage();
const lab = await (await browser.newContext()).newPage();
let failed = 0;

async function check(name, route, expectedPath = route) {
  await page.goto(CLIENT + route, { waitUntil: "networkidle" });
  await page.waitForTimeout(700);
  const landed = new URL(page.url()).pathname;
  const broken = landed !== expectedPath ? `landed on ${landed}` : (await page.locator('[role="dialog"]').count()) ? "a dialog covers the page" : "";
  if (broken) { failed++; console.log(`FAIL ${name}: ${broken}`); return; }
  await page.evaluate(hidePictures);
  const png = await page.screenshot({ fullPage: true, animations: "disabled" });
  if (OUT) { fs.mkdirSync(OUT, { recursive: true }); fs.writeFileSync(path.join(OUT, `${name}.png`), png); }
  const hits = await offHue(lab, png);
  const total = hits.reduce((n, h) => n + h.n, 0);
  // A handful of pixels is anti-aliasing between two purples.
  const ok = total < 20;
  if (!ok) failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name} (${landed}) ${total} px`);
  for (const h of ok ? [] : hits.slice(0, 6)) {
    const at = await page.evaluate(({ x, y }) => {
      window.scrollTo(0, Math.max(0, y - 300));
      const el = document.elementFromPoint(x, y - window.scrollY);
      return el && `${el.tagName.toLowerCase()}.${String(el.className?.baseVal ?? el.className).trim().split(/\s+/).join(".")}`;
    }, h);
    console.log(`     ${h.colour} x${h.n} at ${h.x},${h.y} ${at}`);
  }
}

await page.goto(CLIENT, { waitUntil: "networkidle" });
const { films } = await page.evaluate(async (api) => (await fetch(`${api}/Blobs/films?search=&pageNumber=1&pageSize=50`, { credentials: "include" })).json(), API);
const free = films.find((f) => f.isPublic), locked = films.find((f) => !f.isPublic);
await check("home", "/");
await check("library", "/library");
if (free) await check("player", `/player/${free.id}`);
if (locked) await check("player-locked", `/player/${locked.id}`);
await check("login", "/account/login");
await check("register", "/account/register");
await check("about", "/about");
await check("kursy-online", "/p/szkolenia/online");
await check("szkolenia-stacjonarne", "/p/szkolenia/stacjonarne");

await page.goto(`${CLIENT}/account/login`, { waitUntil: "networkidle" });
await page.fill('input[type="email"], input[name="email"]', process.env.VIEWER_EMAIL);
await page.fill('input[type="password"]', process.env.VIEWER_PASSWORD);
await page.click('button[type="submit"]');
await page.waitForURL((url) => !url.pathname.startsWith("/account"));
await page.waitForLoadState("networkidle");
await check("library-signed-in", "/library");
await check("subscribe", "/subscribe");
await browser.close();
process.exitCode = failed ? 1 : 0;
