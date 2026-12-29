import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import i18n from "../../../i18n";
import { PublicConfigProvider } from "../../Config/PublicConfigContext";
import { WITHDRAWAL_CODES } from "../../Config/coolingOff";

// ─────────────────────────────────────────────────────────────────────────────────────────────────
// KAN-42 ACCEPTANCE: the withdraw affordance keys off the ENTITLEMENT ROW's `canWithdraw` (KAN-41),
// never off the instance's `withdrawalAllowed` / cooling-off mode.
//
// The failure this guards: a creator switches the instance from DelayedAccess to None. The instance
// now reports withdrawalAllowed:false, so a mode-gated button disappears — while buyers still inside
// their window can genuinely withdraw and the API would refund them. The right exists and the UI
// hides it. The first test below is exactly that combination.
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
const CTA = () => screen.queryByText(S("WithdrawContractCta"));

/** The two controls of the confirmation dialog. */
const confirmBtn = () => within(screen.getByRole("dialog")).getByRole("button", { name: S("WithdrawContract") });
const cancelBtn = () => within(screen.getByRole("dialog")).getByRole("button", { name: S("CloseWindow") });
/** The whole buyer action: open the dialog from the page, then confirm in it. */
const withdrawAndConfirm = () => {
  fireEvent.click(CTA());
  fireEvent.click(confirmBtn());
};

const PAST = "2026-01-01T00:00:00Z";
const futureIso = () => new Date(Date.now() + 14 * 24 * 3600 * 1000).toISOString();

const okBody = (body) =>
  Promise.resolve({ ok: true, status: 200, json: async () => body, text: async () => "" });

/**
 * `rowsSequence` is the successive answers of GET /Entitlements/mine — one entry per fetch, the last
 * repeating. That is how a SNAPSHOT going stale is modelled: the server's answer changes underneath
 * a page that already rendered from the old one.
 */
const mockApi = ({ rowsSequence, withdrawResponse } = {}) => {
  const entitlementCalls = [];
  const withdrawCalls = [];
  global.fetch = jest.fn((url, init) => {
    const u = String(url);
    if (u.includes("/StripeCheckout/Status")) return okBody(true);
    if (u.includes("/Users/IsASubscriber")) return okBody(false);
    if (u.includes("/Users/SubscriptionDates")) return okBody({ startDateUTC: PAST, endDateUTC: futureIso() });
    if (u.includes("/Users/OrderCancellation")) {
      withdrawCalls.push(init);
      return Promise.resolve(withdrawResponse ?? { ok: true, status: 200, json: async () => ({}), text: async () => "" });
    }
    if (u.includes("/Entitlements/mine")) {
      const i = Math.min(entitlementCalls.length, rowsSequence.length - 1);
      entitlementCalls.push(u);
      return okBody(rowsSequence[i]);
    }
    return okBody(null);
  });
  return { entitlementCalls, withdrawCalls };
};

const renderWithMode = (coolingOffMode) =>
  render(
    <PublicConfigProvider value={{ coolingOffMode, coolingOffDays: 14, waiverVersion: "v1" }}>
      <MemoryRouter>
        <SuccessComponent />
      </MemoryRouter>
    </PublicConfigProvider>
  );

/** A buyer still inside their window: the server says this row is withdrawable right now. */
const withdrawableRow = { id: "e1", targetType: 0, accessFromUtc: futureIso(), withdrawnAtUtc: null, canWithdraw: true };

beforeEach(() => {
  window.history.pushState({}, "", "/ordersuccess?sessionId=cs_test_123");
});

