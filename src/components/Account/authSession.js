// authSession.js: the ONE place the ClientApp refreshes its session (KAN-155).
//
// Every credentialed API call goes through authFetch(). It is deliberately framework-free (no React), so
// adminApi, fetchJson and plain helpers can use it as well as components. AuthContext subscribes to its
// events to keep the React auth state in sync.
//
// The server contract this module is written against (epic/auth-session, KAN-151/152/153, VERIFY KAN-218):
//   * POST /auth/token grant_type=refresh_token rotates the ltrt (HttpOnly cookie) and sets a new stac.
//     Replaying an already-rotated ltrt revokes the WHOLE family (no grace window). So two concurrent
//     refreshes with the same ltrt log the user out. Hence single-flight, inside the tab (one shared
//     promise) AND across tabs (Web Locks, as the cookie jar is shared by every tab).
//   * A failed refresh is 400 ({"error":"invalid_grant"} or "invalid refresh_token"). Both mean "logged
//     out". Any other failure (5xx, network) is transient and does NOT end the session.
//   * GET /auth/isAuthenticated is a side-effect-free status probe. It never refreshes. AuthContext calls
//     it and, on {isAuthenticated:false} while a session may still exist, asks this module to refresh.
//   * /Playback answers 401 to an ANONYMOUS visitor on a gated video. So a 401 is only a reason to
//     refresh when this browser HAD a session. Without one the 401 is returned to the caller untouched
//     (it shows its login/subscribe gate) and nothing navigates to /logout.
//   * The session lasts at most 8 h from login (no sliding). After that the refresh returns 400 and the
//     user is logged out cleanly, once, without a loop.
//
// "Had a session" cannot be read from the cookies (both are HttpOnly), so the module keeps a small
// marker in localStorage: set after every successful token response or a positive probe, removed on
// logout or a refresh that returned 400. It also stores when the next refresh is due, so a reload (or
// another tab) can resume the schedule.

import { apiFetch, withApiHeaders } from "../Helpers/apiFetch";
import runtimeConfig from "../../runtimeConfig";

const SESSION_KEY = "myhub.auth.session";
// Refresh this long before the access token expires (expires_in - 60 s).
export const REFRESH_LEAD_MS = 60 * 1000;
const LOCK_NAME = "myhub-auth-refresh";

const apiBase = () => `https://${runtimeConfig.apiAddress}`;

let inFlight = null; // the shared in-flight refresh promise (single-flight inside this tab)
let timer = null; // the proactive refresh timer
let generation = 0; // bumped on every successful refresh; lets a late 401 retry without refreshing again
const listeners = { tokens: new Set(), expired: new Set() };
let expiredSignalled = false; // "expired" fires once per session end, not once per failed caller

// ── session marker (localStorage) ──────────────────────────────────────────────────────────────────

function readMarker() {
  try {
    const raw = window.localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    return null;
  }
}

function writeMarker(marker) {
  try {
    window.localStorage.setItem(SESSION_KEY, JSON.stringify(marker));
  } catch {
    /* storage unavailable (private mode quota): the in-memory schedule still works for this tab */
  }
}

/** True when this browser had a session that a refresh may still restore. */
export function hasSession() {
  return readMarker() !== null;
}

/** Epoch ms when the next proactive refresh is due, or null when unknown. */
export function getRefreshDueAt() {
  const m = readMarker();
  return m && typeof m.refreshAt === "number" ? m.refreshAt : null;
}

/**
 * Record that the user is signed in. Called after a positive /auth/isAuthenticated probe: there is no
 * expires_in there, so a refresh time stored earlier is kept (and rescheduled), never invented.
 */
export function markSession() {
  const existing = readMarker();
  expiredSignalled = false;
  writeMarker({ refreshAt: existing?.refreshAt ?? null, updatedAt: Date.now() });
  if (existing?.refreshAt) armTimer(existing.refreshAt);
}

/** Forget the session: clears the marker and cancels the proactive refresh. Does not notify anyone. */
export function clearSession() {
  try {
    window.localStorage.removeItem(SESSION_KEY);
  } catch {
    /* ignore */
  }
  cancelTimer();
}

