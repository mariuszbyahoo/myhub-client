import { act, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

// KAN-166: "Continue watching" + "Your watchlist" on the home page — signed-in only, hidden when empty.

let mockAuth;
jest.mock("react-i18next", () => ({ useTranslation: () => ({ t: (k) => k }) }));
jest.mock("../Account/AuthContext", () => ({ useAuth: () => mockAuth }));

const HomeRails = require("./HomeRails").default;
const { progressFraction } = require("./HomeRails");
const { __resetForTests } = require("../Account/authSession");

const tile = (id, extra) => ({ id, name: `Film ${id}`, durationSeconds: 1000, ...extra });

const mockApi = ({ progress = [], watchlist = [], fail = false } = {}) => {
  global.fetch = jest.fn((url) => {
    if (fail) return Promise.resolve({ ok: false, status: 500, json: async () => ({}) });
    const u = String(url);
    const films = u.includes("/me/progress") ? progress : u.includes("/me/watchlist") ? watchlist : [];
    return Promise.resolve({
      ok: true,
      status: 200,
      json: async () => ({ films, currentPage: 1, totalPages: 1, hasMore: false }),
    });
  });
};

// Stand-in for the library's renderTile: exposes the progress fraction it was handed. A plain function, not
// jest.fn: CRA's resetMocks would wipe a module-level mock implementation before every test.
const renderTile = (v, prefix, opts = {}) => (
  <div key={`${prefix}${v.id}`} data-testid={`tile-${prefix}${v.id}`} data-progress={opts.progress ?? ""}>
    {v.name}
  </div>
);

const renderRails = async () => {
  await act(async () => {
    render(
      <MemoryRouter>
        <HomeRails renderTile={renderTile} />
      </MemoryRouter>
    );
  });
};

beforeEach(() => {
  __resetForTests();
  jest.clearAllMocks();
  mockAuth = { isAuthenticated: true };
});

test("anonymous: renders nothing and never calls the per-user endpoints", async () => {
  mockAuth = { isAuthenticated: false };
  mockApi({ progress: [tile("a")], watchlist: [tile("b")] });
  await renderRails();
  expect(screen.queryByTestId("rail-continue")).toBeNull();
  expect(screen.queryByTestId("rail-watchlist")).toBeNull();
  expect(global.fetch).not.toHaveBeenCalled();
});

test("signed in with nothing in progress or saved: both rails are hidden", async () => {
  mockApi();
  await renderRails();
  expect(global.fetch).toHaveBeenCalledTimes(2);
  expect(screen.queryByTestId("rail-continue")).toBeNull();
  expect(screen.queryByTestId("rail-watchlist")).toBeNull();
});

test("a failed load hides the rails instead of showing an error", async () => {
  mockApi({ fail: true });
  await renderRails();
  expect(screen.queryByTestId("rail-continue")).toBeNull();
  expect(screen.queryByTestId("rail-watchlist")).toBeNull();
  expect(screen.queryByRole("alert")).toBeNull();
});

test("only the non-empty rail renders; continue watching passes the watched fraction", async () => {
  mockApi({ progress: [tile("a", { positionSeconds: 250 })] });
  await renderRails();
  expect(screen.getByTestId("rail-continue")).toHaveTextContent("MhContinueWatching");
  expect(screen.getByTestId("tile-cw-a")).toHaveAttribute("data-progress", "0.25");
  expect(screen.queryByTestId("rail-watchlist")).toBeNull();

  const progressCall = global.fetch.mock.calls.find(([u]) => String(u).includes("/me/progress"));
  expect(progressCall[0]).toContain("inProgress=true");
});

test("the watchlist rail links to /watchlist", async () => {
  mockApi({ watchlist: [tile("b")] });
  await renderRails();
  expect(screen.getByTestId("rail-watchlist")).toHaveTextContent("Film b");
  expect(screen.getByText("MhSeeAll").closest("a")).toHaveAttribute("href", "/watchlist");
  expect(screen.queryByTestId("rail-continue")).toBeNull();
});

test("progressFraction: unknown duration -> no bar; clamped to 0..1", () => {
  expect(progressFraction({ positionSeconds: 10 })).toBeNull();
  expect(progressFraction({ durationSeconds: 100, positionSeconds: 150 })).toBe(1);
  expect(progressFraction({ durationSeconds: 100, progressSeconds: 40 })).toBe(0.4);
});