describe("the withdraw affordance follows the entitlement row, not the instance config", () => {
  test("canWithdraw:true renders the affordance even though the instance reports withdrawalAllowed:false", async () => {
    // THE POINT OF THIS TICKET. Mode None => GET /Settings/public would say withdrawalAllowed:false,
    // and PublicConfigProvider is given exactly that. The button must still be there.
    mockApi({ rowsSequence: [[withdrawableRow]] });
    renderWithMode("None");

    await waitFor(() => expect(CTA()).toBeInTheDocument());
  });

  test("...and the same is true for ImmediateWithWaiver, the other withdrawalAllowed-driven mode", async () => {
    mockApi({ rowsSequence: [[withdrawableRow]] });
    renderWithMode("ImmediateWithWaiver");

    await waitFor(() => expect(CTA()).toBeInTheDocument());
  });

  test("the server's yes stands on its own — no pending unlock date is needed to justify it", async () => {
    // The old gate was `mode is DelayedAccess || a future accessFromUtc I computed myself`, so this
    // row (mode None, nothing pending) is precisely what it hid. Recomputing the window in JS is a
    // second source of truth; if the server says it would honour a withdrawal, that is the answer.
    mockApi({
      rowsSequence: [[{ id: "e1", targetType: 0, accessFromUtc: PAST, withdrawnAtUtc: null, canWithdraw: true }]],
    });
    renderWithMode("None");

    await waitFor(() => expect(CTA()).toBeInTheDocument());
  });

  test("canWithdraw:false renders NO affordance even on a DelayedAccess instance", async () => {
    // The mirror image: the instance offers a window to new buyers, but THIS row's window is over.
    // A mode-gated button would offer a refund the API would refuse with 409.
    mockApi({
      rowsSequence: [[{ id: "e1", targetType: 0, accessFromUtc: futureIso(), withdrawnAtUtc: null, canWithdraw: false }]],
    });
    renderWithMode("DelayedAccess");

    expect(await screen.findByText(S("GrantingAfter14Days"))).toBeInTheDocument();
    expect(CTA()).toBeNull();
  });

  test("a missing canWithdraw field is treated as 'no', never as 'probably yes'", async () => {
    mockApi({ rowsSequence: [[{ id: "e1", targetType: 0, accessFromUtc: futureIso(), withdrawnAtUtc: null }]] });
    renderWithMode("DelayedAccess");

    expect(await screen.findByText(S("GrantingAfter14Days"))).toBeInTheDocument();
    expect(CTA()).toBeNull();
  });
});

describe("the snapshot is refetched rather than trusted", () => {
  test("after a successful withdrawal the rows are re-read and the affordance goes away", async () => {
    const withdrawn = { id: "e1", targetType: 0, accessFromUtc: futureIso(), withdrawnAtUtc: new Date().toISOString(), canWithdraw: false };
    const { entitlementCalls } = mockApi({ rowsSequence: [[withdrawableRow], [withdrawn]] });
    renderWithMode("None");

    await waitFor(() => expect(CTA()).toBeInTheDocument());
    const before = entitlementCalls.length;
    withdrawAndConfirm();

    await waitFor(() => expect(entitlementCalls.length).toBeGreaterThan(before));
    await waitFor(() => expect(CTA()).toBeNull());
  });

  test("a 409 cooling_off_window_closed refetches instead of assuming the local state was right", async () => {
    // The snapshot was computed against UtcNow at serialisation time; between render and click the
    // window shut. The server's refusal is the signal to re-read, not to keep the button enabled.
    const closed = { id: "e1", targetType: 0, accessFromUtc: PAST, withdrawnAtUtc: null, canWithdraw: false };
    const { entitlementCalls } = mockApi({
      rowsSequence: [[withdrawableRow], [closed]],
      withdrawResponse: {
        ok: false,
        status: 409,
        clone() { return this; },
        json: async () => ({ code: WITHDRAWAL_CODES.WindowClosed }),
        text: async () => JSON.stringify({ code: WITHDRAWAL_CODES.WindowClosed }),
      },
    });
    renderWithMode("None");

    await waitFor(() => expect(CTA()).toBeInTheDocument());
    const before = entitlementCalls.length;
    withdrawAndConfirm();

    await waitFor(() => expect(entitlementCalls.length).toBeGreaterThan(before));
    await waitFor(() => expect(CTA()).toBeNull());
  });

  test("a 409 entitlement_already_withdrawn does the same", async () => {
    const withdrawn = { id: "e1", targetType: 0, accessFromUtc: futureIso(), withdrawnAtUtc: PAST, canWithdraw: false };
    const { entitlementCalls } = mockApi({
      rowsSequence: [[withdrawableRow], [withdrawn]],
      withdrawResponse: {
        ok: false,
        status: 409,
        clone() { return this; },
        json: async () => ({ code: WITHDRAWAL_CODES.AlreadyWithdrawn }),
        text: async () => JSON.stringify({ code: WITHDRAWAL_CODES.AlreadyWithdrawn }),
      },
    });
    renderWithMode("None");

    await waitFor(() => expect(CTA()).toBeInTheDocument());
    const before = entitlementCalls.length;
    withdrawAndConfirm();

    await waitFor(() => expect(entitlementCalls.length).toBeGreaterThan(before));
    await waitFor(() => expect(CTA()).toBeNull());
  });
});

