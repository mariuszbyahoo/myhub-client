import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import i18n from "../../../i18n";
import { PublicConfigProvider } from "../../Config/PublicConfigContext";

// ─────────────────────────────────────────────────────────────────────────────────────────────────
// KAN-29 ACCEPTANCE: with cooling-off OFF (mode None), every on-site promise of a 14-day withdrawal
// right must be GONE from the DOM. A promise the server does not honour is worse than no promise, so
// this asserts ABSENCE of the real user-visible sentences (the actual en resources, not key names) —
// not merely that the flow "looks fine".
//
// The audited strings (src/i18n.js) and where they render:
//   GrantingAfter14Days, AccessNowRequiresWithdrawal, WithdrawContractCta,
//   NonSubscriberPaymentNavTxt1/2, ForMoreInfoVisit + EUWebsite   -> SuccessComponent
//   CoolingOffPeriod, WithdrawContract                            -> the withdraw dialog
//   WithinCoolingOffPeriod, CurrentlyWithinCoolingOffPeriod       -> SubscribeComponent dialogs
//   WaiveRightToWithdrawFromContract                              -> the waiver checkbox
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
import SubscribeComponent from "./SubscribeComponent";

const S = (key) => i18n.t(key);

/** Every sentence that promises, or is part of promising, a statutory withdrawal window. */
const PROMISE_KEYS = [
  "GrantingAfter14Days",
  "AccessNowRequiresWithdrawal",
  "WithdrawContractCta",
  "NonSubscriberPaymentNavTxt1",
  "NonSubscriberPaymentNavTxt2",
  "ForMoreInfoVisit",
  "EUWebsite",
  "CoolingOffPeriod",
  "WithdrawContract",
  "WithinCoolingOffPeriod",
  "CurrentlyWithinCoolingOffPeriod",
  "WaiveRightToWithdrawFromContract",
];

const expectNoCoolingOffPromise = () => {
  for (const key of PROMISE_KEYS) {
    expect(screen.queryByText(S(key), { exact: false })).toBeNull();
  }
  // The EU consumer-law citation is a link, not just text — it used to be shown to every buyer
  // regardless of country. Assert the href itself is gone.
  expect(document.querySelector('a[href*="europa.eu"]')).toBeNull();
};

const renderWithMode = (ui, coolingOffMode, coolingOffDays = 14) =>
  render(
    <PublicConfigProvider value={{ coolingOffMode, coolingOffDays, waiverVersion: "v1" }}>
      <MemoryRouter>{ui}</MemoryRouter>
    </PublicConfigProvider>
  );

// ── SuccessComponent ─────────────────────────────────────────────────────────────────────────────

const PAST = "2026-01-01T00:00:00Z";
const futureIso = () => new Date(Date.now() + 14 * 24 * 3600 * 1000).toISOString();

/**
 * Routes the component's calls. `unlock` = the buyer has a pending (future) unlock date; `canWithdraw`
 * is the server's per-row answer on GET /Entitlements/mine (KAN-41) and defaults to tracking `unlock`,
 * which is what a real DelayedAccess row looks like. The two are separable on purpose — KAN-42 is
 * about the affordance following the ROW, not the mode.
 */
const mockPurchase = ({ paid = true, subscriber = true, unlock = false, canWithdraw = unlock } = {}) => {
  global.fetch = jest.fn((url) => {
    const ok = (body) => Promise.resolve({ ok: true, status: 200, json: async () => body, text: async () => "" });
    if (String(url).includes("/StripeCheckout/Status")) return ok(paid);
    if (String(url).includes("/Users/IsASubscriber")) return ok(subscriber);
    if (String(url).includes("/Users/SubscriptionDates"))
      return ok({ startDateUTC: unlock ? futureIso() : PAST, endDateUTC: futureIso() });
    if (String(url).includes("/Entitlements/mine"))
      return ok([
        {
          id: "e1",
          targetType: 0,
          accessFromUtc: unlock ? futureIso() : PAST,
          withdrawnAtUtc: null,
          canWithdraw,
        },
      ]);
    return ok(null);
  });
};

