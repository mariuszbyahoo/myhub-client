import { expect } from "@playwright/test";
import { cfg } from "./env.js";
import { dbExec, dbScalar } from "./db.js";

// Assert the SPA nav reflects an authenticated session (the logged-in nav shows the user's email).
// /sign-in-landing is only transient — after the code exchange the SPA redirects home — so we assert
// the authenticated state, not that URL.
export async function expectLoggedIn(page, email) {
  await expect(page.getByText(email.toLowerCase(), { exact: false }).first()).toBeVisible({ timeout: 20000 });
}

// The cookie-consent MUI dialog overlays the SPA and intercepts clicks — accept it and wait for it
// to fully close (backdrop animation) before interacting with the nav.
export async function dismissConsent(page) {
  const btn = page.locator(".MuiDialog-root button").filter({ hasText: /Akceptuj|Accept/i });
  try {
    if (await btn.count()) {
      await btn.first().click({ timeout: 3000 });
      await page.locator(".MuiDialog-root").first().waitFor({ state: "hidden", timeout: 4000 }).catch(() => {});
    }
  } catch {
    /* no dialog (already accepted) */
  }
}

// Log in via the real OAuth PKCE UI flow: click Login in the nav -> Identity form -> back to the SPA
// at /sign-in-landing where SignInLandingComponent exchanges the code and sets the stac cookie.
export async function login(page, email, pass) {
  await page.goto("/", { waitUntil: "commit" });
  await page.waitForLoadState("domcontentloaded").catch(() => {});
  const loginLink = page.getByText("Login", { exact: true }).first();
  // The consent dialog can mount after first paint and overlay the nav, hiding the Login link.
  // Dismiss-and-recheck in a loop so a late-mounting dialog can't stall the visibility wait.
  for (let i = 0; i < 15; i++) {
    await dismissConsent(page);
    if (await loginLink.isVisible().catch(() => false)) break;
    await page.waitForTimeout(1000);
  }
  await loginLink.waitFor({ state: "visible", timeout: 10000 });
  await dismissConsent(page);
  await loginLink.click();
  await page.waitForURL(/\/Identity\/Account\/Login/i);
  await page.fill('input[name="Input.Email"]', email);
  await page.fill('input[name="Input.Password"]', pass);
  await page.click('button[type="submit"]');
  await page.waitForURL(/\/sign-in-landing/i);
  // stac cookie is now on the api host; give the token exchange a beat to settle.
  await page.waitForTimeout(1500);
}

// Register a NEW user via the Identity register form, then confirm directly in ppp-db (bypass email).
// OnPost creates the user BEFORE it (slowly) sends the confirmation email over SMTP, so we submit
// without blocking on that response and poll the DB for the row instead — otherwise a slow SMTP send
// hangs the whole test.
export async function registerAndConfirm(page, email, pass) {
  await page.goto(`${cfg.apiBase}/Identity/Account/Register`, { waitUntil: "domcontentloaded" });
  await page.fill('input[name="Input.Email"]', email);
  await page.fill('input[name="Input.Password"]', pass);
  await page.fill('input[name="Input.ConfirmPassword"]', pass);
  for (const cb of await page.$$('input[type="checkbox"]')) await cb.check().catch(() => {});
  await page.click('button[type="submit"]', { noWaitAfter: true });
  let created = false;
  for (let i = 0; i < 20; i++) {
    if (dbScalar(`SELECT count(*) FROM "AspNetUsers" WHERE lower("Email")=lower('${email}')`) === "1") {
      created = true;
      break;
    }
    await page.waitForTimeout(1000);
  }
  if (!created) throw new Error(`register: user ${email} was not created within 20s`);
  dbExec(`UPDATE "AspNetUsers" SET "EmailConfirmed"=true WHERE lower("Email")=lower('${email}');`);
  // Let the (slow SMTP) register POST finish redirecting to ConfirmAccount so its late navigation
  // doesn't interrupt the subsequent login goto. Bounded so a very slow send can't hang the test.
  await page.waitForURL(/ConfirmAccount|EmailWasNotSent/i, { timeout: 45000 }).catch(() => {});
}

// Authz gate on the protected playback endpoint (200 = allowed, 403 = blocked, 401 = not logged in).
// Uses the browser's own credentialed fetch — exactly how the SPA calls the API (CORS + stac cookie),
// which the Node-side request context does not replicate. The page must be on the SPA origin.
export async function playbackStatus(page, videoId) {
  return await page.evaluate(
    async ({ api, id }) => {
      try {
        const r = await fetch(`${api}/Playback/${id}`, { credentials: "include" });
        return r.status;
      } catch {
        return -1;
      }
    },
    { api: cfg.apiBase, id: videoId }
  );
}

// Unique register email per run: {REGISTER_EMAIL_BASE}+{ts}@gmail.com
export const uniqueEmail = (ts) => `${cfg.registerBase}+${ts}@gmail.com`;