/**
 * Call after EVERY successful token response (authorization_code or refresh_token). Marks the session
 * and schedules the next refresh at expires_in - 60 s.
 */
export function onTokenResponse(data) {
  const expiresInSec = Number(data?.expires_in);
  // expires_in - 60 s; floored at half the lifetime so a very short-lived token can never make the
  // schedule spin (refresh -> due immediately -> refresh ...).
  const lifetimeMs = expiresInSec * 1000;
  const refreshAt =
    Number.isFinite(expiresInSec) && expiresInSec > 0
      ? Date.now() + Math.max(lifetimeMs - REFRESH_LEAD_MS, Math.floor(lifetimeMs / 2))
      : null;
  expiredSignalled = false;
  writeMarker({ refreshAt, updatedAt: Date.now() });
  if (refreshAt) armTimer(refreshAt);
  else cancelTimer();
}

// ── proactive schedule ─────────────────────────────────────────────────────────────────────────────

function cancelTimer() {
  if (timer) {
    clearTimeout(timer);
    timer = null;
  }
}

function armTimer(refreshAt) {
  cancelTimer();
  const delay = Math.max(0, refreshAt - Date.now());
  timer = setTimeout(() => {
    timer = null;
    runScheduledRefresh();
  }, delay);
}

async function runScheduledRefresh() {
  if (!hasSession()) return;
  const result = await refreshSession();
  if (!result.ok && result.loggedOut) signalExpired({ source: "scheduled" });
}

function isDue() {
  const due = getRefreshDueAt();
  return due !== null && Date.now() >= due;
}

/**
 * If the scheduled refresh time has passed (a throttled background tab, a laptop that slept), refresh
 * now, before the next call. Also waits for a refresh that is already running.
 */
export async function ensureFresh() {
  if (inFlight) {
    await inFlight;
    return;
  }
  if (hasSession() && isDue()) {
    const result = await refreshSession();
    if (!result.ok && result.loggedOut) signalExpired({ source: "scheduled" });
  }
}

// ── the refresh itself (single-flight) ─────────────────────────────────────────────────────────────

async function postRefresh() {
  const body = new URLSearchParams({
    grant_type: "refresh_token",
    client_id: runtimeConfig.clientId,
  });
  let res;
  try {
    res = await apiFetch(`${apiBase()}/auth/token`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body,
      credentials: "include",
    });
  } catch (err) {
    console.error("Session refresh failed (network):", err);
    return { ok: false, loggedOut: false };
  }
  if (res.ok) {
    let data = null;
    try {
      data = await res.json();
    } catch {
      data = null;
    }
    onTokenResponse(data);
    generation += 1;
    emit("tokens", data);
    return { ok: true, data };
  }
  if (res.status === 400) {
    // invalid_grant (family revoked) or "invalid refresh_token" (unknown/expired, incl. the 8 h cap).
    clearSession();
    return { ok: false, loggedOut: true };
  }
  console.error(`Session refresh failed: HTTP ${res.status}`);
  return { ok: false, loggedOut: false };
}

// Cross-tab: every tab sends the SAME ltrt cookie, so two tabs refreshing at once would replay it and
// revoke the family. Inside the lock, a tab first checks whether another tab already refreshed while
// it was waiting (the stored marker moved on); if so the new cookies are already in the shared jar.
async function refreshWithCrossTabLock() {
  const locks = typeof navigator !== "undefined" ? navigator.locks : undefined;
  if (!locks || typeof locks.request !== "function") return postRefresh();
  const before = readMarker()?.updatedAt ?? null;
  return locks.request(LOCK_NAME, async () => {
    const now = readMarker();
    if (now && now.updatedAt !== before && now.refreshAt && Date.now() < now.refreshAt) {
      // Another tab refreshed while this one waited for the lock. Re-arm and reuse its cookies.
      armTimer(now.refreshAt);
      generation += 1;
      emit("tokens", null);
      return { ok: true, data: null };
    }
    return postRefresh();
  });
}

