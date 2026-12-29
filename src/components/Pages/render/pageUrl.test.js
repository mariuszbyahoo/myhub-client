import { pageUrl, canonicalRedirect } from "./pageUrl";

describe("pageUrl — canonical in-app URL", () => {
  test("no category -> flat /p/:slug", () => {
    expect(pageUrl({ slug: "guide" })).toBe("/p/guide");
    expect(pageUrl({ slug: "guide", navCategory: null })).toBe("/p/guide");
  });
  test("with category -> /p/:category/:slug", () => {
    expect(pageUrl({ slug: "setup", navCategory: "Docs" })).toBe("/p/Docs/setup");
  });
  test("segments are URL-encoded (category with a space)", () => {
    expect(pageUrl({ slug: "a b", navCategory: "My Docs" })).toBe("/p/My%20Docs/a%20b");
  });
});

describe("canonicalRedirect — old->new redirect decision", () => {
  const cat = { slug: "setup", navCategory: "Docs" };   // canonical /p/Docs/setup
  const flat = { slug: "guide", navCategory: null };    // canonical /p/guide

  test("old flat /p/:slug of a now-categorized page -> redirect to /p/:category/:slug", () => {
    expect(canonicalRedirect("/p/setup", cat, false)).toBe("/p/Docs/setup");
  });
  test("already canonical -> no redirect (null)", () => {
    expect(canonicalRedirect("/p/Docs/setup", cat, false)).toBeNull();
    expect(canonicalRedirect("/p/guide", flat, false)).toBeNull();
  });
  test("wrong category segment -> redirect to the canonical category", () => {
    expect(canonicalRedirect("/p/Wrong/setup", cat, false)).toBe("/p/Docs/setup");
  });
  test("category segment on a now-uncategorized page -> redirect down to /p/:slug", () => {
    expect(canonicalRedirect("/p/Docs/guide", flat, false)).toBe("/p/guide");
  });
  test("fixed-mount usages (About, root) never redirect", () => {
    expect(canonicalRedirect("/about", cat, true)).toBeNull();
    expect(canonicalRedirect("/", cat, true)).toBeNull();
  });
  test("missing doc / slug -> no redirect", () => {
    expect(canonicalRedirect("/p/x", null, false)).toBeNull();
    expect(canonicalRedirect("/p/x", {}, false)).toBeNull();
  });
});
