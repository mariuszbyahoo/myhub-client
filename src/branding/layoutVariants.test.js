import { render, screen, act, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import BrandingProvider from "./BrandingProvider";
import { PublicConfigProvider } from "../components/Config/PublicConfigContext";
import { layoutVariant, DEFAULT_LAYOUT } from "../components/Config/branding";
import LibraryItems from "../components/Library/LibraryItems";
import MyHubCard from "../components/Library/MyHubCard";
import MyHubPremiumTile from "../components/Library/MyHubPremiumTile";
import { HeroSection } from "../components/Pages/render/sections";

// KAN-125 — the layout variants (Layer 3). Every assertion here is on the DOM SHAPE a variant renders
// (which element holds which, what is a list, what sits inside the poster), never on a class name: a
// variant that only swapped a class would pass a class assertion and still be the same product.
// Variants reach the components through the REAL chain — PublicConfigProvider's `value` escape hatch
// -> normalizeBranding -> BrandingProvider -> useBranding — so the unknown-value fallback is exercised too.

jest.mock("react-i18next", () => ({ useTranslation: () => ({ t: (k) => k }) }));
jest.mock("../components/Account/AuthContext", () => ({
  useAuth: () => ({ isAuthenticated: false, userEmail: "", userRole: "", login: () => {}, logout: () => {} }),
}));
jest.mock("../components/ConsentContext/ConsentContext", () => ({
  useConsent: () => ({ showConsentPopup: false, acceptCookies: () => {} }),
}));
jest.mock("../components/Admin/AdminPanel", () => () => null);
jest.mock("../components/Footer", () => () => <footer>footer</footer>);
jest.mock("../components/Announcements/AnnouncementsBell", () => () => null);
jest.mock("../components/Account/Login", () => () => <span>login</span>);
jest.mock("../components/Account/Register", () => () => <span>register</span>);
jest.mock("../components/Account/LogoutLink", () => () => <span>logout</span>);

const MyHubShell = require("../components/MyHub/MyHubShell").default;

const withLayout = (layout, ui) => (
  <PublicConfigProvider value={{ coolingOffMode: "None", branding: layout === undefined ? undefined : { layout } }}>
    <BrandingProvider>
      <MemoryRouter>{ui}</MemoryRouter>
    </BrandingProvider>
  </PublicConfigProvider>
);

beforeEach(() => {
  global.fetch = jest.fn(() => Promise.resolve({ ok: true, json: () => Promise.resolve([]) }));
});
afterEach(() => {
  jest.clearAllMocks();
  document.body.removeAttribute("style");
});

describe("layoutVariant — unknown values fall back to the axis default without throwing", () => {
  test.each([
    ["nav", "Floating"], ["library", 2], ["hero", null], ["density", undefined], ["density", "compact"],
  ])("%s = %p -> default", (axis, value) => {
    expect(() => layoutVariant(axis, value)).not.toThrow();
    expect(layoutVariant(axis, value)).toBe(DEFAULT_LAYOUT[axis]);
  });

  test("known values pass through", () => {
    expect(layoutVariant("library", "Masonry")).toBe("Masonry");
    expect(layoutVariant("density", "Compact")).toBe("Compact");
  });
});

// ── Nav ─────────────────────────────────────────────────────────────────────────────────────────────
describe("nav variant — the shell composition", () => {
  const renderShell = async (layout) => {
    let utils;
    await act(async () => {
      utils = render(withLayout(layout, <MyHubShell><p>routed screen</p></MyHubShell>));
    });
    return utils;
  };
  // The desktop nav is the one holding the Library link that is not in the phone's bottom bar.
  const desktopNav = (container) =>
    [...container.querySelectorAll("nav")].find((n) => n.getAttribute("aria-label") !== "Primary");

  test("Sidebar (default): the nav sits in an <aside> BESIDE the main column", async () => {
    const { container } = await renderShell(undefined);
    const nav = desktopNav(container);
    const aside = nav.closest("aside");
    expect(aside).not.toBeNull();
    expect(nav.closest("header")).toBeNull();
    // aside and the main column are siblings in one row container
    const main = screen.getByText("routed screen").parentElement.parentElement;
    expect(main.parentElement).toBe(aside.parentElement);
    expect(within(nav).getByText("PpLibrary")).toBeInTheDocument();
  });

  test("Topbar: the nav sits in a <header> ABOVE the main column, with no sidebar at all", async () => {
    const { container } = await renderShell({ nav: "Topbar" });
    const nav = desktopNav(container);
    const header = nav.closest("header");
    expect(header).not.toBeNull();
    expect(container.querySelector("aside")).toBeNull();
    const main = screen.getByText("routed screen").parentElement.parentElement;
    expect(main.parentElement).toBe(header.parentElement);
    expect(header.compareDocumentPosition(main) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // the language switch and the account entries moved into the header with the nav
    expect(within(header).getByText("PL")).toBeInTheDocument();
    expect(within(header).getByText("login")).toBeInTheDocument();
    expect(within(nav).getByText("PpLibrary")).toBeInTheDocument();
  });

  test("an unknown nav variant renders the Sidebar", async () => {
    const { container } = await renderShell({ nav: "Floating" });
    expect(container.querySelector("aside")).not.toBeNull();
  });
});

// ── Library ─────────────────────────────────────────────────────────────────────────────────────────
describe("library variant — the collection frame", () => {
  const ITEMS = [{ id: "a" }, { id: "b" }, { id: "c" }];
  const renderTile = (v) => <article key={v.id} data-testid={`tile-${v.id}`} />;
  const tiles = () => ITEMS.map((v) => screen.getByTestId(`tile-${v.id}`));
  const frame = (variant) => render(<LibraryItems variant={variant} items={ITEMS} renderTile={renderTile} />);

  test("Grid (default): every tile is a direct child of ONE flat container", () => {
    const { container } = frame("Grid");
    const parents = new Set(tiles().map((t) => t.parentElement));
    expect(parents.size).toBe(1);
    expect(container.querySelector("ol, ul, li")).toBeNull();
  });

  test("List: an ordered list, one <li> row per video, each holding its tile", () => {
    const { container } = frame("List");
    const list = container.querySelector("ol");
    expect(list).not.toBeNull();
    expect(list.children).toHaveLength(ITEMS.length);
    tiles().forEach((t, i) => {
      expect(t.parentElement.tagName).toBe("LI");
      expect(t.parentElement).toBe(list.children[i]);
    });
  });

  test("Masonry: every tile is wrapped in its OWN brick inside a shared flow, and it is not a list", () => {
    const { container } = frame("Masonry");
    const bricks = tiles().map((t) => t.parentElement);
    expect(new Set(bricks).size).toBe(ITEMS.length);
    expect(new Set(bricks.map((b) => b.parentElement)).size).toBe(1);
    bricks.forEach((b) => expect(b.children).toHaveLength(1));
    expect(container.querySelector("ol, ul, li")).toBeNull();
  });

  test("an unknown library variant renders the Grid without throwing", () => {
    expect(() => frame("Carousel")).not.toThrow();
    expect(new Set(tiles().map((t) => t.parentElement)).size).toBe(1);
  });
});

// ── Density ─────────────────────────────────────────────────────────────────────────────────────────
describe("density — the tile takes it as a prop", () => {
  const video = { id: "v1", name: "Film One", isPublic: true };
  const buyable = {
    id: "v2", name: "Film Two", isPublic: false, hasOneTimePrice: true, oneTimePrice: { amount: 1000, currency: "pln" },
  };
  const subOnly = { id: "v3", name: "Film Three", isPublic: false, includedInSubscription: true };
  // the poster is the tile's play/lock link or buy button
  const posterOf = (name) => screen.getByText(name).closest("a, button");

  test("Comfortable (default): the title sits BELOW the poster, outside it", () => {
    render(<MemoryRouter><MyHubCard video={video} /></MemoryRouter>);
    expect(posterOf("Film One")).toBeNull();
  });

  test("Compact: the title sits INSIDE the poster (playable card)", () => {
    render(<MemoryRouter><MyHubCard video={video} density="Compact" /></MemoryRouter>);
    expect(posterOf("Film One")).toHaveAttribute("href", "/player/v1");
  });

  test("Compact: the title sits INSIDE the poster (buy tile and subscription-only tile)", () => {
    render(<MemoryRouter><MyHubPremiumTile video={buyable} density="Compact" /><MyHubPremiumTile video={subOnly} density="Compact" /></MemoryRouter>);
    expect(posterOf("Film Two").tagName).toBe("BUTTON");
    expect(posterOf("Film Three")).toHaveAttribute("href", "/player/v3");
  });

  test("Comfortable premium tiles keep the title outside the poster", () => {
    render(<MemoryRouter><MyHubPremiumTile video={buyable} /><MyHubPremiumTile video={subOnly} /></MemoryRouter>);
    expect(posterOf("Film Two")).toBeNull();
    expect(posterOf("Film Three")).toBeNull();
  });

  test("an unknown density renders Comfortable", () => {
    render(<MemoryRouter><MyHubCard video={video} density="Cosy" /></MemoryRouter>);
    expect(posterOf("Film One")).toBeNull();
  });
});

// ── Hero ────────────────────────────────────────────────────────────────────────────────────────────
describe("hero variant — the landing hero section", () => {
  const section = {
    type: "hero", heading: "Welcome", subheading: "The long pitch", backgroundImageKey: "https://cdn.example/bg.jpg",
    cta: null,
  };
  const renderHero = (layout) => render(withLayout(layout, <HeroSection section={section} />));

  test("Full (default): heading and subheading in one centred block", () => {
    const { container } = renderHero(undefined);
    const hero = screen.getByRole("heading", { level: 1, name: "Welcome" }).closest("section");
    expect(within(hero).getByText("The long pitch")).toBeInTheDocument();
    expect(container.querySelectorAll("section")).toHaveLength(1);
  });

  test("Compact: heading only — no subheading, no background", () => {
    renderHero({ hero: "Compact" });
    const hero = screen.getByRole("heading", { level: 1, name: "Welcome" }).closest("section");
    expect(screen.queryByText("The long pitch")).toBeNull();
    expect(hero.getAttribute("style")).toBeNull();
  });

  test("None: no hero at all", () => {
    const { container } = renderHero({ hero: "None" });
    expect(container.querySelector("section")).toBeNull();
    expect(screen.queryByText("Welcome")).toBeNull();
  });

  test("an unknown hero variant renders Full", () => {
    renderHero({ hero: 7 });
    expect(screen.getByText("The long pitch")).toBeInTheDocument();
  });
});
