import { test, expect, request } from "@playwright/test";
import { cfg } from "../helpers/env.js";
import { dbScalar } from "../helpers/db.js";
import { login } from "../helpers/auth.js";
import { mintJwt } from "../helpers/jwt.js";

// OAuth-security suite. Proves the F1 fixes: user-scoped / money-moving endpoints derive identity from
// the VALIDATED JwtBearer(stac) principal, so a forged, tampered, or expired stac cannot read another
// user's data or move money — even when the caller holds a legitimate Identity cookie (the exact IDOR).
// Also regression-covers F3 (subscribe reachable with the SPA's real credential) and logout hygiene.
//
// Threat model: the attacker is a genuinely logged-in user (valid Identity cookie) who tampers with
// their own stac cookie. They do NOT have the JWT signing key, so they cannot mint a validly-signed
// token — the whole point of the fix.

const API = cfg.apiBase;
const AUD = cfg.clientIdAud; // uppercased client id, as the real token's audience
const ISS = API;

let attackerIdentityCookie = ""; // a legitimate .AspNetCore.Identity.Application (the IDOR pre-condition)
let victimId = ""; // a DIFFERENT real user's id (admin) — what the attacker tries to act as

test.beforeAll(async ({ browser }) => {
  victimId = dbScalar(`SELECT "Id" FROM "AspNetUsers" WHERE lower("Email")=lower('${cfg.admin.email}')`);
  const ctx = await browser.newContext({ baseURL: cfg.baseURL, ignoreHTTPSErrors: true });
  const page = await ctx.newPage();
  await login(page, cfg.consumer.email, cfg.consumer.pass); // attacker logs in legitimately
  const cookies = await ctx.cookies();
  attackerIdentityCookie = cookies.find((c) => c.name === ".AspNetCore.Identity.Application")?.value || "";
  await ctx.close();
});

// Cookie header: a valid Identity cookie (so the OLD cookie gate would pass) + a chosen stac.
function cookieHeader(stac, includeIdentity = true) {
  const parts = [];
  if (includeIdentity && attackerIdentityCookie) parts.push(`.AspNetCore.Identity.Application=${attackerIdentityCookie}`);
  if (stac) parts.push(`stac=${stac}`);
  return parts.join("; ");
}

async function apiCtx(cookie) {
  return await request.newContext({
    baseURL: API,
    ignoreHTTPSErrors: true,
    // With the SPA's headers, so a refusal comes from the identity check and not from the CSRF check.
    extraHTTPHeaders: { ...cfg.spaHeaders, ...(cookie ? { Cookie: cookie } : {}) },
  });
}

const forgedVictim = (opts = {}) =>
  mintJwt({ nameid: victimId, email: cfg.admin.email, role: "subscriber", aud: AUD, iss: ISS, alg: "none", ...opts });

test("SEC1 — unsigned forged stac (victim nameid) + valid Identity cookie is REJECTED on SubscriptionDates (IDOR closed)", async () => {
  const ctx = await apiCtx(cookieHeader(forgedVictim()));
  const res = await ctx.get("/Users/SubscriptionDates");
  expect(res.status(), "forged unsigned stac must not authenticate").toBe(401);
  await ctx.dispose();
});

test("SEC2 — wrong-key-signed forged stac is REJECTED", async () => {
  const forged = forgedVictim({ alg: "HS256", secret: "attacker-does-not-know-the-real-signing-key" });
  const ctx = await apiCtx(cookieHeader(forged));
  const res = await ctx.get("/Users/SubscriptionDates");
  expect(res.status()).toBe(401);
  await ctx.dispose();
});

// NOTE on POST status codes: the API's JwtBearer challenge (401) is re-executed by
// UseStatusCodePagesWithReExecute("/StatusCode",…), which — preserving the original method — yields 400
// for POST vs 401 for GET. Either way the auth challenge fired and the request never reached the handler
// (no refund / no checkout). So these POST cases assert REJECTION (4xx auth family), not a specific code.
// The GET IDOR cases (SEC1/SEC2) pin the exact 401. (Minor backlog: the error re-execution should preserve
// the 401 on POST.)
const REJECTED = (status) => expect([400, 401, 403]).toContain(status);

test("SEC3 — forged stac cannot trigger OrderCancellation (refund + reset)", async () => {
  const ctx = await apiCtx(cookieHeader(forgedVictim()));
  const res = await ctx.post("/Users/OrderCancellation");
  expect(res.status(), "no refund/reset for a forged identity").not.toBe(200);
  REJECTED(res.status());
  await ctx.dispose();
});

// hasDeclinedCoolingOffPeriod is sent raw here on purpose: these two tests exercise the AUTH gate on
// /StripeCheckout/CreateSession, so the body only has to be well-formed. Since KAN-29 the SPA no
// longer lets a buyer pick that flag — it derives it from the instance's cooling-off mode — but the
// API still accepts it, and an attacker posts whatever they like regardless. Keeping the value fixed
// keeps these assertions about identity, not about cooling-off.
test("SEC4 — forged stac cannot open a Stripe checkout against the victim", async () => {
  const ctx = await apiCtx(cookieHeader(forgedVictim()));
  const res = await ctx.post("/StripeCheckout/CreateSession", {
    data: { priceId: cfg.subPriceId, hasDeclinedCoolingOffPeriod: true, address: {} },
  });
  expect(res.status(), "no checkout opened for a forged identity").not.toBe(200);
  REJECTED(res.status());
  await ctx.dispose();
});

