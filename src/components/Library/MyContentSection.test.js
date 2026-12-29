import { render, screen, act } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

// KAN-76 — the "My content" section: owned COLLECTIONS with their videos, plus owned standalone videos,
// sourced from the endpoints the app already has (GET /Collections/{id}, GET /blobs/getMetadata).

jest.mock("react-i18next", () => ({ useTranslation: () => ({ t: (k) => k }) }));

const MyContentSection = require("./MyContentSection").default;
const { PublicConfigProvider } = require("../Config/PublicConfigContext");

const COLLECTION = {
  id: "c1",
  name: "Kurs Reacta",
  videos: [{ id: "cv1", name: "Lekcja 1" }, { id: "cv2", name: "Lekcja 2" }],
};
const SINGLE = { id: "v9", name: "Pojedynczy film", isPublic: false, hasOneTimePrice: true };

// Stands in for the library home's real renderTile: records what it was handed, renders the name and the
// `owned` value so the assertions can see whether the section marked the item as purchased.
const renderTile = (v, prefix = "") => (
  <div key={`${prefix}${v.id}`} data-testid={`tile-${v.id}`} data-owned={String(v.owned === true)}>
    {v.name}
  </div>
);

const mockFetch = (overrides = {}) => {
  global.fetch = jest.fn((url) => {
    const u = String(url);
    if (overrides.fail) return Promise.reject(new Error("offline"));
    if (u.includes("/Collections/")) {
      return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(COLLECTION) });
    }
    if (u.includes("/blobs/getMetadata")) {
      return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(SINGLE) });
    }
    return Promise.resolve({ ok: false, status: 404, json: () => Promise.resolve({}) });
  });
};

const renderSection = async (props) => {
  await act(async () => {
    render(
      <MemoryRouter>
        <MyContentSection renderTile={renderTile} {...props} />
      </MemoryRouter>
    );
  });
};

afterEach(() => jest.clearAllMocks());

describe("MyContentSection", () => {
  test("lists each owned collection with its videos, plus owned standalone videos", async () => {
    mockFetch();
    await renderSection({
      ownedCollectionIds: new Set(["c1"]),
      ownedVideoIds: new Set(["v9"]),
    });

    expect(screen.getByText("MhMyContent")).toBeInTheDocument();
    expect(screen.getByText("Kurs Reacta")).toBeInTheDocument();      // the collection heading
    expect(screen.getByTestId("tile-cv1")).toBeInTheDocument();       // its videos
    expect(screen.getByTestId("tile-cv2")).toBeInTheDocument();
    expect(screen.getByTestId("tile-v9")).toBeInTheDocument();        // the standalone purchase
    expect(screen.getByText("MhMyContentSingles")).toBeInTheDocument();

    // Everything here is purchased by construction — the tiles must be told, or they'd render a lock.
    for (const id of ["cv1", "cv2", "v9"]) {
      expect(screen.getByTestId(`tile-${id}`)).toHaveAttribute("data-owned", "true");
    }

    // Reuses the course endpoint rather than inventing one.
    const urls = global.fetch.mock.calls.map((c) => String(c[0]));
    expect(urls.some((u) => u.includes("/Collections/c1"))).toBe(true);
  });

  test.each([[true], [false]])("the collection name is a link only while the catalogue is shown (showCourses: %s)", async (showCourses) => {
    mockFetch();
    await act(async () => {
      render(
        <PublicConfigProvider value={{ branding: { layout: { showCourses } } }}>
          <MemoryRouter>
            <MyContentSection renderTile={renderTile} ownedCollectionIds={new Set(["c1"])} ownedVideoIds={new Set()} />
          </MemoryRouter>
        </PublicConfigProvider>
      );
    });

    expect(screen.getByRole("heading", { name: "Kurs Reacta" })).toBeInTheDocument();
    expect(screen.queryAllByRole("link", { name: "Kurs Reacta" })).toHaveLength(showCourses ? 1 : 0);
    expect(screen.getByTestId("tile-cv1")).toBeInTheDocument(); // its videos stay reachable
  });

  test("a video inside an owned collection is not repeated as a standalone purchase", async () => {
    mockFetch();
    await renderSection({
      ownedCollectionIds: new Set(["c1"]),
      ownedVideoIds: new Set(["cv1"]), // also bought on its own
    });

    expect(screen.getAllByTestId("tile-cv1")).toHaveLength(1);
    // ...and it was never fetched a second time as a single.
    const urls = global.fetch.mock.calls.map((c) => String(c[0]));
    expect(urls.some((u) => u.includes("getMetadata"))).toBe(false);
    // With no standalone group there is nothing to disambiguate, so no extra heading.
    expect(screen.queryByText("MhMyContentSingles")).not.toBeInTheDocument();
  });

  test("owns nothing: renders no section at all and fires no request", async () => {
    mockFetch();
    await renderSection({ ownedCollectionIds: new Set(), ownedVideoIds: new Set() });

    expect(screen.queryByText("MhMyContent")).not.toBeInTheDocument();
    expect(global.fetch).not.toHaveBeenCalled();
  });

  test("every fetch failing shows the retry affordance, not a hung spinner", async () => {
    mockFetch({ fail: true });
    await renderSection({ ownedCollectionIds: new Set(["c1"]), ownedVideoIds: new Set() });

    expect(screen.queryByText("PpLoading")).not.toBeInTheDocument(); // never a hung spinner
    expect(screen.getByRole("alert")).toHaveTextContent("MhLoadFailed");
    expect(screen.getByRole("button", { name: "MhRetry" })).toBeInTheDocument();
  });
});
