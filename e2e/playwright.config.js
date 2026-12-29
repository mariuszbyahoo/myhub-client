import { defineConfig } from "@playwright/test";

// ppp demo E2E — runs against the LIVE ppp domain. Chromium needs --ignore-certificate-errors because
// the host's OCSP revocation server is unreachable (the LE cert is valid; only revocation lookup fails).
// Serial single-worker: the tests mutate shared ppp state (entitlements/subscription in ppp-db).
export default defineConfig({
  testDir: "./tests",
  testMatch: /.*\.spec\.js/,
  // After the whole suite (pass or fail): archive the one-time prices left on the subscription product
  // (else they pollute the /subscribe dropdown) and delete the test rows/customers the run created.
  globalTeardown: "./globalTeardown.js",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 150_000,
  expect: { timeout: 20_000 },
  reporter: [["list"]],
  use: {
    baseURL: process.env.PPP_BASE_URL || "https://ppp.myhub.com.pl",
    ignoreHTTPSErrors: true,
    headless: true,
    navigationTimeout: 45_000,
    actionTimeout: 25_000,
    launchOptions: { args: ["--ignore-certificate-errors"] },
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
  },
});
