import { render, screen, act } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

// KAN-76 — "My content" is signed-in only, and it's a MOUNT guard (not CSS): for a logged-out visitor the
// section never renders, so its /Collections + /blobs/getMetadata fetches never fire. Same contract, and
// the same shape of test, as the admin-only Marketing row.

let mockAuthed = false;
const mockMountSpy = jest.fn();

jest.mock("react-i18next", () => ({ useTranslation: () => ({ t: (k) => k }) }));
jest.mock("./MyHubCard", () => () => <div />);
jest.mock("./MyHubPremiumTile", () => () => <div />);
jest.mock("../ConfirmationDialog", () => () => null);
jest.mock("../Helpers/useAuthFetch", () => ({ useAuthFetch: () => jest.fn() }));
jest.mock("./MarketingRow", () => () => null);
jest.mock("./useFeaturedShelf", () => ({
  useFeaturedShelf: () => ({
    featured: [], featuredLoaded: true, notice: "", busy: false,
    isFeatured: () => false, toggleFeatured: () => {}, moveFeatured: () => {}, dropFeatured: () => {}, setNotice: () => {},
  }),
}));
jest.mock("./useViewerCapabilities", () => ({
  useViewerCapabilities: () => ({
    isAdmin: false, hasSubscription: false,
    ownedIds: new Set(["v1"]), ownedCollectionIds: new Set(["c1"]),
    owns: () => true, hasAccessTo: () => true, canBuy: () => false,
  }),
}));
jest.mock("../Account/AuthContext", () => ({
  useAuth: () => ({ isAuthenticated: mockAuthed, isAwaitingForSubscription: false, subscriptionEndDateLocal: null }),
}));
// Mount-tracking stub: if the parent mounts it, the real component's fetch effects would run.
jest.mock("./MyContentSection", () => {
  const React = require("react");
  return function MyContentSectionStub() {
    React.useEffect(() => { mockMountSpy(); }, []);
    return <div data-testid="my-content" />;
  };
});

const MyHubLibraryHome = require("./MyHubLibraryHome").default;

describe("MyHubLibraryHome — 'My content' is hidden from logged-out visitors", () => {
  beforeEach(() => {
    mockMountSpy.mockClear();
    global.fetch = jest.fn(() => Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ films: [] }) }));
  });
  afterEach(() => jest.clearAllMocks());

  const renderApp = async () => { await act(async () => { render(<MemoryRouter><MyHubLibraryHome /></MemoryRouter>); }); };

  test("signed in: the section mounts", async () => {
    mockAuthed = true;
    await renderApp();
    expect(screen.getByTestId("my-content")).toBeInTheDocument();
    expect(mockMountSpy).toHaveBeenCalledTimes(1);
  });

  test("logged out: it never renders and never fetches", async () => {
    mockAuthed = false;
    await renderApp();
    expect(screen.queryByTestId("my-content")).not.toBeInTheDocument();
    expect(mockMountSpy).not.toHaveBeenCalled();
  });
});