/**
 * Refresh the session. Concurrent callers share ONE in-flight refresh. Resolves to
 * { ok: true, data } on success (data is the token response, or null when another tab refreshed),
 * { ok: false, loggedOut: true } when the server refused the refresh token (400), or
 * { ok: false, loggedOut: false } on a transient failure (network, 5xx).
 * Never rejects.
 */
export function refreshSession() {
  if (inFlight) return inFlight;
  inFlight = (async () => {
    try {
      return await refreshWithCrossTabLock();
    } catch (err) {
      console.error("Session refresh failed:", err);
      return { ok: false, loggedOut: false };
    } finally {
      inFlight = null;
    }
  })();
  return inFlight;
}

// ── the fetch every credentialed call goes through ─────────────────────────────────────────────────

/**
 * fetch() with the session handled: credentials are included, an overdue refresh runs first, and a 401
 * is answered with ONE refresh and ONE retry, but only when this browser had a session.
 *
 *   - 401 and no session: returned as-is. The caller shows its login/subscribe gate.
 *   - 401, refresh 400: the session is cleared, "expired" is emitted (AuthContext routes to login),
 *     and the original 401 is returned.
 *   - 401, refresh succeeded, retry still 401: same as above, no further retry.
 *   - 401, refresh failed transiently: the 401 is returned; the session is kept.
 *
 * Network errors reject, exactly like fetch().
 */
export async function authFetch(url, options = {}) {
  await ensureFresh();
  const opts = withApiHeaders({ credentials: "include", ...options });
  const sentAt = generation;
  const res = await fetch(url, opts);
  if (res.status !== 401 || !hasSession()) return res;

  // Sent with an access token that has since been replaced by a refresh another caller ran: retry with
  // the new one, no second refresh.
  if (generation === sentAt) {
    const result = await refreshSession();
    if (!result.ok) {
      if (result.loggedOut) signalExpired({ source: "request" });
      return res;
    }
  }
  const retried = await fetch(url, opts);
  if (retried.status === 401 && hasSession()) {
    clearSession();
    signalExpired({ source: "request" });
  }
  return retried;
}

// ── events ─────────────────────────────────────────────────────────────────────────────────────────

/**
 * Subscribe to "tokens" (a refresh succeeded; payload is the token response or null) or "expired"
 * (the session ended; payload { source: "request" | "scheduled" }). Returns an unsubscribe function.
 */
export function subscribe(event, handler) {
  listeners[event].add(handler);
  return () => listeners[event].delete(handler);
}

function signalExpired(payload) {
  if (expiredSignalled) return;
  expiredSignalled = true;
  emit("expired", payload);
}

function emit(event, payload) {
  for (const handler of Array.from(listeners[event])) {
    try {
      handler(payload);
    } catch (err) {
      console.error(`authSession ${event} handler failed:`, err);
    }
  }
}

// ── lifecycle ──────────────────────────────────────────────────────────────────────────────────────

/**
 * Start the browser hooks: refresh on tab focus/visibility when the scheduled time has passed, and
 * follow other tabs' refreshes and logouts. Returns a cleanup function. Called once by AuthProvider.
 */
export function startAuthSession() {
  const onWake = () => {
    if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
    ensureFresh();
  };
  const onStorage = (e) => {
    if (e.key !== SESSION_KEY) return;
    const m = readMarker();
    if (m?.refreshAt) armTimer(m.refreshAt);
    else cancelTimer();
  };
  window.addEventListener("focus", onWake);
  document.addEventListener("visibilitychange", onWake);
  window.addEventListener("storage", onStorage);
  const due = getRefreshDueAt();
  if (due) armTimer(due);
  return () => {
    window.removeEventListener("focus", onWake);
    document.removeEventListener("visibilitychange", onWake);
    window.removeEventListener("storage", onStorage);
    cancelTimer();
  };
}

/** Test hook: reset module state between tests. */
export function __resetForTests() {
  cancelTimer();
  inFlight = null;
  generation = 0;
  expiredSignalled = false;
  listeners.tokens.clear();
  listeners.expired.clear();
  try {
    window.localStorage.removeItem(SESSION_KEY);
  } catch {
    /* ignore */
  }
}
