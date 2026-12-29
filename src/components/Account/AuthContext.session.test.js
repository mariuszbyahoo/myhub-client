import { act, render, screen, waitFor } from "@testing-library/react";

// KAN-155 / VERIFY KAN-218: /auth/isAuthenticated is a side-effect-free probe now. AuthContext must
//   * refresh (through the shared module) when the probe says "not authenticated" but this browser had
//     a session, because the ltrt may still be valid;
//   * NOT refresh for a visitor who never had a session;
//   * on a refused refresh show "logged out" without looping;
//   * route to /logout ("Please login again") only when a session ended during a request, never for a
//     background expiry.
const mockNavigate = jest.fn();
jest.mock("react-router-dom", () => ({
  ...jest.requireActual("react-router-dom"),
  useNavigate: () => mockNavigate,
}));

import { MemoryRouter } from "react-router-dom";
import { AuthProvider, useAuth } from "./AuthContext";
import { __resetForTests, authFetch, hasSession, markSession } from "./authSession";

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64").replace(/=+$/, "");
const JWT = `${b64({ alg: "none" })}.${b64({ email: "sub@example.com", role: "subscriber" })}.sig`;
const res = (status, body = null) => ({ ok: status >= 200 && status < 300, status, json: async () => body });

let probeReplies;
let refreshReplies;
const calls = (frag) => global.fetch.mock.calls.filter(([u]) => String(u).includes(frag));
const next = (q) => (q.length > 1 ? q.shift() : q[0]);

beforeEach(() => {
  __resetForTests();
  mockNavigate.mockReset();
  probeReplies = [res(200, { isAuthenticated: false })];
  refreshReplies = [res(200, { access_token: JWT, expires_in: 3600 })];
  global.fetch = jest.fn((url) => {
    const u = String(url);
    if (u.includes("/auth/isAuthenticated")) return Promise.resolve(next(probeReplies));
    if (u.includes("/auth/token")) return Promise.resolve(next(refreshReplies));
    if (u.includes("/Users/SubscriptionDates")) return Promise.resolve(res(204));
    if (u.includes("/api/thing")) return Promise.resolve(res(401));
    return Promise.resolve(res(200, null));
  });
});

afterEach(() => __resetForTests());

const Probe = () => {
  const { authResolved, isAuthenticated, userEmail } = useAuth();
  return (
    <>
      <span data-testid="resolved">{String(authResolved)}</span>
      <span data-testid="authed">{String(isAuthenticated)}</span>
      <span data-testid="email">{userEmail}</span>
    </>
  );
};

const renderAuth = () =>
  render(
    <MemoryRouter>
      <AuthProvider>
        <Probe />
      </AuthProvider>
    </MemoryRouter>
  );
const settled = () => waitFor(() => expect(screen.getByTestId("resolved")).toHaveTextContent("true"));

test("probe false + a prior session -> one refresh restores the session (stac expired, ltrt valid)", async () => {
  markSession();
  renderAuth();
  await settled();
  expect(calls("/auth/token")).toHaveLength(1);
  expect(screen.getByTestId("authed")).toHaveTextContent("true");
  expect(screen.getByTestId("email")).toHaveTextContent("sub@example.com");
  expect(mockNavigate).not.toHaveBeenCalledWith("/logout");
});

test("probe false and never signed in -> no refresh at all, shown logged out", async () => {
  renderAuth();
  await settled();
  expect(calls("/auth/token")).toHaveLength(0);
  expect(screen.getByTestId("authed")).toHaveTextContent("false");
  expect(mockNavigate).not.toHaveBeenCalled();
});

test("probe false + session, refresh refused (400, e.g. past the 8 h cap) -> logged out, no loop, no /logout", async () => {
  markSession();
  refreshReplies = [res(400, { error: "invalid_grant" })];
  renderAuth();
  await settled();
  expect(calls("/auth/token")).toHaveLength(1);
  expect(calls("/auth/isAuthenticated")).toHaveLength(1);
  expect(screen.getByTestId("authed")).toHaveTextContent("false");
  expect(hasSession()).toBe(false);
  expect(mockNavigate).not.toHaveBeenCalled();
});

test("probe true marks the session, and never refreshes", async () => {
  probeReplies = [res(200, { isAuthenticated: true, email: "a@b.c", userRole: "subscriber" })];
  renderAuth();
  await settled();
  expect(hasSession()).toBe(true);
  expect(calls("/auth/token")).toHaveLength(0);
});

test("a session that ends during a request routes to /logout once and shows logged out", async () => {
  probeReplies = [res(200, { isAuthenticated: true, email: "a@b.c", userRole: "subscriber" })];
  renderAuth();
  await settled();
  refreshReplies = [res(400, { error: "invalid_grant" })];
  await act(async () => {
    await Promise.all([authFetch("https://x/api/thing"), authFetch("https://x/api/thing")]);
  });
  expect(calls("/auth/token")).toHaveLength(1);
  expect(mockNavigate.mock.calls.filter(([p]) => p === "/logout")).toHaveLength(1);
  expect(screen.getByTestId("authed")).toHaveTextContent("false");
});

describe("session hooks for /account/manage (KAN-245)", () => {
  const renderWithApi = async () => {
    let auth;
    const Grab = () => {
      auth = useAuth();
      return <Probe />;
    };
    render(
      <MemoryRouter>
        <AuthProvider>
          <Grab />
        </AuthProvider>
      </MemoryRouter>
    );
    await settled();
    return () => auth;
  };
  const signedIn = () => res(200, { isAuthenticated: true, email: "sub@example.com", userRole: "subscriber" });
  const signedOut = () => res(200, { isAuthenticated: false });

  test("resyncSession: a positive probe is enough (it re-issues the Identity cookie), no refresh", async () => {
    probeReplies = [signedIn()];
    const auth = await renderWithApi();
    await act(async () => expect(await auth().resyncSession()).toBe(true));
    expect(calls("/auth/token")).toHaveLength(0);
  });

  test("resyncSession: an expired access token is refreshed once, then probed again", async () => {
    probeReplies = [signedIn(), signedOut(), signedIn()];
    const auth = await renderWithApi();
    await act(async () => expect(await auth().resyncSession()).toBe(true));
    expect(calls("/auth/token")).toHaveLength(1);
  });

  test("resyncSession: false when the refresh is refused", async () => {
    probeReplies = [signedIn(), signedOut()];
    refreshReplies = [res(400)];
    const auth = await renderWithApi();
    await act(async () => expect(await auth().resyncSession()).toBe(false));
  });

  test("endLocalSession forgets the session without navigating to the API", async () => {
    probeReplies = [signedIn()];
    const auth = await renderWithApi();
    expect(hasSession()).toBe(true);
    const before = window.location.href;
    act(() => auth().endLocalSession());
    expect(hasSession()).toBe(false);
    expect(screen.getByTestId("authed")).toHaveTextContent("false");
    expect(window.location.href).toBe(before);
    expect(mockNavigate).not.toHaveBeenCalled();
  });
});
