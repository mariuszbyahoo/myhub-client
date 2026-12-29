import { buildNavItems, STATIC_NAV_ITEMS } from "./MyHubShell";

// The data-driven nav assembly (one source for the desktop sidebar AND the mobile bar). Tests the
// visibility gates and the appended auto-generated in-app pages, without rendering the whole shell.

const ids = (items) => items.map((i) => i.id);

describe("buildNavItems — static gating", () => {
  test("anonymous: Library + Courses + About (My content is auth-gated, admin hidden)", () => {
    const { mainItems, adminItems } = buildNavItems([], { isAuthenticated: false, isAdmin: false, hasCollections: true });
    expect(ids(mainItems)).toEqual(["library", "collections", "about"]);
    expect(adminItems).toEqual([]);
  });

  test("authenticated non-admin: Library + Courses + My content + Watchlist + About, no admin", () => {
    const { mainItems, adminItems } = buildNavItems([], { isAuthenticated: true, isAdmin: false, hasCollections: true });
    expect(ids(mainItems)).toEqual(["library", "collections", "my-content", "watchlist", "about"]);
    expect(adminItems).toEqual([]);
  });

  test("admin: panel opener + Pages shortcut + the two full-page tools (Users lives in the modal)", () => {
    const { mainItems, adminItems } = buildNavItems([], { isAuthenticated: true, isAdmin: true, hasCollections: true });
    expect(ids(mainItems)).toEqual(["library", "collections", "my-content", "watchlist", "about"]);
    expect(ids(adminItems)).toEqual(["admin-panel", "admin-pages", "films-upload", "stripe"]);
  });

  test("the Pages shortcut is admin-gated and hidden from non-admins", () => {
    const { adminItems } = buildNavItems([], { isAuthenticated: true, isAdmin: true, hasCollections: true });
    const pages = adminItems.find((i) => i.id === "admin-pages");
    expect(pages).toMatchObject({ kind: "action", action: "admin-pages", gate: "admin" });
    expect(pages.to).toBeUndefined(); // opens the modal, not a route

    const nonAdmin = buildNavItems([], { isAuthenticated: true, isAdmin: false, hasCollections: true });
    expect(ids(nonAdmin.adminItems)).toEqual([]);
    expect(ids(nonAdmin.mainItems)).not.toContain("admin-pages");
  });

  test("the Admin panel entry is a route-less action, and stays hidden from non-admins", () => {
    const { adminItems } = buildNavItems([], { isAuthenticated: true, isAdmin: true, hasCollections: true });
    const panel = adminItems.find((i) => i.id === "admin-panel");
    expect(panel).toMatchObject({ kind: "action", action: "admin-panel", gate: "admin" });
    expect(panel.to).toBeUndefined(); // no route — it opens the modal

    const nonAdmin = buildNavItems([], { isAuthenticated: true, isAdmin: false, hasCollections: true });
    expect(ids(nonAdmin.adminItems)).toEqual([]);
    expect(ids(nonAdmin.mainItems)).not.toContain("admin-panel");
  });
});

describe("buildNavItems — Courses entry gated on a non-empty catalogue", () => {
  test("hidden while the public catalogue is empty (default / hasCollections:false), for EVERY viewer", () => {
    for (const who of [
      { isAuthenticated: false, isAdmin: false },
      { isAuthenticated: true, isAdmin: false },
      { isAuthenticated: true, isAdmin: true },
    ]) {
      expect(ids(buildNavItems([], who).mainItems)).not.toContain("collections");          // default false
      expect(ids(buildNavItems([], { ...who, hasCollections: false }).mainItems)).not.toContain("collections");
    }
  });

  test("reappears automatically once a collection exists (hasCollections:true)", () => {
    expect(ids(buildNavItems([], { isAuthenticated: false, isAdmin: false, hasCollections: true }).mainItems)).toContain("collections");
  });

  test("gating is independent of the auth gate — the Courses entry stays a public 'always' item", () => {
    const collections = STATIC_NAV_ITEMS.find((i) => i.id === "collections");
    expect(collections).toMatchObject({ gate: "always", requiresCollections: true });
  });
});

