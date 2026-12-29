import { apiOrigin as configuredApiOrigin } from "./config";

// ─────────────────────────────────────────────────────────────────────────────────────────────────
// followNext — the ONLY place the account module leaves the SPA for a URL the API returned.
//
// After `signed_in` with a login_challenge, the API returns `next`: an absolute
// `{ApiUrl}/auth/authorize?...` built server-side (design §2.4). The server never echoes a client URL,
// but the SPA still checks: `next` is followed only when `new URL(next).origin === apiOrigin`. Anything
// else — another origin, a sibling subdomain, http instead of https, a javascript:/data: URL, garbage —
// is refused and the caller falls back to its normal login() flow.
// ─────────────────────────────────────────────────────────────────────────────────────────────────

/** True when `next` is an absolute URL on exactly the API origin. */
export function isAllowedNext(next, apiOrigin = configuredApiOrigin()) {
  if (typeof next !== "string" || !next || !apiOrigin) return false;
  let url;
  try {
    url = new URL(next); // no base: a relative `next` throws and is refused
  } catch {
    return false;
  }
  return url.origin === apiOrigin;
}

/**
 * Navigate to `next` with location.assign when it is allowed. Returns true when it navigated, false
 * when it refused (the caller decides what to do instead).
 */
export function followNext(next, { apiOrigin = configuredApiOrigin(), assign } = {}) {
  if (!isAllowedNext(next, apiOrigin)) return false;
  const go = assign || ((u) => window.location.assign(u));
  go(new URL(next).href);
  return true;
}

export default followNext;
