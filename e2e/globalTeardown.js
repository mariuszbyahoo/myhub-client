import { cfg } from "./helpers/env.js";
import { cleanupDatabase } from "./helpers/cleanup.js";
import { archiveOneTimePricesOnProduct, deleteCustomersByEmail } from "./helpers/stripe.js";

// Runs once after the whole suite (pass OR fail). Leaves the shared ppp tenant clean: no left-over
// one-time prices polluting the /subscribe dropdown, no piled-up test customers / registered users /
// fixture videos. Each concern is guarded so a missing key or a transient error can't fail the run.
export default async function globalTeardown() {
  if (cfg.stripeKey) {
    try {
      const archived = archiveOneTimePricesOnProduct(cfg.stripeProduct);
      console.log(`[teardown] archived ${archived} stale one-time price(s) on ${cfg.stripeProduct}`);
    } catch (e) {
      console.log(`[teardown] price-archive skipped: ${e.message}`);
    }
    for (const account of ["buyer", "subscriber"]) {
      try {
        const n = deleteCustomersByEmail(cfg[account].email);
        if (n) console.log(`[teardown] deleted ${n} Stripe customer(s) for the ${account}`);
      } catch (e) {
        console.log(`[teardown] customer-cleanup skipped for the ${account}: ${e.message}`);
      }
    }
  } else {
    console.log("[teardown] STRIPE_TEST_KEY unset — skipping Stripe cleanup");
  }

  try {
    cleanupDatabase();
    console.log("[teardown] ppp-db test rows cleaned");
  } catch (e) {
    console.log(`[teardown] db cleanup skipped: ${e.message}`);
  }
}
