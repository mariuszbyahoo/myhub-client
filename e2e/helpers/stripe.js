import { execFileSync } from "node:child_process";
import { cfg } from "./env.js";

// Shared TEST Stripe account. STRIPE_TEST_KEY must be set for the payment journeys.
// The key is passed via the STRIPE_API_KEY env var, NOT an --api-key argv flag: on a non-zero exit
// execFileSync throws an error whose message echoes the full argv, so a flag would leak the secret
// into logs. As an env var it never appears in argv (or in the thrown error).
function stripe(args) {
  if (!cfg.stripeKey) throw new Error("STRIPE_TEST_KEY env is required for the payment journeys (T5-T8, C4-C5)");
  return JSON.parse(stripeRaw(args));
}

// Raw exec (no JSON.parse) for destructive commands like `customers delete --confirm`, which print a
// non-JSON confirmation banner to stdout. Same env-var key passing (no secret in argv).
function stripeRaw(args) {
  if (!cfg.stripeKey) throw new Error("STRIPE_TEST_KEY env is required for the payment journeys (T5-T8, C4-C5)");
  return execFileSync("stripe", args, {
    encoding: "utf8",
    env: { ...process.env, STRIPE_API_KEY: cfg.stripeKey },
  });
}

// One-time price on the demo product -> price id.
export function createOneTimePrice(amountMinor = 1500, currency = "pln") {
  return stripe([
    "prices", "create",
    "-d", `unit_amount=${amountMinor}`,
    "-d", `currency=${currency}`,
    "-d", `product=${cfg.stripeProduct}`,
  ]).id;
}

// A Stripe customer -> customer id (so CreateContentSession/subscribe has a non-null StripeCustomerId).
export function createCustomer(email) {
  return stripe(["customers", "create", "-d", `email=${email}`]).id;
}

// ── Teardown helpers ──────────────────────────────────────────────────────────
// The one-time content prices the suite creates (T5-T7 + C4) live on the SAME Stripe product as the
// recurring subscription (cfg.stripeProduct). FetchSubscriptionPlan returns ALL active prices on that
// product, so every left-over one-time price shows up in the /subscribe dropdown. Archive them so the
// dropdown is left with only the recurring plan. Also cleans historical accumulation from prior runs.
// Returns the number of prices archived.
export function archiveOneTimePricesOnProduct(productId = cfg.stripeProduct) {
  const list = stripe(["prices", "list", "--product", productId, "--limit", "100"]);
  const stale = (list.data || []).filter((p) => p.active && p.type === "one_time");
  for (const p of stale) stripe(["prices", "update", p.id, "-d", "active=false"]);
  return stale.length;
}

// Delete every Stripe test customer with the given email (ensureBuyer/ensureSubscriber create a fresh
// one each run, so they pile up). Returns the number deleted.
export function deleteCustomersByEmail(email) {
  const list = stripe(["customers", "list", "--email", email, "--limit", "100"]);
  let n = 0;
  for (const c of list.data || []) {
    stripeRaw(["customers", "delete", c.id, "--confirm"]); // --confirm: skip the interactive TTY prompt; banner isn't JSON
    n++;
  }
  return n;
}

// Complete the Stripe hosted checkout with the 4242 test card. Returns once the browser leaves
// checkout.stripe.com (the payment settles server-side and the webhook fires to hooks.ppp regardless).
export async function payStripeCheckout(page) {
  await page.waitForURL(/checkout\.stripe\.com/i, { timeout: 30000 });
  await page.waitForTimeout(4000); // let the hosted form mount
  const fill = async (sel, val) => {
    const el = await page.$(sel);
    if (el) await el.fill(val).catch(() => {});
  };
  await fill('input[name="email"]', cfg.buyer.email);
  await fill('input[name="cardNumber"]', cfg.card.number);
  await fill('input[name="cardExpiry"]', cfg.card.exp);
  await fill('input[name="cardCvc"]', cfg.card.cvc);
  await fill('input[name="billingName"]', "PPP E2E");
  await fill('input[name="billingPostalCode"]', "00-001");
  await (await page.$('button[type="submit"], .SubmitButton'))?.click().catch(() => {});
  await page.waitForURL((u) => !String(u).includes("checkout.stripe.com"), { timeout: 60000 }).catch(() => {});
}
