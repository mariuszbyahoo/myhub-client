import { DEFAULT_BRANDING, LAYOUT_VARIANTS, normalizeBranding } from "./branding";
import { normalizePublicConfig } from "./coolingOff";

// KAN-117. Same rule as the cooling-off and analytics slices: an unknown value is coerced to its
// default rather than trusted, and the default is today's MyHub appearance.

const VALID = Object.freeze({
  siteName: "Acme",
  logoUrl: "/branding/logo.svg",
  faviconUrl: "https://cdn.example.com/favicon.ico",
  ogImageUrl: null,
  heroImageUrl: "/branding/hero.jpg",
  heroImageMobileUrl: "/branding/hero-m.jpg",
  footer: { cta: { text: "Built here", url: "https://example.com/" } },
  appleTouchIconUrl: "/branding/touch.png",
  defaultLanguage: "pl",
  themePreset: "Editorial",
  tokenOverrides: { "--c-gold": "#7c3aed", "--c-text": "oklch(0.2 0.02 250)" },
  layout: { nav: "Topbar", library: "Masonry", hero: "Compact", density: "Compact", showCourses: false },
  stringOverrides: { "home.title": "Welcome" },
});

describe("branding normalisation", () => {
  test("passes a valid slice through unchanged", () => {
    expect(normalizeBranding(VALID)).toEqual(VALID);
  });

  test("normalizePublicConfig carries the slice through", () => {
    expect(normalizePublicConfig({ branding: VALID }).branding).toEqual(VALID);
  });

  test("an absent or garbled slice is the default", () => {
    for (const raw of [undefined, null, {}, "nonsense", 42, []]) {
      expect(normalizeBranding(raw)).toEqual(DEFAULT_BRANDING);
    }
    expect(normalizePublicConfig({}).branding).toEqual(DEFAULT_BRANDING);
  });

  test("an unknown preset is coerced to MyHub", () => {
    expect(normalizeBranding({ themePreset: "Neon" }).themePreset).toBe("MyHub");
    expect(normalizeBranding({ themePreset: "editorial" }).themePreset).toBe("MyHub");
    expect(normalizeBranding({ themePreset: 1 }).themePreset).toBe("MyHub");
  });

  test("an unknown layout variant is coerced to its default, per field", () => {
    const { layout } = normalizeBranding({
      layout: { nav: "Floating", library: "List", hero: 2, density: null },
    });
    expect(layout).toEqual({
      nav: LAYOUT_VARIANTS.nav[0],
      library: "List",
      hero: LAYOUT_VARIANTS.hero[0],
      density: LAYOUT_VARIANTS.density[0],
      showCourses: true,
    });
  });

  // Only an explicit false hides the catalogue: an API that predates the switch sends nothing.
  test("showCourses is on unless it is exactly false", () => {
    for (const on of [undefined, null, true, 0, "false"]) {
      expect(normalizeBranding({ layout: { showCourses: on } }).layout.showCourses).toBe(true);
    }
    expect(normalizeBranding({ layout: { showCourses: false } }).layout.showCourses).toBe(false);
  });

  // The KAN-43 guard: an ordinal means the backend lost its [JsonConverter]; it must read as default.
  test("ordinal layout values read as the default", () => {
    expect(normalizeBranding({ layout: { nav: 1, library: 2, hero: 1, density: 1 } }).layout).toEqual(
      DEFAULT_BRANDING.layout
    );
  });

  test("token overrides keep only canonical names with usable values", () => {
    expect(
      normalizeBranding({
        tokenOverrides: {
          "--c-gold": "#7c3aed",
          "--c-made-up": "#000000",
          "--mh-hover-t": "1s",
          "--c-text": "  ",
          "--c-info": 12,
          "--c-surface-0": "URL(https://attacker.example/x)",
        },
      }).tokenOverrides
    ).toEqual({ "--c-gold": "#7c3aed" });
  });

  test("blank strings read as absent", () => {
    const b = normalizeBranding({ siteName: "  ", logoUrl: "" });
    expect(b.siteName).toBeNull();
    expect(b.logoUrl).toBeNull();
  });
});
