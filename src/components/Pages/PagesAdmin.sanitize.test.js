import { sanitizeSlug } from "./PagesAdmin";

// The live input sanitizer that makes a URL-unsafe slug/category impossible to type. Diacritics get
// dropped (the client strips; the backend Slugify transliterates) — either way the output is URL-safe.
describe("sanitizeSlug", () => {
  test("spaces become hyphens and everything is lowercased", () => {
    expect(sanitizeSlug("My Page")).toBe("my-page");
    expect(sanitizeSlug("a b c")).toBe("a-b-c");
    expect(sanitizeSlug("Docs")).toBe("docs");
  });

  test("disallowed characters are dropped (punctuation, diacritics, slashes)", () => {
    expect(sanitizeSlug("hi!there")).toBe("hithere");
    expect(sanitizeSlug("a/b")).toBe("ab");
    expect(sanitizeSlug("ĄĘ")).toBe(""); // non-ASCII stripped on the client
  });

  test("allowed chars (a-z 0-9 - _) pass through", () => {
    expect(sanitizeSlug("a_b-2")).toBe("a_b-2");
    expect(sanitizeSlug("pricing")).toBe("pricing");
  });

  test("empty / null -> empty", () => {
    expect(sanitizeSlug("")).toBe("");
    expect(sanitizeSlug(undefined)).toBe("");
    expect(sanitizeSlug(null)).toBe("");
  });

  test("output is ALWAYS within the URL-safe charset (no space/uppercase can survive)", () => {
    for (const input of ["Hello World!", "ĄĘ Test", "  spaced  ", "MiXeD/Case?", "słowo"]) {
      expect(sanitizeSlug(input)).toMatch(/^[a-z0-9_-]*$/);
    }
  });
});