describe("post-purchase screen", () => {
  beforeEach(() => {
    window.history.pushState({}, "", "/ordersuccess?sessionId=cs_test_123");
  });

  test("mode None: a completed purchase shows NO 14-day promise, NO withdraw UI, NO EU-law link", async () => {
    mockPurchase();
    renderWithMode(<SuccessComponent />, "None");

    expect(await screen.findByText(S("PaymentSucceed"))).toBeInTheDocument();
    expectNoCoolingOffPromise();
  });

  test("mode None on /ordersuccess too — the URL no longer decides the promise (the old bug)", async () => {
    // Every one-time content purchase redirects to /ordersuccess, which previously hard-coded the
    // cooling-off variant of this screen regardless of configuration.
    mockPurchase({ subscriber: false });
    renderWithMode(<SuccessComponent />, "None");

    expect(await screen.findByText(S("PaymentSucceed"))).toBeInTheDocument();
    expectNoCoolingOffPromise();
  });

  test("mode DelayedAccess: the unlock date and a withdraw affordance ARE shown", async () => {
    mockPurchase({ unlock: true });
    renderWithMode(<SuccessComponent />, "DelayedAccess");

    expect(await screen.findByText(S("GrantingAfter14Days"))).toBeInTheDocument();
    expect(screen.getByText(S("WithdrawContractCta"))).toBeInTheDocument();
    expect(document.querySelector('a[href*="europa.eu"]')).not.toBeNull();
  });

  test("mode ImmediateWithWaiver: access is immediate, so the row is not withdrawable", async () => {
    // Not because of the mode — because the server says canWithdraw:false on a row whose access has
    // already started. The waiver is enforced where it is decided, not re-derived here.
    mockPurchase();
    renderWithMode(<SuccessComponent />, "ImmediateWithWaiver");

    expect(await screen.findByText(S("PaymentSucceed"))).toBeInTheDocument();
    expect(screen.queryByText(S("WithdrawContractCta"))).toBeNull();
    expect(screen.queryByText(S("GrantingAfter14Days"))).toBeNull();
  });

  test("a buyer who purchased under DelayedAccess keeps their unlock date after the creator switches to None", async () => {
    // The toggle is instance configuration; what THIS buyer was promised is a property of their
    // entitlement. Flipping the switch must not silently rewrite history for someone who already paid.
    mockPurchase({ unlock: true });
    renderWithMode(<SuccessComponent />, "None");

    expect(await screen.findByText(S("GrantingAfter14Days"))).toBeInTheDocument();
    expect(screen.getByText(S("WithdrawContractCta"))).toBeInTheDocument();
  });
});

// ── KAN-70: what the two EU boxes actually SAY, and who sees them ────────────────────────────────
//
// The suppression tests above are about the mode switch. These are about the copy inside the boxes on
// the path that DOES show them, and about the waiver path showing neither. Both were user-visible
// bugs on dev: a one-time content purchase described as a "subscription agreement", and an opening
// sentence that sold withdrawal — which cancels the purchase for a refund — as the way to get access
// now. Asserting on the rendered sentences rather than on key names is deliberate: a key can be
// renamed without anyone noticing the buyer is still being told the wrong thing.

/** The blue info box on the cooling-off confirmation view. */
const infoBox = () => document.querySelector(".mh-info");

