import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import i18n from "../../i18n";
import { PublicConfigProvider } from "../Config/PublicConfigContext";

// ─────────────────────────────────────────────────────────────────────────────────────────────────
// KAN-77 ACCEPTANCE: on DelayedAccess the waiver is a per-purchase CHOICE, not a fixed property of the
// instance. The buy click opens a dialog with two selectable options — keep the withdrawal window
// (access unlocks after N days) or waive it for access now — and the option the buyer picks is what
// travels to the backend as `waiverAccepted`.
//
// The assertions are about the REQUEST BODY, because that flag is the whole purchase: it decides
// whether this buyer keeps a refund right or gives one up. A dialog that looks right but sends the
// other boolean would quietly waive a legal right on their behalf.
//
// The other two modes are asserted here as regressions: this ticket reworked the one handler all
// three of them branch through.
// ─────────────────────────────────────────────────────────────────────────────────────────────────

let mockAuthState = { isAuthenticated: true, authResolved: true };
jest.mock("../Account/AuthContext", () => ({
  useAuth: () => mockAuthState,
}));

import BuyButton from "./BuyButton";

const DAYS = 14;
/** The RENDERED sentence, interpolated exactly as the component renders it — never a key name. */
const S = (key, opts) => i18n.t(key, opts);
const CHECKOUT = "/StripeCheckout/CreateContentSession";

const checkoutCalls = () =>
  global.fetch.mock.calls.filter(([url]) => String(url).includes(CHECKOUT));

/** What the one checkout POST actually asked the backend for. */
const checkoutBody = () => JSON.parse(checkoutCalls()[0][1].body);

const mockApi = () => {
  global.fetch = jest.fn((url) => {
    const ok = (body) => Promise.resolve({ ok: true, status: 200, json: async () => body });
    if (String(url).includes("/ContentPrices/for")) return ok({ stripePriceId: "price_123" });
    if (String(url).includes(CHECKOUT)) return ok({ destinationUrl: "https://stripe.test/session" });
    return ok(null);
  });
};

const renderBuyButton = (coolingOffMode = "DelayedAccess") =>
  render(
    <PublicConfigProvider
      value={{ coolingOffMode, coolingOffDays: DAYS, waiverVersion: "v1" }}
    >
      <BuyButton targetType={0} targetId="v1" />
    </PublicConfigProvider>
  );

const buyCta = async () => await screen.findByRole("button", { name: new RegExp(S("PpBuyAccess")) });

/**
 * The confirm button INSIDE the dialog. The page CTA carries the same label, so scoping to the dialog
 * is what makes "clicking buy in the dialog" distinguishable from "clicking buy again on the page".
 */
const dialogConfirm = () =>
  screen
    .getAllByRole("button", { name: new RegExp(S("PpBuyAccess")) })
    .find((b) => b.closest(".MuiDialog-root"));

const keepRadio = () =>
  screen.getByRole("radio", { name: new RegExp(S("CoolingOffKeepOption", { days: DAYS })) });
const waiveRadio = () =>
  screen.getByRole("radio", { name: new RegExp(S("CoolingOffWaiveOption", { days: DAYS })) });

const originalLocation = window.location;

beforeEach(() => {
  mockAuthState = { isAuthenticated: true, authResolved: true };
  mockApi();
  delete window.location;
  window.location = { href: "" };
});

afterAll(() => {
  window.location = originalLocation;
});

