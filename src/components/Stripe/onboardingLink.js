import { parseProblem } from "../../account";
import { authFetch } from "../Account/authSession";
import runtimeConfig from "../../runtimeConfig";

// Stripe Connect onboarding (razor-removal §2.2, RR-LW-06): ask the API for a one-time
// AccountLink and leave for it. Replaces the API's StripeOnboarding Razor page.

/** Route Stripe sends the admin to when an AccountLink expired (the API's refresh_url). */
export const STRIPE_ONBOARDING_REFRESH_PATH = "/admin/payments/onboarding-refresh";
/** The same screen's earlier route, still in links issued before the one above. */
export const LEGACY_STRIPE_ONBOARDING_REFRESH_PATH = "/stripeOnboardingRefresh";

export const isStripeOnboardingRefreshPath = (pathname) =>
  [STRIPE_ONBOARDING_REFRESH_PATH, LEGACY_STRIPE_ONBOARDING_REFRESH_PATH].some((path) =>
    pathname.toLowerCase().startsWith(path.toLowerCase())
  );

const STRIPE_CONNECT_PREFIX = "https://connect.stripe.com/";

/** The response is not trusted to send the admin anywhere but Stripe's hosted onboarding. */
export const isStripeOnboardingUrl = (url) => typeof url === "string" && url.startsWith(STRIPE_CONNECT_PREFIX);

let inFlight = null;

async function requestAndLeave() {
  let response;
  try {
    // authFetch, not accountApi: this endpoint authenticates with the access-token cookie, so an expired
    // one must be refreshed and the call retried.
    response = await authFetch(`https://${runtimeConfig.apiAddress}/StripeAccounts/onboarding-link`, {
      method: "POST",
    });
  } catch (err) {
    console.error("Could not request the Stripe onboarding link:", err);
    return { ok: false, status: null };
  }
  if (!response.ok) {
    const { status, code } = await parseProblem(response);
    return { ok: false, status: code === "stripe_integration" ? code : status };
  }
  const body = await response.json().catch(() => null);
  if (!isStripeOnboardingUrl(body?.url)) {
    console.error("Refused a Stripe onboarding link that is not on connect.stripe.com");
    return { ok: false, status: "stripe_integration" };
  }
  window.location.assign(body.url);
  return { ok: true };
}

/**
 * Navigate to a fresh Stripe onboarding link. Resolves to { ok: true } once the browser is leaving, or
 * { ok: false, status } where status is what /error?status= takes (null: no answer). Never rejects.
 * Concurrent callers share one request: without a stored account, each call creates a Stripe account.
 */
export function openStripeOnboarding() {
  if (!inFlight) {
    inFlight = requestAndLeave().finally(() => {
      inFlight = null;
    });
  }
  return inFlight;
}