test("SEC5 — no credential at all → 401", async () => {
  const ctx = await apiCtx("");
  expect((await ctx.get("/Users/SubscriptionDates")).status()).toBe(401);
  await ctx.dispose();
});

test("SEC6 — a REAL-signed but EXPIRED stac is rejected (lifetime enforced)", async () => {
  test.skip(!cfg.jwtSecret, "PPP_JWT_SECRET not provided — cannot mint a real-signed token");
  const expired = mintJwt({
    nameid: victimId, email: cfg.admin.email, role: "subscriber", aud: AUD, iss: ISS,
    alg: "HS256", secret: cfg.jwtSecret, expSecondsFromNow: -120,
  });
  const ctx = await apiCtx(cookieHeader(expired));
  expect((await ctx.get("/Users/SubscriptionDates")).status()).toBe(401);
  await ctx.dispose();
});

test("SEC7 — a valid real stac returns the CALLER'S OWN subscription (200)", async ({ page }) => {
  await login(page, cfg.consumer.email, cfg.consumer.pass);
  const stac = (await page.context().cookies()).find((c) => c.name === "stac")?.value;
  expect(stac, "login should set the stac cookie").toBeTruthy();
  const ctx = await apiCtx(`stac=${stac}`);
  expect((await ctx.get("/Users/SubscriptionDates")).status()).toBe(200);
  await ctx.dispose();
});

test("SEC8 — /subscribe (CreateSession) accepts the SPA's real stac — not 401 (F3 regression)", async ({ page }) => {
  await login(page, cfg.consumer.email, cfg.consumer.pass);
  const stac = (await page.context().cookies()).find((c) => c.name === "stac")?.value;
  const ctx = await apiCtx(`stac=${stac}`);
  const res = await ctx.post("/StripeCheckout/CreateSession", {
    data: { priceId: cfg.subPriceId, hasDeclinedCoolingOffPeriod: true, address: {} },
  });
  // Business logic may return 400/409/etc., but auth MUST pass now (previously 401 while logged in).
  expect(res.status(), "authenticated SPA must get past the auth gate").not.toBe(401);
  await ctx.dispose();
});

test("SEC9 — logout clears the browser session (subsequent user call → 401)", async ({ page }) => {
  await login(page, cfg.consumer.email, cfg.consumer.pass);
  // logged in: the browser's own cookie jar authorizes the call
  expect((await page.request.get(`${API}/Users/SubscriptionDates`)).status()).toBe(200);
  // the SPA's logout target (Razor page): revokes the refresh token + clears stac/ltrt/Identity cookie
  await page.goto(`${API}/identity/account/logout?returnPath=/library`, { waitUntil: "domcontentloaded" }).catch(() => {});
  await page.waitForTimeout(1500);
  expect(
    (await page.request.get(`${API}/Users/SubscriptionDates`)).status(),
    "after logout the browser session must be dead"
  ).toBe(401);
});

// ── Re-hydration on full-document-load (root cause #1: CLIENT_ID case contradiction) ────────────────
// The SPA re-derives identity on mount by calling /auth/isAuthenticated (reads the stac cookie). That
// endpoint validated the stac's audience against the client-supplied clientId (lowercase) case-SENSITIVELY,
// while the stac's aud is UPPERCASE → it 500'd → identity never re-hydrated → any full-document-load entry
// into the SPA (logo click, Razor->SPA, footer <a href>, hard refresh) showed logged-out until Login re-ran.
// Fixed by making the audience compare case-insensitive on every path.

test("SEC10 — a valid stac re-hydrates the SPA on a full page load (no logout on navigation)", async ({ page }) => {
  await login(page, cfg.consumer.email, cfg.consumer.pass);
  const emailNode = () => page.getByText(cfg.consumer.email.toLowerCase(), { exact: false }).first();
  await expect(emailNode(), "logged in after login").toBeVisible({ timeout: 20000 });
  // full document load == the logo / Razor->SPA / hard-refresh entry paths — must re-hydrate from the stac
  await page.reload({ waitUntil: "domcontentloaded" });
  await expect(emailNode(), "identity must survive a full-document reload (re-hydration)").toBeVisible({ timeout: 20000 });
});

test("SEC11 — /auth/isAuthenticated re-hydrates a valid stac regardless of client_id case", async ({ page }) => {
  await login(page, cfg.consumer.email, cfg.consumer.pass);
  const stac = (await page.context().cookies()).find((c) => c.name === "stac")?.value;
  expect(stac).toBeTruthy();
  for (const id of [cfg.clientIdAud.toLowerCase(), cfg.clientIdAud.toUpperCase()]) {
    const ctx = await apiCtx(`stac=${stac}`);
    const res = await ctx.get(`/auth/isAuthenticated?clientId=${id}`);
    expect(res.status(), `clientId=${id} must be 200`).toBe(200);
    expect((await res.json()).isAuthenticated, `clientId=${id} must be authenticated`).toBe(true);
    await ctx.dispose();
  }
});

test("SEC12 — /auth/isAuthenticated returns 401 (not 500) for an invalid stac", async () => {
  const forged = mintJwt({ nameid: "00000000-0000-0000-0000-000000000000", email: "x@x", aud: "WRONG", iss: ISS, alg: "HS256", secret: "not-the-signing-key" });
  const ctx = await apiCtx(`stac=${forged}`);
  const res = await ctx.get(`/auth/isAuthenticated?clientId=${AUD}`);
  expect([401]).toContain(res.status()); // token-validation failure must be a clean 401, never a 500
  await ctx.dispose();
});
