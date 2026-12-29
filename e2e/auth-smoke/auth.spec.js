import { randomBytes } from "node:crypto";
import { expect, test } from "@playwright/test";
import { cfg, requireEnv } from "./helpers/env.js";
import { mailSettings, waitForResetLink } from "./helpers/mail.js";
import {
  expectSignedIn,
  expectSignedOut,
  expectSignInScreen,
  preparePage,
  requestPasswordReset,
  resetPassword,
  submitPassword,
  submitRecoveryCode,
  submitTotp,
} from "./helpers/auth.js";

// The auth smoke of the razor-removal design (§2.10): real browser, real API, SPA account screens.
// Every scenario starts in a fresh browser context, so none inherits another one's session.

test.beforeAll(() => {
  requireEnv("E2E_CLIENT_URL", "E2E_API_URL");
});

test.beforeEach(async ({ page }) => {
  await preparePage(page);
});

test("login without 2FA lands on /library", async ({ page }) => {
  const [email, password] = requireEnv("E2E_EMAIL", "E2E_PASSWORD");
  await submitPassword(page, email, password);
  await expectSignedIn(page, email);
});

test("login with a TOTP code lands on /library", async ({ page }) => {
  const [email, password, secret] = requireEnv("E2E_2FA_EMAIL", "E2E_2FA_PASSWORD", "E2E_2FA_TOTP_SECRET");
  await submitPassword(page, email, password);
  await submitTotp(page, secret);
  await expectSignedIn(page, email);
});

test("login with a recovery code lands on /library", async ({ page }) => {
  const [email, password, codes] = requireEnv("E2E_2FA_EMAIL", "E2E_2FA_PASSWORD", "E2E_2FA_RECOVERY_CODES");
  await submitPassword(page, email, password);
  await submitRecoveryCode(page, codes.split(/[,\s]+/)[0]);
  await expectSignedIn(page, email);
});

test("logout ends the session and a protected route goes to /login", async ({ page }) => {
  const [email, password] = requireEnv("E2E_EMAIL", "E2E_PASSWORD");
  await submitPassword(page, email, password);
  await expectSignedIn(page, email);

  const loggedOut = page.waitForResponse(
    (r) => r.url() === `${cfg.apiUrl}/account/logout` && r.request().method() === "POST"
  );
  // Logout reloads the app, which probes the session again. Wait for that probe, or expectSignedOut() can pick it up
  // instead of its own and fail because the body went away with the page.
  const reloaded = page.waitForResponse((r) => r.url().startsWith(`${cfg.apiUrl}/auth/isAuthenticated`));
  // The shell also has a logout link in its phone nav, hidden at this viewport.
  const logout = page.getByRole("link", { name: /(Logout|Wyloguj)$/ }).filter({ visible: true });
  await logout.click();
  expect((await loggedOut).status()).toBe(204);
  await (await reloaded).finished();
  await expect(logout).toHaveCount(0);
  await expectSignedOut(page);

  // /login only passes through: it starts PKCE at once, and the API answers with the sign-in screen.
  const visited = [];
  page.on("framenavigated", (frame) => {
    if (frame === page.mainFrame()) visited.push(new URL(frame.url()).pathname);
  });
  await page.goto("/account/manage");
  await expectSignInScreen(page);
  expect(visited).toContain("/login");
});

// Last on purpose: it leaves the 2FA account with a password nobody knows until the account is seeded again.
test("forgot password, reset, login with the new password", async ({ page }) => {
  const [email, secret] = requireEnv("E2E_2FA_EMAIL", "E2E_2FA_TOTP_SECRET");
  const settings = mailSettings();
  // Real delivery is slower than the sink: the wait for the mail alone may take 60 s.
  if (settings.mode === "imap") test.setTimeout(150_000);
  const newPassword = `Aa1!${randomBytes(18).toString("base64url")}`;

  const since = new Date();
  await requestPasswordReset(page, email);
  const link = await waitForResetLink({ settings, to: email, since, clientUrl: cfg.clientUrl });
  await resetPassword(page, link, email, newPassword);

  await submitPassword(page, email, newPassword);
  await submitTotp(page, secret);
  await expectSignedIn(page, email);
});
