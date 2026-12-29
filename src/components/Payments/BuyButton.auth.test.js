import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import i18n from "../../i18n";
import { PublicConfigProvider } from "../Config/PublicConfigContext";

// ─────────────────────────────────────────────────────────────────────────────────────────────────
// KAN-74 ACCEPTANCE: a logged-OUT visitor clicking "buy" must be sent to registration and must NEVER
// reach /StripeCheckout/CreateContentSession. The endpoint has no user to bill and answers 400, so on
// dev the buy CTA simply died — a broken conversion entry point, not a cosmetic bug.
//
// The assertions are about the NETWORK, not about what the button looks like: "did the anonymous
// click POST a checkout session" is the actual defect, and it is the only thing a future refactor
// could silently reintroduce.
// ─────────────────────────────────────────────────────────────────────────────────────────────────

let mockAuthState = { isAuthenticated: false, authResolved: true };
jest.mock("../Account/AuthContext", () => ({
  useAuth: () => mockAuthState,
}));

import BuyButton from "./BuyButton";

const S = (key) => i18n.t(key);
const CHECKOUT = "/StripeCheckout/CreateContentSession";

/** Every checkout POST the component made this test, whatever path it took to get there. */
const checkoutCalls = () =>
  global.fetch.mock.calls.filter(([url]) => String(url).includes(CHECKOUT));

/**
 * The price lookup succeeds (otherwise BuyButton renders nothing at all and the test would pass for
 * the wrong reason), and the checkout endpoint would succeed IF it were called — so a test that
 * asserts "no checkout" is asserting the guard, not a coincidental failure.
 */
const mockApi = () => {
  global.fetch = jest.fn((url) => {
    const ok = (body) => Promise.resolve({ ok: true, status: 200, json: async () => body });
    if (String(url).includes("/ContentPrices/for")) return ok({ stripePriceId: "price_123" });
    if (String(url).includes(CHECKOUT)) return ok({ destinationUrl: "https://stripe.test/session" });
    return ok(null);
  });
};

const renderBuyButton = (coolingOffMode = "None") =>
  render(
    <PublicConfigProvider value={{ coolingOffMode, coolingOffDays: 14, waiverVersion: "v1" }}>
      <BuyButton targetType={0} targetId="v1" />
    </PublicConfigProvider>
  );

/** The rendered CTA, once the price lookup has resolved and the button exists. */
const buyCta = async () => await screen.findByRole("button", { name: new RegExp(S("PpBuyAccess")) });

const originalLocation = window.location;

beforeEach(() => {
  mockAuthState = { isAuthenticated: false, authResolved: true };
  mockApi();
  // window.location is replaced wholesale: the component navigates by assigning to it (the house
  // convention for the IdP register redirect, which is not a SPA route), and jsdom cannot navigate.
  delete window.location;
  window.location = { href: "" };
});

afterAll(() => {
  window.location = originalLocation;
});

describe("logged-out buy CTA", () => {
  test("does NOT start a checkout — it routes the visitor to registration", async () => {
    renderBuyButton();

    fireEvent.click(await buyCta());

    await waitFor(() => expect(String(window.location)).toContain("/account/register"));
    expect(checkoutCalls()).toHaveLength(0);
  });

  test("...in the waiver mode too, where the click used to open the consent dialog first", async () => {
    // ImmediateWithWaiver routes the click through a dialog before Stripe. The guard sits ahead of
    // that branch, so the anonymous visitor never sees a consent form for a purchase they cannot make.
    renderBuyButton("ImmediateWithWaiver");

    fireEvent.click(await buyCta());

    await waitFor(() => expect(String(window.location)).toContain("/account/register"));
    expect(screen.queryByText(S("WaiveRightToWithdrawFromContract"))).toBeNull();
    expect(checkoutCalls()).toHaveLength(0);
  });

  test("the CTA is dead until the auth check settles", async () => {
    // isAuthenticated is false during hydration. Acting on that default would bounce a LOGGED-IN buyer
    // to the register form, and registration is not idempotent — so the button waits instead.
    mockAuthState = { isAuthenticated: false, authResolved: false };
    renderBuyButton();

    expect(await buyCta()).toBeDisabled();
  });
});

describe("logged-in buy CTA (regression guard)", () => {
  test("still POSTs CreateContentSession and redirects to Stripe, exactly as before", async () => {
    mockAuthState = { isAuthenticated: true, authResolved: true };
    renderBuyButton();

    fireEvent.click(await buyCta());

    await waitFor(() => expect(checkoutCalls()).toHaveLength(1));
    const [, init] = checkoutCalls()[0];
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body)).toEqual({ priceId: "price_123", waiverAccepted: false });
    await waitFor(() => expect(window.location.href).toBe("https://stripe.test/session"));
  });

  test("the waiver path still collects consent and sends it", async () => {
    mockAuthState = { isAuthenticated: true, authResolved: true };
    renderBuyButton("ImmediateWithWaiver");

    fireEvent.click(await buyCta());

    const consent = await screen.findByText(S("WaiveRightToWithdrawFromContract"));
    expect(consent).toBeInTheDocument();
    expect(checkoutCalls()).toHaveLength(0);

    fireEvent.click(screen.getByRole("checkbox"));
    const confirm = screen
      .getAllByRole("button", { name: new RegExp(S("PpBuyAccess")) })
      .find((b) => !b.disabled && b.closest(".MuiDialog-root"));
    fireEvent.click(confirm);

    await waitFor(() => expect(checkoutCalls()).toHaveLength(1));
    expect(JSON.parse(checkoutCalls()[0][1].body)).toEqual({
      priceId: "price_123",
      waiverAccepted: true,
    });
  });
});
