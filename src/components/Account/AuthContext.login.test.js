import { act, render, waitFor } from "@testing-library/react";
import { createHash } from "crypto";

// login(): the authorization request, the PKCE verifier and the OAuth state, and the round trip of a return path
// through the state into the sign-in landing's token exchange.
const mockNavigate = jest.fn();
jest.mock("react-router-dom", () => ({
  ...jest.requireActual("react-router-dom"),
  useNavigate: () => mockNavigate,
}));

import { MemoryRouter } from "react-router-dom";
import { AuthProvider, useAuth } from "./AuthContext";
import { __resetForTests } from "./authSession";

const CONFIG = {
  apiAddress: "api.example.test",
  clientId: "6f9619ff-8b86-d011-b42d-00c04fc964ff",
  redirectUri: "https://app.example.test/sign-in-landing",
  stateCookieName: "oa2s",
  codeVerifierCookieName: "oa2cv",
};
const UNRESERVED = /^[A-Za-z0-9\-._~]+$/;
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64").replace(/=+$/, "");
const JWT = `${b64({ alg: "none" })}.${b64({ email: "sub@example.com", role: "subscriber" })}.sig`;
const res = (status, body = null) => ({ ok: status >= 200 && status < 300, status, json: async () => body });
const s256 = (verifier) =>
  createHash("sha256").update(verifier, "ascii").digest("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

let written;
let originalLocation;
let auth;

// Cookie values login() wrote, by name (the last write of a name wins; deletions are writes of "").
const cookie = (name) => {
  const last = written.filter((c) => c.startsWith(`${name}=`)).pop();
  return last === undefined ? undefined : decodeURIComponent(last.slice(name.length + 1).split(";")[0]);
};
const authorizeUrl = () => new URL(window.location.href);

beforeEach(() => {
  __resetForTests();
  mockNavigate.mockReset();
  window.__APP_CONFIG__ = { ...CONFIG };
  written = [];
  jest.spyOn(document, "cookie", "set").mockImplementation((value) => { written.push(value); });
  originalLocation = window.location;
  delete window.location;
  window.location = { href: "https://app.example.test/library", assign: jest.fn() };
  global.fetch = jest.fn((url) => {
    const u = String(url);
    if (u.includes("/auth/isAuthenticated")) return Promise.resolve(res(200, { isAuthenticated: false }));
    if (u.includes("/auth/token")) return Promise.resolve(res(200, { access_token: JWT, expires_in: 3600 }));
    if (u.includes("/Users/SubscriptionDates")) return Promise.resolve(res(204));
    return Promise.resolve(res(200, null));
  });
});

afterEach(() => {
  jest.restoreAllMocks();
  window.location = originalLocation;
  delete window.__APP_CONFIG__;
  document.cookie.split(";").forEach((c) => {
    const name = c.split("=")[0].trim();
    if (name) document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/`;
  });
  __resetForTests();
});

const Grab = () => {
  auth = useAuth();
  return null;
};
const renderAuth = async () => {
  render(
    <MemoryRouter>
      <AuthProvider>
        <Grab />
      </AuthProvider>
    </MemoryRouter>
  );
  await waitFor(() => expect(auth.authResolved).toBe(true));
};

test("login sends the configured client and redirect, S256, and a random verifier and state carrying the return path", async () => {
  await renderAuth();

  await act(() => auth.login("/watch/abc"));

  const url = authorizeUrl();
  expect(url.origin + url.pathname).toBe(`https://${CONFIG.apiAddress}/auth/authorize`);
  expect(url.searchParams.get("client_id")).toBe(CONFIG.clientId);
  expect(url.searchParams.get("redirect_uri")).toBe(CONFIG.redirectUri);
  expect(url.searchParams.get("response_type")).toBe("code");
  expect(url.searchParams.get("code_challenge_method")).toBe("S256");

  const verifier = cookie(CONFIG.codeVerifierCookieName);
  expect(verifier.length).toBeGreaterThanOrEqual(43);
  expect(verifier.length).toBeLessThanOrEqual(128);
  expect(verifier).toMatch(UNRESERVED);
  expect(url.searchParams.get("code_challenge")).toBe(s256(verifier));

  const state = cookie(CONFIG.stateCookieName);
  expect(url.searchParams.get("state")).toBe(state);
  const [path, random] = state.split("|");
  expect(path).toBe("/watch/abc");
  // 32 characters from a 62-character alphabet: about 190 bits, more than 16 random bytes.
  expect(random).toMatch(/^[A-Za-z0-9]{32}$/);
});

test("login without crypto.getRandomValues fails and neither redirects nor writes a state", async () => {
  await renderAuth();
  const original = Object.getOwnPropertyDescriptor(window, "crypto");
  Object.defineProperty(window, "crypto", { value: undefined, configurable: true, writable: true });
  // Counted around login() alone: Jest's own matchers call Math.random.
  const mathRandom = jest.spyOn(Math, "random");
  let error;
  try {
    await auth.login("/watch/abc");
  } catch (e) {
    error = e;
  } finally {
    Object.defineProperty(window, "crypto", original);
  }
  const mathRandomCalls = mathRandom.mock.calls.length;

  expect(error).toBeInstanceOf(Error);
  expect(error.message).toMatch(/getRandomValues/);
  expect(window.location.href).toBe("https://app.example.test/library");
  expect(cookie(CONFIG.stateCookieName)).toBeUndefined();
  expect(mathRandomCalls).toBe(0);
});

test("login without a return path sends a state of 32 random characters and no separator", async () => {
  await renderAuth();

  await act(() => auth.login());

  const state = cookie(CONFIG.stateCookieName);
  expect(state).toMatch(/^[A-Za-z0-9]{32}$/);
  expect(authorizeUrl().searchParams.get("state")).toBe(state);
});

test("the return path round-trips through the state into the landing's token exchange", async () => {
  await renderAuth();
  const returnPath = "/p/o-nas?tab=1";

  await act(() => auth.login(returnPath));
  const state = cookie(CONFIG.stateCookieName);

  // The browser comes back on the redirect URI with the state cookie set; the landing exchanges the code.
  jest.restoreAllMocks();
  document.cookie = `${CONFIG.stateCookieName}=${encodeURIComponent(state)}; path=/`;
  await act(() => auth.requestAccessToken("the-code", cookie(CONFIG.codeVerifierCookieName)));

  await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith(returnPath));
});

test("two sign-ins get different verifiers and states", async () => {
  await renderAuth();

  await act(() => auth.login("/watch/abc"));
  const first = [cookie(CONFIG.codeVerifierCookieName), cookie(CONFIG.stateCookieName)];
  await act(() => auth.login("/watch/abc"));
  const second = [cookie(CONFIG.codeVerifierCookieName), cookie(CONFIG.stateCookieName)];

  expect(second[0]).not.toBe(first[0]);
  expect(second[1]).not.toBe(first[1]);
});
