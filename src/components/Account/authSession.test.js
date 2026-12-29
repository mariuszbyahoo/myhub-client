// KAN-155: the one auth module. Acceptance: the scheduled refresh fires; N concurrent 401s -> exactly one
// refresh call; a refused refresh -> the logout path; the retry happens once, never in a loop. Plus the
// KAN-218 rules: a 401 without a session never refreshes, a transient failure keeps the session, and an
// overdue refresh (throttled tab, focus after sleep) runs before the next call.
import {
  REFRESH_LEAD_MS,
  __resetForTests,
  authFetch,
  getRefreshDueAt,
  hasSession,
  markSession,
  onTokenResponse,
  refreshSession,
  startAuthSession,
  subscribe,
} from "./authSession";
import runtimeConfig from "../../runtimeConfig";

const API = `https://${runtimeConfig.apiAddress}`;
const res = (status, body = null) => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => body,
});
const TOKEN = { access_token: "header.payload.sig", expires_in: 3600 };

// A controllable fetch: /auth/token answers from `refreshReplies`, everything else from `apiReplies`
// (the last entry repeats). A refresh can be held open with `holdRefresh` to create real concurrency.
let refreshReplies;
let apiReplies;
let releaseRefresh;
let holdRefresh;
const tokenCalls = () => global.fetch.mock.calls.filter(([u]) => String(u).includes("/auth/token"));
const apiCalls = () => global.fetch.mock.calls.filter(([u]) => String(u).includes("/api/thing"));
const next = (q) => (q.length > 1 ? q.shift() : q[0]);

let expired;
let tokens;

beforeEach(() => {
  __resetForTests();
  refreshReplies = [res(200, TOKEN)];
  apiReplies = [res(200, { ok: true })];
  holdRefresh = false;
  global.fetch = jest.fn((url) => {
    if (String(url).includes("/auth/token")) {
      const reply = next(refreshReplies);
      if (!holdRefresh) return Promise.resolve(reply);
      return new Promise((resolve) => {
        releaseRefresh = () => resolve(reply);
      });
    }
    return Promise.resolve(next(apiReplies));
  });
  expired = [];
  tokens = [];
  subscribe("expired", (e) => expired.push(e));
  subscribe("tokens", (d) => tokens.push(d));
});

afterEach(() => {
  jest.useRealTimers();
  __resetForTests();
  delete navigator.locks;
});

const signIn = () => onTokenResponse(TOKEN);
const flush = () => new Promise((r) => setTimeout(r, 0));

describe("proactive schedule", () => {
  test("a token response schedules the refresh at expires_in - 60 s, and it fires", async () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date("2026-11-07T10:00:00Z"));
    signIn();
    expect(getRefreshDueAt()).toBe(Date.now() + 3600 * 1000 - REFRESH_LEAD_MS);

    jest.advanceTimersByTime(3600 * 1000 - REFRESH_LEAD_MS - 1);
    expect(tokenCalls()).toHaveLength(0);
    jest.advanceTimersByTime(1);
    await Promise.resolve();
    expect(tokenCalls()).toHaveLength(1);
    const [url, init] = tokenCalls()[0];
    expect(url).toBe(`${API}/auth/token`);
    expect(init.method).toBe("POST");
    expect(init.credentials).toBe("include");
    expect(String(init.body)).toContain("grant_type=refresh_token");
  });

  test("each successful refresh re-arms the schedule (rotation keeps going)", async () => {
    jest.useFakeTimers();
    signIn();
    jest.advanceTimersByTime(3600 * 1000 - REFRESH_LEAD_MS);
    // let the refresh promise chain settle
    for (let i = 0; i < 10; i++) await Promise.resolve();
    expect(tokenCalls()).toHaveLength(1);
    expect(getRefreshDueAt()).toBeGreaterThan(Date.now());
  });

  test("a scheduled refresh refused with 400 ends the session silently (source: scheduled), once", async () => {
    refreshReplies = [res(400, { error: "invalid_grant" })];
    signIn();
    const r = await refreshSession();
    expect(r).toEqual({ ok: false, loggedOut: true });
    expect(hasSession()).toBe(false);
  });

  test("on focus after the scheduled time has passed, refresh runs before anything else", async () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date("2026-11-07T10:00:00Z"));
    const stop = startAuthSession();
    signIn();
    // A throttled background tab: the clock moves on but the timer has not run yet.
    jest.setSystemTime(new Date("2026-11-07T11:30:00Z"));
    window.dispatchEvent(new Event("focus"));
    await Promise.resolve();
    expect(tokenCalls()).toHaveLength(1);
    stop();
  });

  test("an overdue session refreshes BEFORE the call (fixes the stale-anonymous comment list)", async () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date("2026-11-07T10:00:00Z"));
    signIn();
    // Long idle (laptop asleep): the clock is past the due time but the timer has not fired.
    jest.setSystemTime(new Date("2026-11-07T11:30:00Z"));
    await authFetch(`${API}/api/thing`);
    const order = global.fetch.mock.calls.map(([u]) => (String(u).includes("/auth/token") ? "refresh" : "call"));
    expect(order).toEqual(["refresh", "call"]);
  });
});

