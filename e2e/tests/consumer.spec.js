import { test, expect } from "@playwright/test";
import { cfg } from "../helpers/env.js";
import { login, registerAndConfirm, playbackStatus, uniqueEmail, expectLoggedIn } from "../helpers/auth.js";
import { dbScalar } from "../helpers/db.js";
import {
  ensureBuyer, ensurePremiumVideo, waitForEntitlement,
  ensureSubscriptionPlan, ensureSubscriber, waitForDeferredSubscription,
  waitForImmediateSubscription, setCoolingOffMode, COOLING_OFF,
} from "../helpers/fixtures.js";
import { payStripeCheckout } from "../helpers/stripe.js";

// Consumer journeys T1-T8 (spec: ppp_test_suite.md). T1-T4 are independent; single worker.
// The seeded premium video the consumer owns (fixture entitlement).
const OWNED_VIDEO = "d0050000-0000-0000-0000-000000000001";

test("T1 — register a new user, confirm in ppp-db, then log in", async ({ page }) => {
  // REGISTER_PASS must satisfy the Identity password policy (uppercase required).
  const ts = Date.now();
  const email = uniqueEmail(ts);
  await registerAndConfirm(page, email, cfg.registerPass);
  // the row exists + is now confirmed in ppp-db
  const confirmed = dbScalar(`SELECT "EmailConfirmed" FROM "AspNetUsers" WHERE lower("Email")=lower('${email}')`);
  expect(confirmed).toBe("t");
  // and can log in (lands authenticated; /sign-in-landing is transient -> redirects home)
  await login(page, email, cfg.registerPass);
  await expectLoggedIn(page, email);
});

test("T2 — seeded consumer logs in via OAuth PKCE (SignInLandingComponent mounts)", async ({ page }) => {
  await login(page, cfg.consumer.email, cfg.consumer.pass);
  await expectLoggedIn(page, cfg.consumer.email);
  // the JWT-bearing stac cookie authorizes a protected call (not 401)
  const status = await playbackStatus(page, OWNED_VIDEO);
  expect(status).not.toBe(401);
});

test("T3 — subscriber is authorized to play a library video (200)", async ({ page }) => {
  await login(page, cfg.consumer.email, cfg.consumer.pass);
  const status = await playbackStatus(page, OWNED_VIDEO);
  expect(status).toBe(200);
});

test("T4 — a fresh non-subscriber is blocked from a premium video (403)", async ({ page }) => {
  const ts = Date.now();
  const email = uniqueEmail(ts);
  await registerAndConfirm(page, email, cfg.registerPass);
  await login(page, email, cfg.registerPass);
  const status = await playbackStatus(page, OWNED_VIDEO);
  expect(status).toBe(403);
});

// ── One-time purchase journeys (T5-T7): a non-sub buyer, premium videos X (buys) + Y (unowned control).
// Real hosted-checkout 4242 -> webhook round-trip through hooks.ppp -> entitlement in ppp-db (NOT mocked).
// This is the live bug #4 coverage (uppercased JWT nameid vs lowercase stored UserId, real Postgres).
const VIDX = "a1050000-0000-0000-0000-000000000001"; // buyer purchases this
const VIDY = "a1050000-0000-0000-0000-000000000002"; // unowned control

test.describe.serial("one-time purchase (T5-T7)", () => {
  test.beforeAll(() => {
    ensureBuyer(); // fresh non-sub buyer + real Stripe customer; entitlements wiped
    ensurePremiumVideo(VIDX, "PPP premium X (e2e)");
    ensurePremiumVideo(VIDY, "PPP premium Y (e2e)");
  });

  test("T5 — buy one-time premium (BuyButton -> Stripe 4242 -> entitlement written via hooks.ppp)", async ({ page }) => {
    await login(page, cfg.buyer.email, cfg.buyer.pass); // lands on the branded library ("/")
    // buy from the "Szkolenia premium" row: the tile for X carries the red-pixel "Kup dostęp" CTA
    const tile = page.locator(".powalka-tile", { hasText: "PPP premium X (e2e)" });
    await tile.getByText(/Kup dostęp|Buy access/i).click({ timeout: 30000 });
    await payStripeCheckout(page);
    // the webhook (Stripe -> hooks.ppp -> mailbox -> rabbit -> consumer) writes the entitlement
    expect(await waitForEntitlement(page, cfg.buyer.id, VIDX)).toBe(true);
  });

  test("T6 — owned premium plays (bug #4: real Postgres + webhook via hooks.ppp)", async ({ page }) => {
    await login(page, cfg.buyer.email, cfg.buyer.pass);
    expect(await playbackStatus(page, VIDX)).toBe(200);
  });

  test("T7 — a different premium (unowned) stays blocked", async ({ page }) => {
    await login(page, cfg.buyer.email, cfg.buyer.pass);
    expect(await playbackStatus(page, VIDY)).toBe(403);
  });
});