describe("buildNavItems — Courses entry switched off for the instance", () => {
  test("showCourses:false hides it for every viewer, even with a non-empty catalogue", () => {
    for (const who of [
      { isAuthenticated: false, isAdmin: false },
      { isAuthenticated: true, isAdmin: false },
      { isAuthenticated: true, isAdmin: true },
    ]) {
      const on = ids(buildNavItems([], { ...who, hasCollections: true, showCourses: true }).mainItems);
      const off = ids(buildNavItems([], { ...who, hasCollections: true, showCourses: false }).mainItems);
      expect(on).toContain("collections");
      expect(off).toEqual(on.filter((id) => id !== "collections"));
    }
  });
});

describe("buildNavItems — dynamic in-app pages + category grouping (phase 5)", () => {
  // Server-ordered by NavOrder; two Docs pages, two uncategorized.
  const pages = [
    { slug: "guide", title: "Guide", navCategory: null, navOrder: 1 },
    { slug: "setup", title: "Setup", navCategory: "Docs", navOrder: 2 },
    { slug: "api-ref", title: "API", navCategory: "Docs", navOrder: 3 },
    { slug: "blog", title: "Blog", navCategory: null, navOrder: 4 },
  ];

  test("uncategorized pages are top-level leaves; same-category pages fold into ONE group, in server order", () => {
    const { mainItems } = buildNavItems(pages, { isAuthenticated: false, isAdmin: false, hasCollections: true });
    // Static (anon) = library, collections, about; then guide (leaf), the Docs group (first appearance), blog (leaf).
    expect(ids(mainItems)).toEqual(["library", "collections", "about", "page-guide", "cat-Docs", "page-blog"]);
  });

  test("a category entry is a group carrying its pages in server order", () => {
    const { mainItems } = buildNavItems(pages, { isAuthenticated: false, isAdmin: false, hasCollections: true });
    const group = mainItems.find((i) => i.id === "cat-Docs");
    expect(group).toMatchObject({ kind: "group", category: "Docs" });
    expect(group.items.map((i) => i.id)).toEqual(["page-setup", "page-api-ref"]);
  });

  test("uncategorized page -> flat /p/:slug soft Link; categorized page -> /p/:category/:slug", () => {
    const { mainItems } = buildNavItems(pages, { isAuthenticated: true, isAdmin: false, hasCollections: true });
    const guide = mainItems.find((i) => i.id === "page-guide");
    expect(guide).toMatchObject({ to: "/p/guide", kind: "link", labelText: "Guide" });
    const setup = mainItems.find((i) => i.id === "cat-Docs").items.find((i) => i.id === "page-setup");
    expect(setup).toMatchObject({ to: "/p/Docs/setup", kind: "link", labelText: "Setup" });
  });

  test("dynamic page leaves use the dot/bullet icon (top-level and nested)", () => {
    const { mainItems } = buildNavItems(pages, { isAuthenticated: false, isAdmin: false, hasCollections: true });
    expect(mainItems.find((i) => i.id === "page-guide").icon).toBe("•"); // top-level
    expect(mainItems.find((i) => i.id === "cat-Docs").items[0].icon).toBe("•"); // nested under a category
  });

  test("empty / undefined nav response leaves only the static items", () => {
    expect(ids(buildNavItems(undefined, { isAuthenticated: true, isAdmin: false, hasCollections: true }).mainItems))
      .toEqual(["library", "collections", "my-content", "watchlist", "about"]);
    expect(ids(buildNavItems([], { isAuthenticated: true, isAdmin: false, hasCollections: true }).mainItems))
      .toEqual(["library", "collections", "my-content", "watchlist", "about"]);
  });

  test("About is a static soft-link (in-app, phase 4) and is NOT duplicated by a dynamic page", () => {
    const about = STATIC_NAV_ITEMS.find((i) => i.id === "about");
    expect(about).toMatchObject({ to: "/about", kind: "link" }); // soft nav since /about is now a SPA route
    const { mainItems } = buildNavItems(pages, { isAuthenticated: false, isAdmin: false, hasCollections: true });
    expect(mainItems.filter((i) => i.to === "/about")).toHaveLength(1);
  });
});
