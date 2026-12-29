import { defineConfig } from "@playwright/test";
import { cfg } from "./helpers/env.js";

// Separate from ../playwright.config.js on purpose: that one targets the ppp demo tenant, and its global teardown
// deletes rows in the ppp database and archives Stripe prices. Nothing here may trigger it.

// Serial, no retries: the scenarios use up server state (a recovery code, the account's password) and the API
// rate-limits sign-ins, so a blind retry would fail for a different reason than the first attempt.
export default defineConfig({
  testDir: ".",
  outputDir: "../test-results/auth-smoke",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 90_000,
  expect: { timeout: 15_000 },
  reporter: [["list"]],
  use: {
    baseURL: cfg.clientUrl,
    // Only for a local stack with development certificates; a deployed host must have a valid one.
    ignoreHTTPSErrors: cfg.isLocal,
    navigationTimeout: 30_000,
    actionTimeout: 15_000,
    screenshot: "only-on-failure",
    // A trace records the typed passwords, codes and reset links, so it stays off.
    trace: "off",
  },
});
