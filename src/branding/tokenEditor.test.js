import { CANONICAL_TOKENS, isFontToken, THEME_PRESETS } from "./presets";
import {
  BRANDING_SAVE_ERRORS,
  CONTRAST_PAIRS,
  TOKEN_GROUPS,
  brandingSaveError,
  contrastWarnings,
  isDirty,
  isHexColor,
  toColorInputValue,
} from "./tokenEditor";

// KAN-141. The editor's groups are derived from the ONE canonical list; these pin that no token is
// lost or doubled, and that the helpers behave at their edges.
describe("token groups", () => {
  test("every canonical colour is in exactly one group, and no font token is", () => {
    const grouped = TOKEN_GROUPS.flatMap((g) => g.tokens);
    expect([...grouped].sort()).toEqual(CANONICAL_TOKENS.filter((n) => !isFontToken(n)).sort());
    expect(new Set(grouped).size).toBe(grouped.length);
  });

  test("the canonical list is the 23 names BrandingPolicy.CanonicalTokens enforces", () => {
    expect(CANONICAL_TOKENS).toHaveLength(23);
  });

  test("only Brand is in the simple view", () => {
    expect(TOKEN_GROUPS.filter((g) => g.simple).map((g) => g.id)).toEqual(["brand"]);
    expect(TOKEN_GROUPS.find((g) => g.id === "brand").tokens).toEqual(["--c-primary", "--c-gold", "--c-gold-hover"]);
  });

  test("contrast pairs name only canonical tokens", () => {
    for (const { fg, bg } of CONTRAST_PAIRS) {
      expect(CANONICAL_TOKENS).toContain(fg);
      expect(CANONICAL_TOKENS).toContain(bg);
    }
  });
});

describe("contrastWarnings", () => {
  test("the shipped presets keep text readable on every surface", () => {
    for (const preset of Object.values(THEME_PRESETS)) {
      const textOnSurface = contrastWarnings(preset).filter((w) => w.fg === "--c-text");
      expect(textOnSurface).toEqual([]);
    }
  });

  test("flags a pair below 4.5:1 with its ratio", () => {
    const tokens = { ...THEME_PRESETS.MyHub, "--c-on-gold": "#f5b60a" };
    const [w] = contrastWarnings(tokens).filter((x) => x.fg === "--c-on-gold");
    expect(w).toMatchObject({ fg: "--c-on-gold", bg: "--c-gold" });
    expect(w.ratio).toBeCloseTo(1, 5);
  });

  test("skips values it cannot parse rather than guessing", () => {
    const tokens = { ...THEME_PRESETS.MyHub, "--c-text": "oklch(0.7 0.1 200)" };
    expect(contrastWarnings(tokens).filter((w) => w.fg === "--c-text")).toEqual([]);
  });
});

describe("colour helpers", () => {
  test("isHexColor accepts the three hex lengths only", () => {
    for (const ok of ["#abc", "#AABBCC", "#aabbccdd", " #abc "]) expect(isHexColor(ok)).toBe(true);
    for (const bad of ["#12", "#abcd1", "abc", "rgb(1,2,3)", "", null, undefined]) expect(isHexColor(bad)).toBe(false);
  });

  test("toColorInputValue always yields #rrggbb", () => {
    expect(toColorInputValue("#AbC")).toBe("#aabbcc");
    expect(toColorInputValue("#11223344")).toBe("#112233");
    expect(toColorInputValue("oklch(0.7 0.1 200)")).toBe("#000000");
  });
});

describe("brandingSaveError", () => {
  test("maps both BrandingPolicy token codes", () => {
    expect(brandingSaveError({ code: "branding-token-invalid" })).toBe(BRANDING_SAVE_ERRORS["branding-token-invalid"]);
    expect(brandingSaveError({ code: "branding-unknown-token" })).toBe(BRANDING_SAVE_ERRORS["branding-unknown-token"]);
  });

  test("an unknown failure keeps the server message, on no field", () => {
    expect(brandingSaveError({ message: "boom" })).toEqual({ field: null, message: "boom" });
  });
});

// KAN-144: the Save button's only dirty check.
describe("isDirty", () => {
  const saved = { themePreset: "Editorial", tokenOverrides: { "--c-gold": "#7c3aed" } };

  test("identical palettes are clean", () => {
    expect(isDirty(saved, { themePreset: "Editorial", tokenOverrides: { "--c-gold": "#7c3aed" } })).toBe(false);
  });

  test("a preset change is dirty", () => {
    expect(isDirty(saved, { ...saved, themePreset: "MyHub" })).toBe(true);
  });

  test("a new override is dirty", () => {
    expect(isDirty(saved, { ...saved, tokenOverrides: { "--c-gold": "#7c3aed", "--c-primary": "#abcdef" } })).toBe(true);
  });

  test("a changed override is dirty", () => {
    expect(isDirty(saved, { ...saved, tokenOverrides: { "--c-gold": "#112233" } })).toBe(true);
  });

  test("a removed override is dirty", () => {
    expect(isDirty(saved, { ...saved, tokenOverrides: {} })).toBe(true);
  });

  test("hex case differences are equal", () => {
    expect(isDirty({ themePreset: "MyHub", tokenOverrides: { "--c-gold": "#ABCDEF" } },
      { themePreset: "MyHub", tokenOverrides: { "--c-gold": "#abcdef" } })).toBe(false);
  });

  test("#rgb equals its #rrggbb expansion; whitespace is ignored", () => {
    expect(isDirty({ themePreset: "MyHub", tokenOverrides: { "--c-gold": "#ABC" } },
      { themePreset: "MyHub", tokenOverrides: { "--c-gold": " #aabbcc " } })).toBe(false);
  });

  test("an absent key equals a blank one; key order is irrelevant", () => {
    expect(isDirty({ themePreset: "MyHub", tokenOverrides: { "--c-gold": "#111111", "--c-primary": "#222222" } },
      { themePreset: "MyHub", tokenOverrides: { "--c-primary": "#222222", "--c-gold": "#111111", "--c-text": "  " } }))
      .toBe(false);
    expect(isDirty({ themePreset: "MyHub" }, { themePreset: "MyHub", tokenOverrides: {} })).toBe(false);
  });

  test("an override equal to the preset value is still an override", () => {
    const value = THEME_PRESETS.Editorial["--c-primary"];
    expect(isDirty(saved, { ...saved, tokenOverrides: { ...saved.tokenOverrides, "--c-primary": value } })).toBe(true);
  });
});
