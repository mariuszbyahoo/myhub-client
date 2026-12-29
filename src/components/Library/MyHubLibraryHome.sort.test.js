import { render, screen, act, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

// KAN-166: catalogue sort chips (Newest / Most viewed / Most liked -> ?sort=) and the counts on tiles.

jest.mock("react-i18next", () => ({ useTranslation: () => ({ t: (k, o) => (o && o.n != null ? `${k}:${o.n}` : k) }) }));
jest.mock("../ConfirmationDialog", () => () => null);
jest.mock("../Helpers/useAuthFetch", () => ({ useAuthFetch: () => jest.fn() }));
jest.mock("./MyContentSection", () => () => null);
jest.mock("../Engagement/HomeRails", () => () => null); // covered by its own test
jest.mock("./useFeaturedShelf", () => ({
  useFeaturedShelf: () => ({
    featured: [], featuredLoaded: false, notice: "", busy: false,
    isFeatured: () => false, toggleFeatured: () => {}, moveFeatured: () => {}, dropFeatured: () => {}, setNotice: () => {},
  }),
}));
jest.mock("../Account/AuthContext", () => ({
  useAuth: () => ({
    isAuthenticated: false,
    isAwaitingForSubscription: false,
    subscriptionEndDateLocal: null,
    userRole: "",
    login: () => {},
  }),
}));

const MyHubLibraryHome = require("./MyHubLibraryHome").default;

const FILMS = [{ id: "v1", name: "Public film", isPublic: true, viewCount: 1234, likeCount: 56 }];
const filmCalls = () => global.fetch.mock.calls.map(([u]) => String(u)).filter((u) => u.includes("/blobs/films"));

beforeEach(() => {
  global.fetch = jest.fn(() =>
    Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ films: FILMS }) })
  );
});
afterEach(() => jest.clearAllMocks());

const renderLibrary = async () => {
  await act(async () => {
    render(<MemoryRouter><MyHubLibraryHome /></MemoryRouter>);
  });
};

test("loads newest first, and each chip refetches with its ?sort=", async () => {
  await renderLibrary();
  expect(filmCalls()).toHaveLength(1);
  expect(filmCalls()[0]).toContain("sort=newest");
  expect(screen.getByText("MhSortNewest")).toHaveAttribute("aria-pressed", "true");

  await act(async () => { fireEvent.click(screen.getByText("MhSortMostViewed")); });
  expect(filmCalls()[1]).toContain("sort=views");
  expect(screen.getByText("MhSortMostViewed")).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByText("MhSortNewest")).toHaveAttribute("aria-pressed", "false");

  await act(async () => { fireEvent.click(screen.getByText("MhSortMostLiked")); });
  expect(filmCalls()[2]).toContain("sort=likes");
});

test("tiles show compact view and like counts", async () => {
  await renderLibrary();
  const stats = screen.getByText("Public film").closest(".mh-card").querySelector("[data-testid='tile-stats']");
  expect(stats).toHaveTextContent("MhViewsCount:1.2k");
  expect(stats).toHaveTextContent("MhLikesCount:56");
});