describe("single-flight", () => {
  test("N concurrent 401s -> exactly ONE refresh call, then each request is retried once", async () => {
    signIn();
    apiReplies = [res(401), res(401), res(401), res(401), res(401), res(200, { ok: true })];
    holdRefresh = true;
    const all = Promise.all(Array.from({ length: 5 }, () => authFetch(`${API}/api/thing`)));
    await flush();
    expect(tokenCalls()).toHaveLength(1);
    releaseRefresh();
    const results = await all;
    expect(tokenCalls()).toHaveLength(1);
    expect(results.map((r) => r.status)).toEqual([200, 200, 200, 200, 200]);
    expect(apiCalls()).toHaveLength(10); // 5 originals + 5 retries, no more
  });

  test("concurrent refreshSession() callers share the same promise", async () => {
    signIn();
    holdRefresh = true;
    const a = refreshSession();
    const b = refreshSession();
    expect(a).toBe(b);
    await flush();
    releaseRefresh();
    await a;
    expect(tokenCalls()).toHaveLength(1);
  });

  test("a 401 that arrives after another caller's refresh already finished retries without refreshing again", async () => {
    signIn();
    let releaseSlow;
    global.fetch = jest.fn((url) => {
      if (String(url).includes("/auth/token")) return Promise.resolve(res(200, TOKEN));
      if (String(url).includes("slow")) {
        if (!releaseSlow) return new Promise((resolve) => (releaseSlow = () => resolve(res(401))));
        return Promise.resolve(res(200));
      }
      return Promise.resolve(next(apiReplies));
    });
    apiReplies = [res(401), res(200)];
    const slow = authFetch(`${API}/slow`); // sent with the OLD token
    await flush();
    await authFetch(`${API}/api/thing`); // 401 -> refresh -> retry 200
    expect(tokenCalls()).toHaveLength(1);
    releaseSlow(); // the old-token request now comes back 401
    const r = await slow;
    expect(r.status).toBe(200);
    expect(tokenCalls()).toHaveLength(1);
  });

  test("cross-tab: when another tab refreshed while this one waited for the lock, no second refresh is sent", async () => {
    signIn();
    const queue = [];
    navigator.locks = {
      request: (name, cb) =>
        new Promise((resolve) => queue.push(() => Promise.resolve(cb()).then(resolve))),
    };
    const p = refreshSession();
    // Another tab refreshes and writes a newer marker.
    await new Promise((r) => setTimeout(r, 2));
    onTokenResponse(TOKEN);
    queue.shift()();
    const r = await p;
    expect(r).toEqual({ ok: true, data: null });
    expect(tokenCalls()).toHaveLength(0);
  });
});

