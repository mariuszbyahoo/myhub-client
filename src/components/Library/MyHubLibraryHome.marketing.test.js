import { render, screen, act } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

// LIBRARY-MARKETING-ROW gate contract: the admin-only "Marketing" row is gated by the SAME isAdmin
// capability as the Film-upload button, and it's a MOUNT guard (not CSS) — for a non-admin the row never
// mounts, so its data-fetch effect never fires. A mount spy stands in for MarketingRow's real fetch effect.

let mockAdminFlag = false;
const mockMountSpy = jest.fn();

jest.mock("react-i18next", () => ({ useTranslation: () => ({ t: (k) => k }) }));
jest.mock("./MyHubCard", () => () => <div />);
jest.mock("./MyHubPremiumTile", () => () => <div />);
jest.mock("../ConfirmationDialog", () => () => null);
jest.mock("../Helpers/useAuthFetch", () => ({ useAuthFetch: () => jest.fn() }));
jest.mock("./useFeaturedShelf", () => ({
  useFeaturedShelf: () => ({
    featured: [], featuredLoaded: true, notice: "", busy: false,
    isFeatured: () => false, toggleFeatured: () => {}, moveFeatured: () => {}, dropFeatured: () => {}, setNotice: () => {},
  }),
}));
jest.mock("./useViewerCapabilities", () => ({
  useViewerCapabilities: () => ({ isAdmin: mockAdminFlag, hasSubscription: false, ownedIds: new Set(), owns: () => false, hasAccessTo: () => mockAdminFlag, canBuy: () => false }),
}));
jest.mock("../Account/AuthContext", () => ({
  useAuth: () => ({ isAuthenticated: mockAdminFlag, isAwaitingForSubscription: false, subscriptionEndDateLocal: null }),
}));
// MarketingRow replaced by a mount-tracking stub: if the parent mounts it, its (real) fetch effect would run.
jest.mock("./MarketingRow", () => {
  const React = require("react");
  return function MarketingRowStub() {
    React.useEffect(() => { mockMountSpy(); }, []);
    return <div data-testid="marketing-row" />;
  };
});

const MyHubLibraryHome = require("./MyHubLibraryHome").default;

describe("MyHubLibraryHome — Marketing row gated by the same isAdmin as Film upload", () => {
  beforeEach(() => {
    mockMountSpy.mockClear();
    global.fetch = jest.fn(() => Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ films: [] }) }));
  });
  afterEach(() => jest.clearAllMocks());

  // flush the page-level /blobs/films fetch (settles after render) so no update escapes act().
  const renderApp = async () => { await act(async () => { render(<MemoryRouter><MyHubLibraryHome /></MemoryRouter>); }); };

  test("admin: BOTH the Film-upload button and the Marketing row mount", async () => {
    mockAdminFlag = true;
    await renderApp();
    expect(screen.getByText(/FilmUpload/)).toBeInTheDocument();       // the admin-gated upload button
    expect(screen.getByTestId("marketing-row")).toBeInTheDocument();  // the admin-only row
    expect(mockMountSpy).toHaveBeenCalledTimes(1);                        // its fetch effect ran
  });

  test("non-admin: NEITHER mounts — the row never renders and its fetch effect never fires", async () => {
    mockAdminFlag = false;
    await renderApp();
    expect(screen.queryByText(/FilmUpload/)).not.toBeInTheDocument();
    expect(screen.queryByTestId("marketing-row")).not.toBeInTheDocument();
    expect(mockMountSpy).not.toHaveBeenCalled();                          // proves: unmounted => no request
  });
});
