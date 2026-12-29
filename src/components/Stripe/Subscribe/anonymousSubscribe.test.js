import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import i18n from "../../../i18n";
import { PublicConfigProvider } from "../../Config/PublicConfigContext";

// ─────────────────────────────────────────────────────────────────────────────────────────────────
// KAN-74, the OTHER purchase entry point. Unlike BuyButton, /subscribe was ALREADY guarded: an
// anonymous visitor is funnelled to registration and never sees the address form that submits a
// checkout. No behaviour changed here — this file only pins that down, so the fix to the buy CTA
// cannot later be "unified" with a subscribe path that quietly lost its own guard.
//
// The gold Subscribe CTA on the library home is a plain <Link to="/subscribe">, so it inherits this
// guard rather than needing one of its own.
// ─────────────────────────────────────────────────────────────────────────────────────────────────

let mockAuthState = { isAuthenticated: false, isUserMenuLoading: true };
jest.mock("../../Account/AuthContext", () => ({
  useAuth: () => mockAuthState,
}));

import SubscribeComponent from "./SubscribeComponent";

const S = (key) => i18n.t(key);
const CHECKOUT = "/StripeCheckout/CreateSession";

const checkoutCalls = () =>
  global.fetch.mock.calls.filter(([url]) => String(url).includes(CHECKOUT));

const mockApi = () => {
  global.fetch = jest.fn((url) => {
    const ok = (body) => Promise.resolve({ ok: true, status: 200, json: async () => body });
    if (String(url).includes("FetchSubscriptionPlan"))
      return ok({ prices: [{ id: "price_1", isActive: true, currency: "pln", unitAmount: 2900 }] });
    if (String(url).includes(CHECKOUT)) return ok({ destinationUrl: "https://stripe.test/session" });
    return ok(null);
  });
};

const originalLocation = window.location;

beforeEach(() => {
  mockAuthState = { isAuthenticated: false, isUserMenuLoading: true };
  mockApi();
  delete window.location;
  window.location = { href: "" };
});

afterAll(() => {
  window.location = originalLocation;
});

const renderSubscribe = () =>
  render(
    <PublicConfigProvider value={{ coolingOffMode: "None", coolingOffDays: 14, waiverVersion: "v1" }}>
      <MemoryRouter>
        <SubscribeComponent />
      </MemoryRouter>
    </PublicConfigProvider>
  );

test("an anonymous visitor on /subscribe is sent to registration and never starts a checkout", async () => {
  const { rerender } = renderSubscribe();

  // The guard waits for the auth check to SETTLE (loading true -> false) before trusting the
  // !isAuthenticated default, so drive it through that transition rather than asserting mid-flight.
  expect(String(window.location)).not.toContain("/account/register");

  mockAuthState = { isAuthenticated: false, isUserMenuLoading: false };
  rerender(
    <PublicConfigProvider value={{ coolingOffMode: "None", coolingOffDays: 14, waiverVersion: "v1" }}>
      <MemoryRouter>
        <SubscribeComponent />
      </MemoryRouter>
    </PublicConfigProvider>
  );

  await waitFor(() => expect(String(window.location)).toContain("/account/register"));
  expect(checkoutCalls()).toHaveLength(0);
  // ...and while still on the page they are offered registration, not the submit that would 400.
  expect(screen.queryByText(S("InvoiceAddressMsg") + ":")).toBeNull();
});