describe("401 handling", () => {
  test("no session -> the 401 is returned untouched: no refresh, no expiry (anonymous gated /Playback)", async () => {
    apiReplies = [res(401)];
    const r = await authFetch(`${API}/api/thing`);
    expect(r.status).toBe(401);
    expect(tokenCalls()).toHaveLength(0);
    expect(apiCalls()).toHaveLength(1);
    expect(expired).toEqual([]);
  });

  test("refresh refused (400 invalid_grant) -> session cleared, ONE expired event, the 401 surfaces", async () => {
    signIn();
    apiReplies = [res(401)];
    refreshReplies = [res(400, { error: "invalid_grant" })];
    const results = await Promise.all([authFetch(`${API}/api/thing`), authFetch(`${API}/api/thing`)]);
    expect(results.map((r) => r.status)).toEqual([401, 401]);
    expect(tokenCalls()).toHaveLength(1);
    expect(hasSession()).toBe(false);
    expect(expired).toEqual([{ source: "request" }]);
  });

  test('refresh refused with the plain-text "invalid refresh_token" 400 is treated the same way', async () => {
    signIn();
    apiReplies = [res(401)];
    refreshReplies = [{ ok: false, status: 400, json: async () => { throw new Error("not json"); } }];
    await authFetch(`${API}/api/thing`);
    expect(hasSession()).toBe(false);
    expect(expired).toEqual([{ source: "request" }]);
  });

  test("retry happens ONCE, not in a loop: a 401 that survives the refresh ends the session", async () => {
    signIn();
    apiReplies = [res(401)];
    const r = await authFetch(`${API}/api/thing`);
    expect(r.status).toBe(401);
    expect(apiCalls()).toHaveLength(2);
    expect(tokenCalls()).toHaveLength(1);
    expect(expired).toEqual([{ source: "request" }]);
    expect(hasSession()).toBe(false);

    // ...and with the session gone, a further 401 does not start another refresh.
    await authFetch(`${API}/api/thing`);
    expect(tokenCalls()).toHaveLength(1);
    expect(expired).toHaveLength(1);
  });

  test("a transient refresh failure (5xx / network) keeps the session and does not log out", async () => {
    signIn();
    apiReplies = [res(401)];
    refreshReplies = [res(503)];
    const r = await authFetch(`${API}/api/thing`);
    expect(r.status).toBe(401);
    expect(hasSession()).toBe(true);
    expect(expired).toEqual([]);

    global.fetch.mockImplementationOnce(() => Promise.resolve(res(401)));
    global.fetch.mockImplementationOnce(() => Promise.reject(new TypeError("Failed to fetch")));
    await authFetch(`${API}/api/thing`);
    expect(hasSession()).toBe(true);
    expect(expired).toEqual([]);
  });

  test("non-401 statuses are never retried and never refresh", async () => {
    signIn();
    apiReplies = [res(403)];
    expect((await authFetch(`${API}/api/thing`)).status).toBe(403);
    apiReplies = [res(500)];
    expect((await authFetch(`${API}/api/thing`)).status).toBe(500);
    expect(tokenCalls()).toHaveLength(0);
    expect(apiCalls()).toHaveLength(2);
  });

  test("credentials, the app's language and X-CSRF are included, caller options are preserved", async () => {
    await authFetch(`${API}/api/thing`, { method: "PUT", body: "x" });
    expect(global.fetch).toHaveBeenCalledWith(`${API}/api/thing`, {
      credentials: "include",
      headers: { "Accept-Language": "en-US", "X-CSRF": "1" },
      method: "PUT",
      body: "x",
    });
  });

  test("a successful refresh emits the token response for AuthContext", async () => {
    signIn();
    apiReplies = [res(401), res(200)];
    await authFetch(`${API}/api/thing`);
    expect(tokens).toEqual([TOKEN]);
  });
});

describe("session marker", () => {
  test("a very short expires_in cannot make the schedule spin (floored at half the lifetime)", () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date("2026-11-07T10:00:00Z"));
    onTokenResponse({ expires_in: 30 });
    expect(getRefreshDueAt()).toBe(Date.now() + 15000);
  });

  test("markSession (positive probe) keeps a stored schedule and never invents one", () => {
    markSession();
    expect(hasSession()).toBe(true);
    expect(getRefreshDueAt()).toBeNull();
    signIn();
    const due = getRefreshDueAt();
    markSession();
    expect(getRefreshDueAt()).toBe(due);
  });
});

describe("run-time config", () => {
  afterEach(() => { delete window.__APP_CONFIG__; });

  test("the refresh goes to the run-time API host with the run-time client id", async () => {
    window.__APP_CONFIG__ = { apiAddress: "api.runtime.example", clientId: "11111111-2222-4333-8444-555555555555" };
    signIn();
    await refreshSession();
    const [url, init] = tokenCalls()[0];
    expect(url).toBe("https://api.runtime.example/auth/token");
    expect(String(init.body)).toContain("client_id=11111111-2222-4333-8444-555555555555");
  });
});
