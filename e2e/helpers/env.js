// Config of the ppp suite and full-e2e-dashboard.mjs (names: ../README.md). Public hosts and non-secret ids default to
// ppp. Passwords, account e-mails, the SSH target and the database user and name have no default: each is a getter, so
// a script fails only for a value it actually reads.

/** The named variables, trimmed. Fails with the names of the missing ones, never with a value. */
export function requireEnv(...names) {
  const missing = names.filter((name) => !process.env[name]?.trim());
  if (missing.length) throw new Error(`missing environment variables: ${missing.join(", ")} (see e2e/README.md)`);
  return names.map((name) => process.env[name].trim());
}

const required = (name) => requireEnv(name)[0];

const API_ADDRESS = process.env.PPP_API_ADDRESS || "api.ppp.myhub.com.pl";

export const cfg = {
  baseURL: process.env.PPP_BASE_URL || "https://ppp.myhub.com.pl",
  apiBase: `https://${API_ADDRESS}`,
  // What the SPA sends with every write; the API answers 403 csrf_failed without it.
  spaHeaders: { Origin: new URL(process.env.PPP_BASE_URL || "https://ppp.myhub.com.pl").origin, "X-CSRF": "1" },
  // Creator/admin, seeded when the API boots (CREATOR_PASS is its ADMIN_PASSWORD).
  admin: {
    get email() { return required("ADMIN_EMAIL"); },
    get pass() { return required("CREATOR_PASS"); },
  },
  // Seeded consumer (confirmed, subscriber, 1 entitlement).
  consumer: {
    get email() { return required("CONSUMER_EMAIL"); },
    get pass() { return required("CONSUMER_PASS"); },
  },
  // Registration goes through the Identity password policy (an uppercase character is required); the seeded
  // consumer bypasses it via a direct DB hash.
  get registerBase() { return required("REGISTER_EMAIL_BASE"); },
  get registerPass() { return required("REGISTER_PASS"); },
  card: { number: "4242424242424242", exp: "12 / 34", cvc: "123" },
  // Payment fixtures (T5-T8, C4-C5). Shared test Stripe; STRIPE_TEST_KEY required to run them.
  get stripeKey() { return process.env.STRIPE_TEST_KEY || ""; },
  stripeProduct: process.env.PPP_STRIPE_PRODUCT || "prod_PLACEHOLDER",
  subPriceId: process.env.PPP_SUB_PRICE || "price_PLACEHOLDER", // 21 PLN recurring
  // Dedicated non-subscriber buyer for the one-time-purchase journeys (seeded per run, entitlements wiped).
  buyer: {
    get email() { return required("PPP_BUYER_EMAIL"); },
    get pass() { return required("PPP_BUYER_PASS"); },
    id: "b0050000-0000-0000-0000-000000000001",
  },
  // Dedicated plain user for the subscribe journey (fresh Stripe customer, subscription/hangfire reset).
  subscriber: {
    get email() { return required("PPP_SUB_EMAIL"); },
    get pass() { return required("PPP_SUB_PASS"); },
    id: "c0060000-0000-0000-0000-000000000001",
  },
  // OAuth-security tests (security.spec.js). The stac's audience is the client id UPPERCASED (as
  // JwtGenerator emits it); the issuer is the API url. PPP_JWT_SECRET (the api's JWTSecretKey) is only
  // needed to forge a REAL-signed-but-expired token for the lifetime check — those tests skip if unset.
  clientIdAud: (process.env.PPP_CLIENT_ID || "d217f365-01d0-4e26-b49c-673e1a54065f").toUpperCase(),
  jwtSecret: process.env.PPP_JWT_SECRET || "",
  // ppp-db assertions (T5-T8) — the spec's "ssh ... docker exec ppp-db psql".
  get ssh() { return required("PPP_SSH"); },
  get dbUser() { return required("PPP_DB_USER"); },
  get dbName() { return required("PPP_DB_NAME"); },
};