// ─────────────────────────────────────────────────────────────────────────────────────────────────
// KAN-72 ACCEPTANCE: the withdrawal request has to NAME the purchase it withdraws from.
//
// The bug, straight off a dev HAR: the button posted /Users/OrderCancellation with no body at all.
// Bodyless means "cancel my pending SUBSCRIPTION order" to the backend, so a one-time content
// purchase came back 409 no_pending_order and the refund was never attempted — the affordance was
// correct (KAN-42) and the request behind it was not.
// ─────────────────────────────────────────────────────────────────────────────────────────────────

/** The parsed bodies of the withdrawal POSTs, in order. `null` for a bodyless (subscription) call. */
const bodiesOf = (withdrawCalls) =>
  withdrawCalls.map((init) => (init?.body ? JSON.parse(init.body) : null));

describe("the withdrawal request names the entitlement (KAN-72)", () => {
  test("a one-time purchase POSTs { entitlementId } carrying the withdrawable row's id", async () => {
    const withdrawn = { id: "e1", targetType: 0, accessFromUtc: futureIso(), withdrawnAtUtc: new Date().toISOString(), canWithdraw: false };
    const { withdrawCalls } = mockApi({ rowsSequence: [[withdrawableRow], [withdrawn]] });
    renderWithMode("DelayedAccess");

    await waitFor(() => expect(CTA()).toBeInTheDocument());
    withdrawAndConfirm();

    await waitFor(() => expect(withdrawCalls.length).toBe(1));
    expect(bodiesOf(withdrawCalls)).toEqual([{ entitlementId: "e1" }]);
    expect(withdrawCalls[0].method).toBe("POST");
    expect(withdrawCalls[0].headers).toMatchObject({ "Content-Type": "application/json" });
    // ...and once the server has honoured it, the refetched snapshot no longer offers the button.
    await waitFor(() => expect(CTA()).toBeNull());
  });

  test("the id sent is the WITHDRAWABLE row's, not just the first row the buyer owns", async () => {
    const rows = [
      { id: "old", targetType: 0, accessFromUtc: PAST, withdrawnAtUtc: null, canWithdraw: false },
      { id: "fresh", targetType: 0, accessFromUtc: futureIso(), withdrawnAtUtc: null, canWithdraw: true },
    ];
    const { withdrawCalls } = mockApi({ rowsSequence: [rows, [rows[0]]] });
    renderWithMode("DelayedAccess");

    await waitFor(() => expect(CTA()).toBeInTheDocument());
    withdrawAndConfirm();

    await waitFor(() => expect(withdrawCalls.length).toBe(1));
    expect(bodiesOf(withdrawCalls)).toEqual([{ entitlementId: "fresh" }]);
  });

  test("several withdrawable purchases are withdrawn one request each — a call refunds one row", async () => {
    const rows = [
      { id: "a", targetType: 0, accessFromUtc: futureIso(), withdrawnAtUtc: null, canWithdraw: true },
      { id: "b", targetType: 0, accessFromUtc: futureIso(), withdrawnAtUtc: null, canWithdraw: true },
    ];
    const { withdrawCalls } = mockApi({ rowsSequence: [rows, []] });
    renderWithMode("DelayedAccess");

    await waitFor(() => expect(CTA()).toBeInTheDocument());
    withdrawAndConfirm();

    await waitFor(() => expect(withdrawCalls.length).toBe(2));
    expect(bodiesOf(withdrawCalls)).toEqual([{ entitlementId: "a" }, { entitlementId: "b" }]);
  });

  test("a withdrawable row with no id sends NOTHING rather than falling back to a bodyless call", async () => {
    // The dangerous fallback: bodyless is the SUBSCRIPTION cancellation. Sending it for a content
    // purchase we could not name would ask the server to cancel a different purchase entirely.
    const nameless = { targetType: 0, accessFromUtc: futureIso(), withdrawnAtUtc: null, canWithdraw: true };
    const { withdrawCalls, entitlementCalls } = mockApi({ rowsSequence: [[nameless]] });
    const errors = jest.spyOn(console, "error").mockImplementation(() => {});
    renderWithMode("DelayedAccess");

    await waitFor(() => expect(CTA()).toBeInTheDocument());
    const before = entitlementCalls.length;
    withdrawAndConfirm();

    // The snapshot is still refetched — the finally-block is unconditional by design.
    await waitFor(() => expect(entitlementCalls.length).toBeGreaterThan(before));
    expect(withdrawCalls).toHaveLength(0);
    expect(errors).toHaveBeenCalled();
    errors.mockRestore();
  });

  test("a 409 with a stale-snapshot code refetches and is NOT logged as an error", async () => {
    const closed = { id: "e1", targetType: 0, accessFromUtc: PAST, withdrawnAtUtc: null, canWithdraw: false };
    const { entitlementCalls, withdrawCalls } = mockApi({
      rowsSequence: [[withdrawableRow], [closed]],
      withdrawResponse: {
        ok: false,
        status: 409,
        clone() { return this; },
        json: async () => ({ code: WITHDRAWAL_CODES.WindowClosed }),
        text: async () => JSON.stringify({ code: WITHDRAWAL_CODES.WindowClosed }),
      },
    });
    const errors = jest.spyOn(console, "error").mockImplementation(() => {});
    renderWithMode("DelayedAccess");

    await waitFor(() => expect(CTA()).toBeInTheDocument());
    const before = entitlementCalls.length;
    withdrawAndConfirm();

    await waitFor(() => expect(entitlementCalls.length).toBeGreaterThan(before));
    // The request still named the row: a stale 409 is the SERVER's answer about that entitlement,
    // not the no_pending_order the bodyless call used to provoke.
    expect(bodiesOf(withdrawCalls)).toEqual([{ entitlementId: "e1" }]);
    expect(errors).not.toHaveBeenCalled();
    errors.mockRestore();
  });

  test("a 409 that is NOT a stale-snapshot code is still surfaced", async () => {
    // The regression this whole ticket came from: no_pending_order must never be swallowed as
    // "your snapshot went stale". It means the request itself was the wrong shape.
    const { withdrawCalls } = mockApi({
      rowsSequence: [[withdrawableRow]],
      withdrawResponse: {
        ok: false,
        status: 409,
        clone() { return this; },
        json: async () => ({ code: "no_pending_order" }),
        text: async () => JSON.stringify({ code: "no_pending_order" }),
      },
    });
    const errors = jest.spyOn(console, "error").mockImplementation(() => {});
    renderWithMode("DelayedAccess");

    await waitFor(() => expect(CTA()).toBeInTheDocument());
    withdrawAndConfirm();

    await waitFor(() => expect(withdrawCalls.length).toBe(1));
    await waitFor(() => expect(errors).toHaveBeenCalled());
    expect(String(errors.mock.calls[0][0])).toContain("no_pending_order");
    errors.mockRestore();
  });
});

