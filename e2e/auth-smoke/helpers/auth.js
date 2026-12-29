import { expect } from "@playwright/test";
import { generate } from "otplib";
import { cfg } from "./env.js";

// Account screens are addressed by field name, not by label, so the smoke does not depend on the UI language.
const submit = (page) => page.locator("form button[type=submit]").click();

/** Accepts the cookie dialog up front and the entry notice (served by the API, optional) whenever it shows up. */
export async function preparePage(page) {
  await page.context().addCookies([{ name: "CookieConsent", value: "true", url: cfg.clientUrl }]);
  await page.addLocatorHandler(page.locator("#entry-notice"), () =>
    page.locator('#entry-notice [data-entry-notice="ack"]').click()
  );
}

/** Waits until the API's /auth/authorize redirect has landed on the SPA sign-in screen. */
export async function expectSignInScreen(page) {
  await page.waitForURL((url) => /\/account\/login$/i.test(url.pathname));
  const { origin, searchParams } = new URL(page.url());
  expect(origin, "the API must run with Auth:UiMode=Spa").toBe(cfg.clientUrl);
  expect(searchParams.has("login_challenge"), "the sign-in screen must be opened by /auth/authorize").toBe(true);
}

/** Opens /login (the PKCE entry) and submits email + password. */
export async function submitPassword(page, email, password) {
  await page.goto("/login");
  await expectSignInScreen(page);
  await page.locator("input[name=email]").fill(email);
  await page.locator("input[name=password]").fill(password);
  await submit(page);
}

/** The second step with an authenticator code. */
export async function submitTotp(page, secret) {
  await page.waitForURL("**/account/login/2fa");
  await page.locator("input[name=code]").fill(await generate({ secret: secret.toUpperCase() }));
  await submit(page);
}

/** The second step with a recovery code instead. */
export async function submitRecoveryCode(page, code) {
  await page.waitForURL("**/account/login/2fa");
  await page.locator('a[href="/account/login/recovery"]').click();
  await page.locator("input[name=recoveryCode]").fill(code);
  await submit(page);
}

/** What the API answers to the app's own /auth/isAuthenticated call when /library is loaded from scratch. */
async function libraryAuthProbe(page) {
  const [response] = await Promise.all([
    page.waitForResponse((r) => r.url().startsWith(`${cfg.apiUrl}/auth/isAuthenticated`)),
    page.goto("/library"),
  ]);
  return response.json();
}

/** The sign-in ended on /library, and the session survives a full page load. */
export async function expectSignedIn(page, email) {
  await page.waitForURL("**/library");
  const probe = await libraryAuthProbe(page);
  expect(probe.isAuthenticated).toBe(true);
  expect(probe.email.toLowerCase()).toBe(email.toLowerCase());
}

export async function expectSignedOut(page) {
  expect((await libraryAuthProbe(page))?.isAuthenticated ?? false).toBe(false);
}

export async function requestPasswordReset(page, email) {
  await page.goto("/account/forgot-password");
  await page.locator("input[name=email]").fill(email);
  await submit(page);
  await page.waitForURL("**/account/forgot-password/sent");
}

/** Opens the emailed link and sets the new password. */
export async function resetPassword(page, link, email, password) {
  await page.goto(link);
  await page.locator("input[name=email]").fill(email);
  await page.locator("input[name=password]").fill(password);
  await page.locator("input[name=confirmPassword]").fill(password);
  await submit(page);
  // The form is replaced by the confirmation, whose only button leads to /login.
  await expect(page.locator('main a[href="/login"]')).toBeVisible();
}