describe("DelayedAccess: the per-purchase waiver choice", () => {
  test("the buy click opens the two-option dialog with 'keep the window' preselected", async () => {
    renderBuyButton();

    fireEvent.click(await buyCta());

    expect(await screen.findByText(S("CoolingOffChoiceTitle"))).toBeInTheDocument();
    // The default has to be the option that takes nothing away from the buyer. A preselected waiver
    // would let someone give up a refund right by doing nothing but clicking through.
    expect(keepRadio()).toBeChecked();
    expect(waiveRadio()).not.toBeChecked();
    // Opening the dialog is not buying: nothing may reach Stripe until they confirm.
    expect(checkoutCalls()).toHaveLength(0);
  });

  test("keeping the window sends waiverAccepted:false", async () => {
    renderBuyButton();
    fireEvent.click(await buyCta());
    await screen.findByText(S("CoolingOffChoiceTitle"));

    fireEvent.click(dialogConfirm());

    await waitFor(() => expect(checkoutCalls()).toHaveLength(1));
    expect(checkoutBody()).toEqual({ priceId: "price_123", waiverAccepted: false });
    await waitFor(() => expect(window.location.href).toBe("https://stripe.test/session"));
  });

  test("choosing immediate access sends waiverAccepted:true", async () => {
    renderBuyButton();
    fireEvent.click(await buyCta());
    await screen.findByText(S("CoolingOffChoiceTitle"));

    fireEvent.click(waiveRadio());
    expect(waiveRadio()).toBeChecked();
    fireEvent.click(dialogConfirm());

    await waitFor(() => expect(checkoutCalls()).toHaveLength(1));
    expect(checkoutBody()).toEqual({ priceId: "price_123", waiverAccepted: true });
  });

  test("both options state their consequence, in words, before anything is picked", async () => {
    // Informed consent is the point of the dialog. Asserted as the rendered English sentences: a test
    // on key names would still pass if the copy were replaced with something misleading.
    renderBuyButton();
    fireEvent.click(await buyCta());

    expect(await screen.findByText(S("CoolingOffChoiceIntro"))).toBeInTheDocument();
    expect(screen.getByText(S("CoolingOffKeepOptionDesc", { days: DAYS }))).toBeInTheDocument();
    expect(screen.getByText(S("CoolingOffWaiveOptionDesc", { days: DAYS }))).toBeInTheDocument();
    // The waiver option must say what is being given up — not merely advertise the upside.
    expect(S("CoolingOffWaiveOptionDesc", { days: DAYS })).toMatch(/waive/i);
    expect(S("CoolingOffWaiveOptionDesc", { days: DAYS })).toMatch(/withdraw/i);
  });

  test("the window is named from the CONFIG, not hardcoded to 14", async () => {
    render(
      <PublicConfigProvider
        value={{ coolingOffMode: "DelayedAccess", coolingOffDays: 30, waiverVersion: "v1" }}
      >
        <BuyButton targetType={0} targetId="v1" />
      </PublicConfigProvider>
    );

    fireEvent.click(await buyCta());

    expect(
      await screen.findByText(S("CoolingOffKeepOptionDesc", { days: 30 }))
    ).toBeInTheDocument();
  });

  test("an abandoned waiver is not still selected the next time the dialog opens", async () => {
    renderBuyButton();
    fireEvent.click(await buyCta());
    await screen.findByText(S("CoolingOffChoiceTitle"));

    fireEvent.click(waiveRadio());
    fireEvent.click(screen.getByRole("button", { name: new RegExp(S("Close")) }));
    await waitFor(() => expect(screen.queryByText(S("CoolingOffChoiceTitle"))).toBeNull());

    fireEvent.click(await buyCta());

    await screen.findByText(S("CoolingOffChoiceTitle"));
    expect(keepRadio()).toBeChecked();
    expect(checkoutCalls()).toHaveLength(0);
  });

  test("KAN-74 guard survives: a logged-out click registers instead, with no dialog and no checkout", async () => {
    // Both tickets rewrote this same handler. The auth check stays ahead of the mode branch, so an
    // anonymous visitor is never asked to make a legal choice about a purchase they cannot complete.
    mockAuthState = { isAuthenticated: false, authResolved: true };
    renderBuyButton();

    fireEvent.click(await buyCta());

    await waitFor(() => expect(String(window.location)).toContain("/account/register"));
    expect(screen.queryByText(S("CoolingOffChoiceTitle"))).toBeNull();
    expect(checkoutCalls()).toHaveLength(0);
  });
});

describe("the other two modes are untouched by KAN-77", () => {
  test("None buys directly: no dialog, no waiver", async () => {
    renderBuyButton("None");

    fireEvent.click(await buyCta());

    await waitFor(() => expect(checkoutCalls()).toHaveLength(1));
    expect(checkoutBody()).toEqual({ priceId: "price_123", waiverAccepted: false });
    expect(screen.queryByText(S("CoolingOffChoiceTitle"))).toBeNull();
  });

  test("ImmediateWithWaiver still DEMANDS the waiver — no 'keep the window' option exists there", async () => {
    // Deliberate, and the reason it is asserted rather than left implicit: immediate access while
    // keeping the withdrawal right is the exact abuse this mode exists to prevent, and delaying access
    // instead would simply be DelayedAccess. So the choice dialog must not leak into this mode.
    renderBuyButton("ImmediateWithWaiver");

    fireEvent.click(await buyCta());

    await screen.findByText(S("WaiveRightToWithdrawFromContract"));
    expect(screen.queryByText(S("CoolingOffChoiceTitle"))).toBeNull();
    expect(screen.queryByRole("radio")).toBeNull();

    // Proceed stays dead until the box is actually ticked.
    expect(dialogConfirm()).toBeDisabled();
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(dialogConfirm());

    await waitFor(() => expect(checkoutCalls()).toHaveLength(1));
    expect(checkoutBody()).toEqual({ priceId: "price_123", waiverAccepted: true });
  });
});
