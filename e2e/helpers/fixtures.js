import { dbExec, dbScalar } from "./db.js";
import { cfg } from "./env.js";
import { login } from "./auth.js";
import { createCustomer, createOneTimePrice } from "./stripe.js";

// Cooling-off is per-instance configuration and OFF by default (CoolingOffMode.None), so a test that
// needs the EU flow has to switch the instance into it first — the purchase flow no longer depends on
// which success URL the buyer lands on.
//
// Set through the ADMIN API, never with psql: SettingsService caches the settings row process-wide
// (IMemoryCache) and only its Update path invalidates that cache, so a direct DB write would not take
// effect until the API restarts.
export const COOLING_OFF = { None: "None", DelayedAccess: "DelayedAccess", ImmediateWithWaiver: "ImmediateWithWaiver" };

export async function setCoolingOffMode(browser, mode, days = 14) {
  const ctx = await browser.newContext({ baseURL: cfg.baseURL, ignoreHTTPSErrors: true });
  try {
    const page = await ctx.newPage();
    await login(page, cfg.admin.email, cfg.admin.pass);
    // PUT /Settings REPLACES the whole model — read-modify-write, or every other setting resets.
    const current = await page.request.get(`${cfg.apiBase}/Settings`);
    const model = current.ok() ? await current.json() : {};
    const res = await page.request.put(`${cfg.apiBase}/Settings`, {
      headers: cfg.spaHeaders,
      data: { ...model, coolingOffMode: mode, coolingOffDays: days },
    });
    if (!res.ok()) throw new Error(`Could not set cooling-off mode to ${mode}: HTTP ${res.status()}`);
  } finally {
    await ctx.close();
  }
}

// Seed a fresh non-subscriber buyer with a real Stripe customer; wipe its entitlements so re-runs start
// from "owns nothing". Password hash is copied from the seeded consumer — no secret to embed.
export function ensureBuyer() {
  const cus = createCustomer(cfg.buyer.email);
  const em = cfg.buyer.email.replace(/'/g, "''");
  dbExec(`
    INSERT INTO "AspNetUsers"
      ("Id","StripeCustomerId","SubscriptionStartDateUTC","SubscriptionEndDateUTC","HangfireJobId",
       "UserName","NormalizedUserName","Email","NormalizedEmail","EmailConfirmed","PasswordHash",
       "SecurityStamp","ConcurrencyStamp","PhoneNumber","PhoneNumberConfirmed","TwoFactorEnabled",
       "LockoutEnd","LockoutEnabled","AccessFailedCount")
    SELECT '${cfg.buyer.id}','${cus}', now()-interval '100 days', now()-interval '70 days', NULL,
       '${em}', upper('${em}'), '${em}', upper('${em}'), true,
       (SELECT "PasswordHash" FROM "AspNetUsers" WHERE lower("Email")=lower('${cfg.consumer.email}')),
       gen_random_uuid()::text, gen_random_uuid()::text, NULL, false, false, NULL, true, 0
    ON CONFLICT ("Id") DO UPDATE SET "StripeCustomerId"='${cus}', "EmailConfirmed"=true,
       "SubscriptionStartDateUTC"=now()-interval '100 days', "SubscriptionEndDateUTC"=now()-interval '70 days',
       "HangfireJobId"=NULL;
    INSERT INTO "AspNetUserRoles" ("UserId","RoleId")
      SELECT '${cfg.buyer.id}', r."Id" FROM "AspNetRoles" r WHERE r."Name"='nonsubscriber' ON CONFLICT DO NOTHING;
    DELETE FROM "Entitlements" WHERE lower("UserId")=lower('${cfg.buyer.id}');
  `);
  return cus;
}

// Seed a premium (HLS-metadata) video + an active ContentPrice mapped to it via a fresh Stripe one-time
// price. Idempotent: replaces any existing ContentPrice for the target. Returns the Stripe price id.
export function ensurePremiumVideo(videoId, name) {
  const priceId = createOneTimePrice(1500);
  dbExec(`
    INSERT INTO "VideosMetadata"
      ("Id","Name","Description","Length","ThumbnailName","BlobUrl","VideoType","CreatedOn","HlsMasterPlaylistPath","VideoFormat")
    VALUES ('${videoId}','${name}','e2e premium','00:00:05','t.jpg','','Premium', now(), 'videos/${videoId}/master.m3u8', 0)
    ON CONFLICT ("Id") DO NOTHING;
    DELETE FROM "ContentPrices" WHERE "TargetType"=0 AND "TargetId"='${videoId}';
    INSERT INTO "ContentPrices" ("Id","StripePriceId","TargetType","TargetId","Active")
    VALUES (gen_random_uuid(), '${priceId}', 0, '${videoId}', true);
  `);
  return priceId;
}

// Seed a premium (HLS-metadata) video with NO ContentPrice — so the admin sets the price via the UI (C4).
export function ensureVideoNoPrice(videoId, name) {
  dbExec(`
    INSERT INTO "VideosMetadata"
      ("Id","Name","Description","Length","ThumbnailName","BlobUrl","VideoType","CreatedOn","HlsMasterPlaylistPath","VideoFormat")
    VALUES ('${videoId}','${name}','e2e','00:00:05','t.jpg','','Premium', now(), 'videos/${videoId}/master.m3u8', 0)
    ON CONFLICT ("Id") DO NOTHING;
    DELETE FROM "ContentPrices" WHERE "TargetType"=0 AND "TargetId"='${videoId}';
  `);
}

// Poll ppp-db until the given user owns the target (the webhook round-trip through hooks.ppp), or timeout.
export async function waitForEntitlement(page, userId, targetId, timeoutMs = 75000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const n = dbScalar(
      `SELECT count(*) FROM "Entitlements" WHERE lower("UserId")=lower('${userId}') AND "TargetId"='${targetId}'`
    );
    if (n === "1") return true;
    await page.waitForTimeout(3000);
  }
  return false;
}

