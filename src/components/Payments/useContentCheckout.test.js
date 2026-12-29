import { render, screen, waitFor, fireEvent, within } from "@testing-library/react";
import i18n from "../../i18n";
import { PublicConfigProvider } from "../Config/PublicConfigContext";

// The shared purchase flow on its own (KAN-270). What each cooling-off mode shows and sends is covered through
// its two callers: BuyButton.*.test.js and MyHubPremiumTile.checkout.test.js.

let mockAuthState;
jest.mock("../Account/AuthContext", () => ({ useAuth: () => mockAuthState }));

import useContentCheckout from "./useContentCheckout";

const Harness = (props) => {
  const { buy, redirecting, dialogs } = useContentCheckout(props);
  return (
    <>
      <button disabled={redirecting} onClick={buy}>go</button>
      {dialogs}
    </>
  );
};

const renderHarness = (mode, props) =>
  render(
    <PublicConfigProvider value={{ coolingOffMode: mode, coolingOffDays: 14, waiverVersion: "v1" }}>
      <Harness {...props} />
    </PublicConfigProvider>
  );
const go = () => screen.getByText("go");

const originalLocation = window.location;

beforeEach(() => {
  mockAuthState = { isAuthenticated: true };
  global.fetch = jest.fn(() =>
    Promise.resolve({ ok: true, status: 200, json: async () => ({ destinationUrl: "https://stripe.test/s" }) })
  );
  delete window.location;
  window.location = { href: "" };
});

afterAll(() => {
  window.location = originalLocation;
});

test("posts the resolved price with the consent flag and goes to the checkout address", async () => {
  renderHarness("None", { resolvePriceId: async () => "price_9" });

  fireEvent.click(go());

  await waitFor(() => expect(window.location.href).toBe("https://stripe.test/s"));
  expect(global.fetch).toHaveBeenCalledTimes(1);
  expect(JSON.parse(global.fetch.mock.calls[0][1].body)).toEqual({ priceId: "price_9", waiverAccepted: false });
});

test("a logged-out buyer is sent to registration; no price lookup, no request", async () => {
  mockAuthState = { isAuthenticated: false };
  const resolvePriceId = jest.fn();
  renderHarness("DelayedAccess", { resolvePriceId });

  fireEvent.click(go());

  expect(String(window.location)).toContain("/account/register");
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(resolvePriceId).not.toHaveBeenCalled();
  expect(global.fetch).not.toHaveBeenCalled();
});

test.each([
  ["resolves to null", async () => null],
  ["throws", async () => { throw new Error("offline"); }],
])("a price lookup that %s starts no checkout and frees the button", async (_, resolvePriceId) => {
  renderHarness("None", { resolvePriceId });

  fireEvent.click(go());
  expect(go()).toBeDisabled();

  await waitFor(() => expect(go()).toBeEnabled());
  expect(global.fetch).not.toHaveBeenCalled();
});

test("a refused checkout frees the button and stays on the page", async () => {
  global.fetch = jest.fn(() => Promise.resolve({ ok: false, status: 400, json: async () => ({}) }));
  renderHarness("None", { resolvePriceId: () => "price_9" });

  fireEvent.click(go());

  await waitFor(() => expect(global.fetch).toHaveBeenCalledTimes(1));
  await waitFor(() => expect(go()).toBeEnabled());
  expect(window.location.href).toBe("");
});

test.each([
  ["the caller's label", "Buy this video", "Buy this video"],
  ["the default text without one", undefined, "PpBuyAccess"],
])("the dialog's confirm button carries %s", async (_, label, expected) => {
  renderHarness("DelayedAccess", { resolvePriceId: () => "price_9", label });

  fireEvent.click(go());

  const dialog = await screen.findByRole("dialog");
  expect(within(dialog).getByRole("button", { name: i18n.t(expected) })).toBeEnabled();
});