// KAN-261: the page's button used to send the refund itself, so one click cancelled the purchase.
describe("the refund is sent only after the buyer confirms (KAN-261)", () => {
  const rowA = { ...withdrawableRow, id: "a" };
  const rowB = { ...withdrawableRow, id: "b" };
  /** Lets every already-resolved promise run, so "sent nothing" is not just "has not sent it yet". */
  const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 50)));

  test("a click opens the dialog and sends no POST", async () => {
    const { withdrawCalls } = mockApi({ rowsSequence: [[withdrawableRow]] });
    renderWithMode("DelayedAccess");

    await waitFor(() => expect(CTA()).toBeInTheDocument());
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.click(CTA());
    await settle();

    expect(within(screen.getByRole("dialog")).getByText(S("CoolingOffPeriod"))).toBeInTheDocument();
    expect(confirmBtn()).toBeEnabled();
    expect(withdrawCalls).toHaveLength(0);
  });

  test("cancel closes the dialog, sends no POST and keeps the affordance", async () => {
    const { withdrawCalls } = mockApi({ rowsSequence: [[withdrawableRow]] });
    renderWithMode("DelayedAccess");

    await waitFor(() => expect(CTA()).toBeInTheDocument());
    fireEvent.click(CTA());
    fireEvent.click(cancelBtn());

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await settle();
    expect(withdrawCalls).toHaveLength(0);
    expect(CTA()).toBeInTheDocument();
  });

  test("confirm sends one POST per entitlement and closes the dialog", async () => {
    const { withdrawCalls } = mockApi({ rowsSequence: [[rowA, rowB], []] });
    renderWithMode("DelayedAccess");

    await waitFor(() => expect(CTA()).toBeInTheDocument());
    withdrawAndConfirm();

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await settle();
    expect(bodiesOf(withdrawCalls)).toEqual([{ entitlementId: "a" }, { entitlementId: "b" }]);
  });

  test("a double click on confirm sends no duplicates, and confirm is disabled while in flight", async () => {
    let answer;
    const pending = new Promise((resolve) => {
      answer = () => resolve({ ok: true, status: 200, json: async () => ({}), text: async () => "" });
    });
    const { withdrawCalls } = mockApi({ rowsSequence: [[rowA, rowB], []], withdrawResponse: pending });
    renderWithMode("DelayedAccess");

    await waitFor(() => expect(CTA()).toBeInTheDocument());
    fireEvent.click(CTA());
    const confirm = confirmBtn();
    // One act(): both clicks land before React re-renders, so `disabled` alone cannot stop the second.
    act(() => {
      confirm.click();
      confirm.click();
    });

    await waitFor(() => expect(withdrawCalls).toHaveLength(1));
    expect(confirmBtn()).toBeDisabled();

    answer();
    await waitFor(() => expect(CTA()).toBeNull());
    await settle();
    expect(bodiesOf(withdrawCalls)).toEqual([{ entitlementId: "a" }, { entitlementId: "b" }]);
  });

  test("after a refusal that leaves the row withdrawable, the buyer can confirm again", async () => {
    const { withdrawCalls } = mockApi({
      rowsSequence: [[withdrawableRow]],
      withdrawResponse: {
        ok: false,
        status: 500,
        clone() { return this; },
        json: async () => ({}),
        text: async () => "",
      },
    });
    const errors = jest.spyOn(console, "error").mockImplementation(() => {});
    renderWithMode("DelayedAccess");

    await waitFor(() => expect(CTA()).toBeInTheDocument());
    withdrawAndConfirm();
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await settle();

    fireEvent.click(CTA());
    expect(confirmBtn()).toBeEnabled();
    fireEvent.click(confirmBtn());
    await waitFor(() => expect(withdrawCalls).toHaveLength(2));
    await settle();
    errors.mockRestore();
  });
});