// Poll ppp-db until the user has an active (open-window) subscription, or timeout.
export async function waitForSubscription(page, email, timeoutMs = 75000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const active = dbScalar(
      `SELECT ("SubscriptionStartDateUTC" <= now() AND "SubscriptionEndDateUTC" > now())
       FROM "AspNetUsers" WHERE lower("Email")=lower('${email}')`
    );
    if (active === "t") return true;
    await page.waitForTimeout(3000);
  }
  return false;
}

// The subscription product must be registered (the /subscribe price dropdown reads it) — seed idempotently.
export function ensureSubscriptionPlan() {
  dbExec(
    `INSERT INTO "SubscriptionPlans" ("StripeProductId","Name","Description")
     VALUES ('${cfg.stripeProduct}','PPP Subscription','e2e') ON CONFLICT ("StripeProductId") DO NOTHING;`
  );
}

// Seed a fresh plain (non-sub) user with a real Stripe customer; reset any subscription window / Hangfire
// job so re-runs start from "not subscribed". Password copied from the seeded consumer.
export function ensureSubscriber() {
  const cus = createCustomer(cfg.subscriber.email);
  const em = cfg.subscriber.email.replace(/'/g, "''");
  dbExec(`
    INSERT INTO "AspNetUsers"
      ("Id","StripeCustomerId","SubscriptionStartDateUTC","SubscriptionEndDateUTC","HangfireJobId",
       "UserName","NormalizedUserName","Email","NormalizedEmail","EmailConfirmed","PasswordHash",
       "SecurityStamp","ConcurrencyStamp","PhoneNumber","PhoneNumberConfirmed","TwoFactorEnabled",
       "LockoutEnd","LockoutEnabled","AccessFailedCount")
    SELECT '${cfg.subscriber.id}','${cus}', now()-interval '100 days', now()-interval '70 days', NULL,
       '${em}', upper('${em}'), '${em}', upper('${em}'), true,
       (SELECT "PasswordHash" FROM "AspNetUsers" WHERE lower("Email")=lower('${cfg.consumer.email}')),
       gen_random_uuid()::text, gen_random_uuid()::text, NULL, false, false, NULL, true, 0
    ON CONFLICT ("Id") DO UPDATE SET "StripeCustomerId"='${cus}', "EmailConfirmed"=true,
       "SubscriptionStartDateUTC"=now()-interval '100 days', "SubscriptionEndDateUTC"=now()-interval '70 days',
       "HangfireJobId"=NULL;
    INSERT INTO "AspNetUserRoles" ("UserId","RoleId")
      SELECT '${cfg.subscriber.id}', r."Id" FROM "AspNetRoles" r WHERE r."Name"='nonsubscriber' ON CONFLICT DO NOTHING;
  `);
  return cus;
}

// Cooling-off (deferred) subscription: the webhook sets a FUTURE window + schedules a Hangfire
// CreateDeferredSubscription job + records HangfireJobId. Poll ppp-db until that's true.
// Only reachable with the instance in DelayedAccess — see setCoolingOffMode.
export async function waitForDeferredSubscription(page, id, timeoutMs = 90000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const row = dbScalar(
      `SELECT ("HangfireJobId" IS NOT NULL AND "SubscriptionStartDateUTC" > now())::text
       FROM "AspNetUsers" WHERE lower("Id")=lower('${id}')`
    );
    if (row === "true") return true;
    await page.waitForTimeout(3000);
  }
  return false;
}

// The DEFAULT (cooling-off None) subscription: access is immediate, so the window starts now-ish and
// there is no deferred Hangfire job at all. The opposite assertion to waitForDeferredSubscription —
// used to prove the default path does not withhold what the buyer just paid for.
export async function waitForImmediateSubscription(page, id, timeoutMs = 90000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const row = dbScalar(
      `SELECT ("HangfireJobId" IS NULL AND "SubscriptionStartDateUTC" <= now()
               AND "SubscriptionEndDateUTC" > now())::text
       FROM "AspNetUsers" WHERE lower("Id")=lower('${id}')`
    );
    if (row === "true") return true;
    await page.waitForTimeout(3000);
  }
  return false;
}
