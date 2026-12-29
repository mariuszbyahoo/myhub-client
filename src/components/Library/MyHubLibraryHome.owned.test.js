import { render, screen, act } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

// KAN-76 — OWNERSHIP DISPLAY CONTRACT, end to end through the REAL chain:
//   /Entitlements/mine + the server `owned` flag -> useViewerCapabilities -> access.js -> which TILE renders.
// Nothing in this file is stubbed except auth, i18n and the neighbouring sections, so a regression in any
// link of that chain fails here.
//
// The bug it pins: a video bought as part of a COLLECTION has no per-video entitlement, so the old
// ownedIds-by-targetId check called it un-owned and drew a lock + cart over content that actually plays.

jest.mock("react-i18next", () => ({ useTranslation: () => ({ t: (k) => k }) }));
jest.mock("../ConfirmationDialog", () => () => null);
jest.mock("../Helpers/useAuthFetch", () => ({ useAuthFetch: () => jest.fn() }));
jest.mock("./MyContentSection", () => () => null); // covered by its own test
jest.mock("../Engagement/HomeRails", () => () => null); // KAN-166 rails: covered by their own test
jest.mock("./useFeaturedShelf", () => ({
  useFeaturedShelf: () => ({
    featured: [], featuredLoaded: false, notice: "", busy: false,
    isFeatured: () => false, toggleFeatured: () => {}, moveFeatured: () => {}, dropFeatured: () => {}, setNotice: () => {},
  }),
}));
jest.mock("../Account/AuthContext", () => ({
  useAuth: () => ({
    isAuthenticated: true,
    isAwaitingForSubscription: false,
    subscriptionEndDateLocal: null, // NOT a subscriber — so access can only come from ownership
    userRole: "user",
    login: () => {},
  }),
}));

const MyHubLibraryHome = require("./MyHubLibraryHome").default;

// Three gated, buyable videos — identical flags, so the ONLY thing that can differ is ownership.
const gated = (id, name, extra) => ({
  id, name, isPublic: false, includedInSubscription: false, hasOneTimePrice: true,
  oneTimePrice: { amount: 9900, currency: "pln" }, ...extra,
});
const FILMS = [
  gated("v-coll", "CollectionFilm", { owned: true }),   // owned via a collection: server says so, ownedIds can't
  gated("v-direct", "DirectFilm"),                       // owned directly: no `owned` field, ownedIds knows it
  gated("v-locked", "LockedFilm", { owned: false }),     // not owned at all
];
const ENTITLEMENTS = [{ id: "e1", targetType: 0, targetId: "v-direct" }];

const cardFor = (name) => screen.getByText(name).closest(".mh-card");

beforeEach(() => {
  global.fetch = jest.fn((url) => {
    if (String(url).includes("/Entitlements/mine")) {
      return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(ENTITLEMENTS) });
    }
    return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ films: FILMS }) });
  });
});
afterEach(() => jest.clearAllMocks());

const renderLibrary = async () => {
  await act(async () => { render(<MemoryRouter><MyHubLibraryHome /></MemoryRouter>); });
};

describe("library tiles reflect ownership from the server `owned` flag", () => {
  test("owned via a COLLECTION: Purchased label, no lock and no cart", async () => {
    await renderLibrary();
    const card = cardFor("CollectionFilm");
    expect(card.querySelector(".mh-badge")).toHaveTextContent("MhOwnedBadge");
    expect(card.querySelector(".mh-prem-lock")).toBeNull();          // no lock
    expect(card.querySelector(".mh-poster.buy")).toBeNull();         // no buy affordance
    expect(card.querySelector(".mh-card-sub")).toHaveTextContent("MhOwnedBadge"); // caption agrees
  });

  test("owned DIRECTLY still shows Purchased (regression — the ownedIds path keeps working)", async () => {
    await renderLibrary();
    const card = cardFor("DirectFilm");
    expect(card.querySelector(".mh-badge")).toHaveTextContent("MhOwnedBadge");
    expect(card.querySelector(".mh-prem-lock")).toBeNull();
    expect(card.querySelector(".mh-poster.buy")).toBeNull();
  });

  test("NOT owned: the gated video still renders the lock/buy tile and no Purchased label", async () => {
    await renderLibrary();
    const card = cardFor("LockedFilm");
    expect(card.querySelector(".mh-badge")).toBeNull();
    expect(card.querySelector(".mh-prem-lock")).not.toBeNull();      // lock is there
    expect(card.querySelector(".mh-poster.buy")).not.toBeNull();     // and so is the cart
  });
});
