import { act, render, screen, waitFor } from "@testing-library/react";

// RR-LW-06: how AuthContext uses the account API: logout and Stripe onboarding.
const mockNavigate = jest.fn();
jest.mock("react-router-dom", () => ({
  ...jest.requireActual("react-router-dom"),
  useNavigate: () => mockNavigate,
}));

import { MemoryRouter } from "react-router-dom";
import { AuthProvider, useAuth } from "./AuthContext";
import { __resetForTests, hasSession } from "./authSession";

const reply = (status, body = null) => ({
  ok: status >= 200 && status < 300,
  status,
  headers: { get: () => null },
  json: async () => body,
  text: async () => (body ? JSON.stringify(body) : ""),
});

const originalLocation = window.location;
const savedApi = process.env.REACT_APP_API_ADDRESS;
let userRole;
let logoutReply;
let linkReply;
const calls = (frag) => global.fetch.mock.calls.filter(([u]) => String(u).includes(frag));

beforeEach(() => {
  __resetForTests();
  mockNavigate.mockReset();
  process.env.REACT_APP_API_ADDRESS = "api.example.test";
  userRole = "subscriber";
  logoutReply = async () => reply(204);
  linkReply = reply(200, { url: "https://connect.stripe.com/setup/s/abc" });
  delete window.location;
  window.location = { href: "start", pathname: "/library", assign: jest.fn() };
  global.fetch = jest.fn(async (url) => {
    const u = String(url);
    if (u.includes("/auth/isAuthenticated")) return reply(200, { isAuthenticated: true, email: "a@b.c", userRole });
    if (u.includes("/Users/SubscriptionDates")) return reply(204);
    if (u.includes("/stripeAccounts/IsSetUp")) return reply(200, { data: 0 });
    if (u.includes("/account/logout")) return logoutReply();
    if (u.includes("/StripeAccounts/onboarding-link")) return linkReply;
    return reply(404);
  });
});

afterEach(() => {
  __resetForTests();
  window.location = originalLocation;
});

afterAll(() => {
  if (savedApi === undefined) delete process.env.REACT_APP_API_ADDRESS;
  else process.env.REACT_APP_API_ADDRESS = savedApi;
});

let auth;
const Grab = () => {
  auth = useAuth();
  return <span data-testid="resolved">{String(auth.authResolved)}</span>;
};
const renderAuth = async () => {
  render(
    <MemoryRouter>
      <AuthProvider>
        <Grab />
      </AuthProvider>
    </MemoryRouter>
  );
  await waitFor(() => expect(screen.getByTestId("resolved")).toHaveTextContent("true"));
};

describe("logout", () => {
  test("POSTs /account/logout with the CSRF header, then leaves for the app's own route", async () => {
    await renderAuth();
    await act(() => auth.logout("/library"));
    expect(calls("logout")).toHaveLength(1);
    const [url, init] = calls("logout")[0];
    expect(url).toBe("https://api.example.test/account/logout");
    expect(init).toMatchObject({ method: "POST", credentials: "include", body: "{}" });
    expect(init.headers["X-CSRF"]).toBe("1");
    expect(hasSession()).toBe(false);
    expect(window.location.assign).toHaveBeenCalledWith("/library");
    expect(window.location.href).toBe("start");
  });

  test.each([undefined, "null", "//evil.example", "https://evil.example"])(
    "return path %p falls back to /library",
    async (returnPath) => {
      await renderAuth();
      await act(() => auth.logout(returnPath));
      expect(window.location.assign).toHaveBeenCalledWith("/library");
    }
  );

  test.each([
    ["a 500", async () => reply(500)],
    ["a network error", () => Promise.reject(new TypeError("Failed to fetch"))],
  ])("%s is not shown as logged out", async (_name, answer) => {
    jest.spyOn(console, "error").mockImplementation(() => {});
    logoutReply = answer;
    await renderAuth();
    await act(() => auth.logout("/library"));
    expect(mockNavigate).toHaveBeenCalledWith("/error?status=logout_failed");
    expect(window.location.assign).not.toHaveBeenCalled();
    expect(auth.isAuthenticated).toBe(true);
    expect(hasSession()).toBe(true);
    console.error.mockRestore();
  });
});

describe("an admin whose Stripe account is not connected", () => {
  beforeEach(() => {
    userRole = "admin";
  });

  test("gets an onboarding link and goes to Stripe", async () => {
    await renderAuth();
    expect(calls("/StripeAccounts/onboarding-link")).toHaveLength(1);
    expect(calls("/StripeAccounts/onboarding-link")[0][1].method).toBe("POST");
    expect(window.location.assign).toHaveBeenCalledWith("https://connect.stripe.com/setup/s/abc");
  });

  test("a Stripe failure shows the Stripe error page", async () => {
    linkReply = reply(502, { status: 502, code: "stripe_integration" });
    await renderAuth();
    expect(mockNavigate).toHaveBeenCalledWith("/error?status=stripe_integration");
    expect(window.location.assign).not.toHaveBeenCalled();
  });

  test.each(["/admin/payments/onboarding-refresh", "/stripeOnboardingRefresh"])("on %s the request is left to that screen", async (path) => {
    window.location.pathname = path;
    await renderAuth();
    expect(calls("/stripeAccounts/IsSetUp")).toHaveLength(1);
    expect(calls("/StripeAccounts/onboarding-link")).toHaveLength(0);
  });
});
