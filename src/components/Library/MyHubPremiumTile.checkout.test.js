import { render, screen, waitFor, fireEvent, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import i18n from "../../i18n";
import { PublicConfigProvider } from "../Config/PublicConfigContext";

// KAN-270: buying from the library tile asks for the same cooling-off consent as BuyButton and sends the
// same body. The tile used to post { priceId } alone, with no dialog. BuyButton is rendered next to the
// tile's assertions as the reference, so the two payloads cannot drift apart.

let mockAuthState;
jest.mock("../Account/AuthContext", () => ({ useAuth: () => mockAuthState }));

import MyHubPremiumTile from "./MyHubPremiumTile";
import BuyButton from "../Payments/BuyButton";

const DAYS = 14;
const S = (key, opts) => i18n.t(key, opts);
const CHECKOUT = "/StripeCheckout/CreateContentSession";
const VIDEO = {
  id: "v1", name: "Film One", isPublic: false, hasOneTimePrice: true,
  oneTimePrice: { amount: 4900, currency: "pln" },
};

let price;
const callsTo = (part) => global.fetch.mock.calls.filter(([url]) => String(url).includes(part));
const bodies = () => callsTo(CHECKOUT).map(([, init]) => JSON.parse(init.body));

const renderIn = (mode, ui) =>
  render(
    <PublicConfigProvider value={{ coolingOffMode: mode, coolingOffDays: DAYS, waiverVersion: "v1" }}>
      <MemoryRouter>{ui}</MemoryRouter>
    </PublicConfigProvider>
  );

/** Tile -> its own modal; returns the modal's buy button, not yet clicked. */
const openTile = (mode, video = VIDEO) => {
  renderIn(mode, <MyHubPremiumTile video={video} />);
  fireEvent.click(screen.getByRole("button", { name: S("PpBuyAccess") }));
  return screen.getByRole("button", { name: new RegExp(S("MhBuyCta")) });
};

const consentDialog = async (titleKey) => (await screen.findByText(S(titleKey))).closest("[role=dialog]");
const confirmIn = (dialog) => within(dialog).getByRole("button", { name: S("PpBuyAccess") });

/** What BuyButton posts for the same video, mode and decision. */
const buyButtonBody = async (mode, decide) => {
  const { unmount } = renderIn(mode, <BuyButton targetType={0} targetId="v1" />);
  fireEvent.click(await screen.findByRole("button", { name: S("PpBuyAccess") }));
  if (decide) await decide();
  await waitFor(() => expect(bodies()).toHaveLength(1));
  const [body] = bodies();
  await waitFor(() => expect(window.location.href).toBe("https://stripe.test/session"));
  unmount();
  global.fetch.mockClear();
  window.location.href = "";
  return body;
};

const acceptWaiver = async () => {
  const dialog = await consentDialog("CoolingOffPeriod");
  fireEvent.click(within(dialog).getByRole("checkbox"));
  fireEvent.click(confirmIn(dialog));
};
const choose = (optionKey) => async () => {
  const dialog = await consentDialog("CoolingOffChoiceTitle");
  fireEvent.click(within(dialog).getByRole("radio", { name: new RegExp(S(optionKey, { days: DAYS })) }));
  fireEvent.click(confirmIn(dialog));
};

const originalLocation = window.location;

beforeEach(() => {
  mockAuthState = { isAuthenticated: true, authResolved: true, login: () => {} };
  price = { ok: true, status: 200, json: async () => ({ stripePriceId: "price_123" }) };
  global.fetch = jest.fn((url) => {
    if (String(url).includes("/ContentPrices/for")) return Promise.resolve(price);
    return Promise.resolve({
      ok: true, status: 200, json: async () => ({ destinationUrl: "https://stripe.test/session" }),
    });
  });
  delete window.location;
  window.location = { href: "" };
});

afterAll(() => {
  window.location = originalLocation;
});

describe("confirm sends the same payload as the buy button", () => {
  test.each([
    ["None", null, false],
    ["ImmediateWithWaiver", acceptWaiver, true],
    ["DelayedAccess", choose("CoolingOffKeepOption"), false],
    ["DelayedAccess", choose("CoolingOffWaiveOption"), true],
  ])("%s (case %#)", async (mode, decide, waiverAccepted) => {
    const expected = await buyButtonBody(mode, decide);
    expect(expected).toEqual({ priceId: "price_123", waiverAccepted });

    fireEvent.click(openTile(mode));
    if (decide) await decide();

    await waitFor(() => expect(bodies()).toEqual([expected]));
    await waitFor(() => expect(window.location.href).toBe("https://stripe.test/session"));
  });
});

describe("the dialog of each mode", () => {
  test("None shows no consent dialog", async () => {
    fireEvent.click(openTile("None"));

    await waitFor(() => expect(bodies()).toHaveLength(1));
    expect(screen.queryByText(S("CoolingOffPeriod"))).toBeNull();
    expect(screen.queryByText(S("CoolingOffChoiceTitle"))).toBeNull();
  });

  test("ImmediateWithWaiver demands the waiver: confirm is disabled until the box is ticked", async () => {
    fireEvent.click(openTile("ImmediateWithWaiver"));

    const dialog = await consentDialog("CoolingOffPeriod");
    expect(within(dialog).getByText(S("WaiveRightToWithdrawFromContract"))).toBeInTheDocument();
    expect(within(dialog).queryByRole("radio")).toBeNull();
    expect(confirmIn(dialog)).toBeDisabled();
    expect(global.fetch).not.toHaveBeenCalled();
  });

  test("DelayedAccess offers the choice, with keeping the window preselected", async () => {
    fireEvent.click(openTile("DelayedAccess"));

    const dialog = await consentDialog("CoolingOffChoiceTitle");
    expect(
      within(dialog).getByRole("radio", { name: new RegExp(S("CoolingOffKeepOption", { days: DAYS })) })
    ).toBeChecked();
    expect(global.fetch).not.toHaveBeenCalled();
  });
});

describe("cancel sends nothing", () => {
  test.each([
    ["ImmediateWithWaiver", "CoolingOffPeriod", "checkbox"],
    ["DelayedAccess", "CoolingOffChoiceTitle", "radio"],
  ])("%s", async (mode, titleKey, role) => {
    const buyInModal = openTile(mode);
    fireEvent.click(buyInModal);
    const dialog = await consentDialog(titleKey);
    fireEvent.click(within(dialog).getAllByRole(role).pop()); // consent given, then abandoned

    fireEvent.click(within(dialog).getByRole("button", { name: S("Close") }));

    await waitFor(() => expect(screen.queryByText(S(titleKey))).toBeNull());
    expect(global.fetch).not.toHaveBeenCalled();
    expect(buyInModal).toBeEnabled();
  });

  test("None: closing the tile's own modal", async () => {
    openTile("None");

    fireEvent.click(screen.getByRole("button", { name: "Close" }));

    await waitFor(() => expect(screen.queryByText(S("MhLifetimeNote"))).toBeNull());
    expect(global.fetch).not.toHaveBeenCalled();
  });
});

describe("no purchase to make", () => {
  test("a logged-out visitor sees the sign-up pitch, never a consent dialog", () => {
    mockAuthState = { isAuthenticated: false, authResolved: true, login: () => {} };
    renderIn("ImmediateWithWaiver", <MyHubPremiumTile video={VIDEO} />);

    fireEvent.click(screen.getByRole("button", { name: S("PpBuyAccess") }));

    expect(screen.getByText(S("MhUnlockTitle"))).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: new RegExp(S("MhBuyCta")) })).toBeNull();
    expect(screen.queryByText(S("CoolingOffPeriod"))).toBeNull();
    expect(global.fetch).not.toHaveBeenCalled();
  });

  test.each([
    ["not found", { ok: false, status: 404, json: async () => ({}) }],
    ["an empty answer", { ok: true, status: 200, json: async () => null }],
  ])("price lookup gives %s: no checkout, and the button works again", async (_, response) => {
    price = response;
    const buyInModal = openTile("None");

    fireEvent.click(buyInModal);
    expect(buyInModal).toBeDisabled();

    await waitFor(() => expect(buyInModal).toBeEnabled());
    expect(callsTo("/ContentPrices/for")).toHaveLength(1);
    expect(bodies()).toHaveLength(0);
  });
});
