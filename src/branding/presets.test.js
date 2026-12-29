import fs from "fs";
import path from "path";
import {
  CANONICAL_TOKENS,
  DEFAULT_THEME_PRESET,
  isDefaultBranding,
  isFontToken,
  resolveBrandingTokens,
  SYSTEM_FONT_STACK,
  THEME_PRESETS,
} from "./presets";
import { DEFAULT_BRANDING, normalizeBranding } from "../components/Config/branding";

// KAN-117. A preset is only useful if it is COMPLETE — a missing token silently inherits MyHub's value
// and the theme renders half-navy.

describe("preset registry", () => {
  test("ships MyHub plus at least two other presets", () => {
    expect(Object.keys(THEME_PRESETS)).toContain(DEFAULT_THEME_PRESET);
    expect(Object.keys(THEME_PRESETS).length).toBeGreaterThanOrEqual(3);
  });

  test.each(Object.keys(THEME_PRESETS))("%s supplies every canonical token and nothing else", (name) => {
    expect(Object.keys(THEME_PRESETS[name]).sort()).toEqual([...CANONICAL_TOKENS].sort());
    for (const [token, value] of Object.entries(THEME_PRESETS[name])) {
      if (isFontToken(token)) expect(value).toBe(SYSTEM_FONT_STACK);
      else expect(value).toMatch(/^#[0-9a-f]{6}$/);
    }
  });

  // myhub.css is the source of truth for today's look; the preset must be a verbatim copy of it.
  test("the MyHub preset matches the declarations in myhub.css", () => {
    const css = fs.readFileSync(path.join(__dirname, "myhub.css"), "utf8");
    const declared = {};
    for (const [, name, value] of css.matchAll(/^\s*(--(?:c|font)-[a-z0-9-]+)\s*:\s*([^;]+);/gm)) {
      declared[name] = value.trim();
    }
    expect(declared).toEqual(THEME_PRESETS.MyHub);
  });
});

describe("resolveBrandingTokens", () => {
  test("the default slice resolves to the full MyHub set", () => {
    expect(resolveBrandingTokens(DEFAULT_BRANDING)).toEqual(THEME_PRESETS.MyHub);
  });

  test("a preset with no overrides resolves to exactly that preset", () => {
    expect(resolveBrandingTokens(normalizeBranding({ themePreset: "HighContrast" }))).toEqual(
      THEME_PRESETS.HighContrast
    );
  });

  test("overrides win over the preset", () => {
    const tokens = resolveBrandingTokens(
      normalizeBranding({ themePreset: "Editorial", tokenOverrides: { "--c-gold": "#7c3aed" } })
    );
    expect(tokens["--c-gold"]).toBe("#7c3aed");
    expect(tokens["--c-surface-0"]).toBe(THEME_PRESETS.Editorial["--c-surface-0"]);
  });
});

describe("isDefaultBranding", () => {
  test("MyHub with no overrides is default; anything else is not", () => {
    expect(isDefaultBranding(DEFAULT_BRANDING)).toBe(true);
    expect(isDefaultBranding(undefined)).toBe(true);
    expect(isDefaultBranding(normalizeBranding({ themePreset: "Editorial" }))).toBe(false);
    expect(isDefaultBranding(normalizeBranding({ tokenOverrides: { "--c-gold": "#000000" } }))).toBe(false);
  });
});
