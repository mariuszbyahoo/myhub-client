import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import i18n from "../../../i18n";
import { PublicConfigProvider } from "../../Config/PublicConfigContext";

// ─────────────────────────────────────────────────────────────────────────────────────────────────
// KAN-73, post-purchase screen half: /Users/SubscriptionDates answers 204 No Content for a buyer with
// no subscription — the normal case on this screen, since every one-time content purchase lands here.
// readPurchaseState used to call .json() on that empty body; the throw was caught, so it was silent,
// but it meant the whole Promise.all leg degraded via the error path rather than by design.
//
// As in the AuthContext tests, the 204 stub REJECTS from .json() the way a real Response does, so a
// regression cannot pass by accident.
// ─────────────────────────────────────────────────────────────────────────────────────────────────

jest.mock("../../Account/AuthContext", () => ({
  useAuth: () => ({
    userEmail: "buyer@example.com",
    refreshTokens: jest.fn().mockResolvedValue(undefined),
    isAuthenticated: true,
    isUserMenuLoading: false,
  }),
}));

import SuccessComponent from "./SuccessComponent";

const S = (key) => i18n.t(key);

const PAST = "2020-01-01T00:00:00Z";
const futureIso = () => new Date(Date.now() + 14 * 24 * 3600 * 1000).toISOString();

const ok = (body) => ({ ok: true, status: 200, json: jest.fn(async () => body), text: async () => "" });

/** A real 204: empty body, so .json() rejects. */
const noContent = () => ({
  ok: true,
  status: 204,
  json: jest.fn(() => Promise.reject(new SyntaxError("Unexpected end of JSON input"))),
  text: async () => "",
});

/**
 * A one-time content buyer: paid, never a subscriber, so SubscriptionDates is a 204. `unlock` gives
 * them a pending unlock date on their own entitlement row — the DelayedAccess shape.
 */
const mockOneTimeBuyer = ({ unlock = false, dates } = {}) => {
  const datesResponse = dates || noContent();
  global.fetch = jest.fn((url) => {
    const u = String(url);
    if (u.includes("/StripeCheckout/Status")) return Promise.resolve(ok(true));
    if (u.includes("/Users/IsASubscriber")) return Promise.resolve(ok(false));
    if (u.includes("/Users/SubscriptionDates")) return Promise.resolve(datesResponse);
    if (u.includes("/Entitlements/mine"))
      return Promise.resolve(
        ok([
          {
            id: "e1",
            targetType: 0,
            accessFromUtc: unlock ? futureIso() : PAST,
            withdrawnAtUtc: null,
            canWithdraw: unlock,
          },
        ])
      );
    return Promise.resolve(ok(null));
  });
  return datesResponse;
};

const renderWithMode = (coolingOffMode) =>
  render(
    <PublicConfigProvider value={{ coolingOffMode, coolingOffDays: 14, waiverVersion: "v1" }}>
      <MemoryRouter>
        <SuccessComponent />
      </MemoryRouter>
    </PublicConfigProvider>
  );

describe("post-purchase screen: SubscriptionDates answers 204", () => {
  let errorSpy;

  beforeEach(() => {
    window.history.pushState({}, "", "/ordersuccess?sessionId=cs_test_123");
    errorSpy = jest.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    errorSpy.mockRestore();
    jest.restoreAllMocks();
  });

  test("the purchase still confirms, and .json() is never called on the empty body", async () => {
    const dates = mockOneTimeBuyer();
    renderWithMode("None");

    expect(await screen.findByText(S("PaymentSucceed"))).toBeInTheDocument();
    expect(dates.json).not.toHaveBeenCalled();
    expect(errorSpy).not.toHaveBeenCalled();
  });

  test("a 204 does not cost the buyer their pending unlock date — that comes from their entitlement", async () => {
    // The unlock date is read from the buyer's own row, so "no subscription" must not degrade the
    // withdrawal promise this buyer was actually given.
    const dates = mockOneTimeBuyer({ unlock: true });
    renderWithMode("DelayedAccess");

    expect(await screen.findByText(S("GrantingAfter14Days"))).toBeInTheDocument();
    expect(screen.getByText(S("WithdrawContractCta"))).toBeInTheDocument();
    expect(dates.json).not.toHaveBeenCalled();
  });

  test("regression: a 200 SubscriptionDates body is still parsed", async () => {
    const dates = ok({ startDateUTC: PAST, endDateUTC: futureIso() });
    mockOneTimeBuyer({ dates });
    renderWithMode("None");

    expect(await screen.findByText(S("PaymentSucceed"))).toBeInTheDocument();
    await waitFor(() => expect(dates.json).toHaveBeenCalled());
  });
});