// KAN-29: cooling-off is now per-instance configuration and OFF by default, so this is no longer the
// "default subscribe path" — the instance has to be switched into DelayedAccess for it to exist at
// all. What it drives is unchanged: the DEFERRED flow, where the webhook writes a FUTURE subscription
// window + schedules a Hangfire CreateDeferredSubscription job rather than granting immediate library
// access. There is also no decline checkbox to leave unchecked any more; the MODE decides the flow.
test.describe.serial("subscribe (T8, cooling-off deferred — DelayedAccess)", () => {
  test.beforeAll(async ({ browser }) => {
    ensureSubscriptionPlan(); // the /subscribe price dropdown reads the SubscriptionPlans row
    ensureSubscriber(); // fresh plain user + Stripe customer; subscription/hangfire reset
    await setCoolingOffMode(browser, COOLING_OFF.DelayedAccess, 14);
  });

  // Leave the instance as a fresh one ships, so a later spec/run is not silently changed by this one.
  test.afterAll(async ({ browser }) => {
    await setCoolingOffMode(browser, COOLING_OFF.None);
  });

  test("T8 — subscribe under DelayedAccess schedules the deferred subscription", async ({ page }) => {
    await login(page, cfg.subscriber.email, cfg.subscriber.pass);
    // client-side nav (the real prospect flow) so the AuthContext state survives — a full-page goto
    // reloads and races the auth re-check, dropping to the "register" branch.
    await page.locator('a[href="/subscribe"]').first().click({ timeout: 20000 });
    await page.waitForURL(/\/subscribe/i);
    // isAuthenticated -> the invoice-address form renders; select the (recurring) plan first
    await page.locator(".MuiSelect-select").first().click();
    await page.locator('li[role="option"]').first().click();
    await page.locator('input[name="firstName"]').waitFor({ state: "visible", timeout: 20000 });
    await page.fill('input[name="firstName"]', "Piotr");
    await page.fill('input[name="lastName"]', "Powalka");
    await page.fill('input[name="street"]', "Testowa");
    await page.fill('input[name="houseNo"]', "10");
    await page.fill('input[name="appartmentNo"]', "2");
    await page.fill('input[name="postCode"]', "00-001");
    await page.fill('input[name="city"]', "Warszawa");
    await page.fill('input[name="country"]', "Polska").catch(() => {});
    // No checkbox to tick: in DelayedAccess the window is the point, so there is nothing to waive and
    // the client sends hasDeclinedCoolingOffPeriod=false purely from the mode.
    await expect(page.locator('input[name="waiverAccepted"]')).toHaveCount(0);
    await page.locator('form button[type="submit"]').click({ timeout: 20000 });
    await payStripeCheckout(page);
    // deferred: FUTURE window + a scheduled Hangfire CreateDeferredSubscription job (via hooks.ppp webhook)
    expect(await waitForDeferredSubscription(page, cfg.subscriber.id)).toBe(true);
    // ...and the post-purchase screen may promise the window, because this buyer really has one.
    await expect(page.getByText(/14-day|14 dni|14-dniowego/i).first()).toBeVisible({ timeout: 20000 });
  });
});

// T9 — THE DEFAULT INSTANCE (cooling-off None). The acceptance criterion of KAN-29: a purchase must
// grant access at once AND the app must make no withdrawal promise it cannot keep. Asserted by
// ABSENCE in the DOM, not by eyeballing the screen.
test.describe.serial("subscribe (T9, cooling-off OFF — the shipped default)", () => {
  test.beforeAll(async ({ browser }) => {
    ensureSubscriptionPlan();
    ensureSubscriber();
    await setCoolingOffMode(browser, COOLING_OFF.None);
  });

  test("T9 — subscribe with cooling-off OFF grants access immediately and promises no 14-day window", async ({ page }) => {
    await login(page, cfg.subscriber.email, cfg.subscriber.pass);
    await page.locator('a[href="/subscribe"]').first().click({ timeout: 20000 });
    await page.waitForURL(/\/subscribe/i);

    // Nothing on the subscribe page may mention a withdrawal right on this instance.
    await expect(page.locator('input[name="waiverAccepted"]')).toHaveCount(0);
    await expect(page.getByText(/withdraw|odstąp/i)).toHaveCount(0);

    await page.locator(".MuiSelect-select").first().click();
    await page.locator('li[role="option"]').first().click();
    await page.locator('input[name="firstName"]').waitFor({ state: "visible", timeout: 20000 });
    await page.fill('input[name="firstName"]', "Piotr");
    await page.fill('input[name="lastName"]', "Powalka");
    await page.fill('input[name="street"]', "Testowa");
    await page.fill('input[name="houseNo"]', "10");
    await page.fill('input[name="appartmentNo"]', "2");
    await page.fill('input[name="postCode"]', "00-001");
    await page.fill('input[name="city"]', "Warszawa");
    await page.fill('input[name="country"]', "Polska").catch(() => {});
    await page.locator('form button[type="submit"]').click({ timeout: 20000 });
    await payStripeCheckout(page);

    // Immediate: a live window and NO deferred Hangfire job.
    expect(await waitForImmediateSubscription(page, cfg.subscriber.id)).toBe(true);

    // The post-purchase screen: no 14-day promise, no withdraw affordance, no EU-law link.
    await expect(page.getByText(/payment succe|płatność/i).first()).toBeVisible({ timeout: 30000 });
    await expect(page.getByText(/14-day|14 dni|14-dniowego/i)).toHaveCount(0);
    await expect(page.getByText(/withdraw|odstąp/i)).toHaveCount(0);
    await expect(page.locator('a[href*="europa.eu"]')).toHaveCount(0);
  });
});
