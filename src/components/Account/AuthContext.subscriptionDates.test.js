import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { AuthProvider, useAuth } from "./AuthContext";

// ─────────────────────────────────────────────────────────────────────────────────────────────────
// KAN-73: GET /Users/SubscriptionDates answers "this user has no subscription" with HTTP 204 No
// Content — which is what a one-time content buyer gets. 204 is a 2xx, so `response.ok` is true and
// does NOT filter it out, but its body is empty, so calling .json() on it throws
// "Unexpected end of JSON input". That is what was spamming the browser console on dev.
//
// The 204 mock below therefore REJECTS from .json() exactly as a real Response does. A regression
// that reintroduces the parse call fails these tests loudly instead of passing on a forgiving stub.
// ─────────────────────────────────────────────────────────────────────────────────────────────────

const PAST = "2020-01-01T00:00:00Z";
const futureIso = () => new Date(Date.now() + 14 * 24 * 3600 * 1000).toISOString();

/** A real 204: empty body, so .json() rejects. Spy so we can assert it is never even attempted. */
const noContent = () => ({
  ok: true,
  status: 204,
  json: jest.fn(() =>
    Promise.reject(
      new SyntaxError("Unexpected end of JSON input")
    )
  ),
});

const withBody = (body) => ({ ok: true, status: 200, json: jest.fn(async () => body) });

/**
 * Boots the provider as a logged-in NON-admin (an admin takes the Stripe-status branch and never
 * reads subscription dates), routing /Users/SubscriptionDates to `datesResponse`.
 */
const mockAuth = (datesResponse) => {
  global.fetch = jest.fn((url) => {
    const u = String(url);
    if (u.includes("/auth/isAuthenticated"))
      return Promise.resolve(
        withBody({ email: "buyer@example.com", userRole: "user", isAuthenticated: true })
      );
    if (u.includes("/Users/SubscriptionDates")) return Promise.resolve(datesResponse);
    return Promise.resolve(withBody(null));
  });
};

const Probe = () => {
  const {
    authResolved,
    subscriptionStartDateLocal,
    subscriptionEndDateLocal,
    isAwaitingForSubscription,
  } = useAuth();
  return (
    <>
      <span data-testid="resolved">{String(authResolved)}</span>
      <span data-testid="start">{subscriptionStartDateLocal ? String(subscriptionStartDateLocal) : ""}</span>
      <span data-testid="end">{subscriptionEndDateLocal ? String(subscriptionEndDateLocal) : ""}</span>
      <span data-testid="awaiting">{String(isAwaitingForSubscription)}</span>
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

/** The initial auth check has run; subscription state is settled by this point. */
const settled = () => waitFor(() => expect(screen.getByTestId("resolved")).toHaveTextContent("true"));

describe("AuthContext.setSubscriptionDates — the 204 no-subscription answer", () => {
  let errorSpy;

  beforeEach(() => {
    errorSpy = jest.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    errorSpy.mockRestore();
    jest.restoreAllMocks();
  });

  test("a 204 clears subscription state without ever calling .json()", async () => {
    const dates = noContent();
    mockAuth(dates);
    renderAuth();
    await settled();

    expect(dates.json).not.toHaveBeenCalled();
    expect(screen.getByTestId("start")).toHaveTextContent("");
    expect(screen.getByTestId("end")).toHaveTextContent("");
    expect(screen.getByTestId("awaiting")).toHaveTextContent("false");
  });

  test("...and logs nothing — this is a normal answer, not an error", async () => {
    // The whole user-visible symptom of KAN-73 was console noise. A one-time buyer opening the app
    // is not an error condition, so nothing at all belongs in the console for this path.
    mockAuth(noContent());
    renderAuth();
    await settled();

    expect(errorSpy).not.toHaveBeenCalled();
  });

  test("regression: a 200 with real dates still parses and renders as an active subscription", async () => {
    const end = futureIso();
    mockAuth(withBody({ startDateUTC: PAST, endDateUTC: end }));
    renderAuth();
    await settled();

    await waitFor(() => expect(screen.getByTestId("end")).not.toHaveTextContent(""));
    expect(screen.getByTestId("start")).not.toHaveTextContent("");
    // Started in the past → the subscription is live, not awaiting.
    expect(screen.getByTestId("awaiting")).toHaveTextContent("false");
  });

  test("regression: a 200 whose subscription has not started yet still drives the awaiting state", async () => {
    mockAuth(withBody({ startDateUTC: futureIso(), endDateUTC: futureIso() }));
    renderAuth();
    await settled();

    await waitFor(() => expect(screen.getByTestId("awaiting")).toHaveTextContent("true"));
  });

  test("regression: a 200 sentinel body (never subscribed) still clears the state", async () => {
    // The API's other way of saying "no subscription" — a null body — must keep working; the 204
    // guard is an addition to that branch, not a replacement for it.
    mockAuth(withBody(null));
    renderAuth();
    await settled();

    expect(screen.getByTestId("start")).toHaveTextContent("");
    expect(screen.getByTestId("awaiting")).toHaveTextContent("false");
  });
});