describe("cooling-off confirmation copy", () => {
  beforeEach(() => {
    window.history.pushState({}, "", "/ordersuccess?sessionId=cs_test_123");
  });

  test("the kept-cooling-off path shows the info box and the withdraw CTA", async () => {
    mockPurchase({ unlock: true });
    renderWithMode(<SuccessComponent />, "DelayedAccess");

    expect(await screen.findByText(S("GrantingAfter14Days"))).toBeInTheDocument();
    expect(infoBox()).not.toBeNull();
    expect(screen.getByText(S("WithdrawContractCta"))).toBeInTheDocument();
  });

  test("...and it calls the purchase a contract, never a subscription agreement", async () => {
    mockPurchase({ unlock: true });
    renderWithMode(<SuccessComponent />, "DelayedAccess");

    await screen.findByText(S("GrantingAfter14Days"));
    const text = infoBox().textContent;
    expect(text).toContain("contract");
    expect(text).not.toContain("subscription agreement");
  });

  test("...and it no longer tells the buyer to withdraw in order to get access now", async () => {
    // The reversed sentence: withdrawing revokes access and refunds the purchase. Offering it as a
    // route to immediate access is how a buyer refunds themselves by accident.
    mockPurchase({ unlock: true });
    renderWithMode(<SuccessComponent />, "DelayedAccess");

    await screen.findByText(S("GrantingAfter14Days"));
    expect(infoBox().textContent).not.toContain("To get access now");
    expect(document.body.textContent).not.toContain("To get access now");
  });

  test("the waived / immediate path shows NEITHER EU box", async () => {
    // The regression guard for the whole point of the waiver: someone who waived their withdrawal
    // right at checkout has immediate access and nothing to withdraw from, so neither the info box
    // nor the withdraw CTA belongs on their confirmation screen.
    mockPurchase();
    renderWithMode(<SuccessComponent />, "ImmediateWithWaiver");

    expect(await screen.findByText(S("PaymentSucceed"))).toBeInTheDocument();
    expect(infoBox()).toBeNull();
    expect(screen.queryByText(S("WithdrawContractCta"))).toBeNull();
    expect(document.querySelector('a[href*="europa.eu"]')).toBeNull();
  });
});

// ── SubscribeComponent ───────────────────────────────────────────────────────────────────────────

const mockSubscribePage = () => {
  global.fetch = jest.fn((url) => {
    const ok = (body) => Promise.resolve({ ok: true, status: 200, json: async () => body });
    if (String(url).includes("/Address")) return ok({ id: "a1", userId: "u1", firstName: "Ala", lastName: "Kowalska", street: "Testowa", houseNo: "1", postCode: "00-001", city: "Warszawa" });
    if (String(url).includes("FetchSubscriptionPlan"))
      return ok({ prices: [{ id: "price_1", isActive: true, currency: "pln", unitAmount: 2900 }] });
    return ok(null);
  });
};

describe("subscribe page", () => {
  beforeEach(mockSubscribePage);

  test("mode None: no waiver checkbox and no cooling-off wording at all", async () => {
    renderWithMode(<SubscribeComponent />, "None");

    await waitFor(() => expect(screen.getByText(S("InvoiceAddressMsg") + ":")).toBeInTheDocument());
    expectNoCoolingOffPromise();
    // ...and the purchase is not blocked by a consent that is never asked for.
    expect(screen.getByRole("button", { name: new RegExp(S("Subscribe")) })).not.toBeDisabled();
  });

  test("mode DelayedAccess: still no waiver box — the window is the point, there is nothing to waive", async () => {
    renderWithMode(<SubscribeComponent />, "DelayedAccess");

    await waitFor(() => expect(screen.getByText(S("InvoiceAddressMsg") + ":")).toBeInTheDocument());
    expect(screen.queryByText(S("WaiveRightToWithdrawFromContract"))).toBeNull();
  });

  test("mode ImmediateWithWaiver: the waiver is shown and REQUIRED before checkout", async () => {
    renderWithMode(<SubscribeComponent />, "ImmediateWithWaiver");

    await waitFor(() => expect(screen.getByText(S("InvoiceAddressMsg") + ":")).toBeInTheDocument());
    expect(screen.getByText(S("WaiveRightToWithdrawFromContract"))).toBeInTheDocument();

    const submit = screen.getByRole("button", { name: new RegExp(S("Subscribe")) });
    expect(submit).toBeDisabled();

    fireEvent.click(screen.getByRole("checkbox"));
    await waitFor(() => expect(submit).not.toBeDisabled());
  });
});
