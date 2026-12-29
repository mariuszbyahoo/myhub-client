import { StrictMode } from "react";
import { render } from "@testing-library/react";
import BrandingProvider, { applyBrandingTokens, useBranding } from "./BrandingProvider";
import { CANONICAL_TOKENS, THEME_PRESETS } from "./presets";
import { PublicConfigProvider } from "../components/Config/PublicConfigContext";

// KAN-117. Rendered under a real PublicConfigProvider through its `value` escape hatch, so the
// normalisation and the application run together exactly as in production, with no fetch.

/** The canonical tokens currently set inline on <body>, as a plain object. */
const appliedTokens = () => {
  const result = {};
  for (const name of CANONICAL_TOKENS) {
    const value = document.body.style.getPropertyValue(name);
    if (value) result[name] = value;
  }
  return result;
};

const tree = (branding, strict = false) => {
  const inner = (
    <PublicConfigProvider value={{ coolingOffMode: "None", branding }}>
      <BrandingProvider />
    </PublicConfigProvider>
  );
  return strict ? <StrictMode>{inner}</StrictMode> : inner;
};

afterEach(() => {
  document.body.removeAttribute("style");
  jest.restoreAllMocks();
});

describe("BrandingProvider", () => {
  test("applies exactly the preset tokens when no overrides are present", () => {
    render(tree({ themePreset: "Editorial" }));
    expect(appliedTokens()).toEqual(THEME_PRESETS.Editorial);
  });

  test("overrides win over the preset", () => {
    render(tree({ themePreset: "HighContrast", tokenOverrides: { "--c-gold": "#7c3aed" } }));
    expect(appliedTokens()).toEqual({ ...THEME_PRESETS.HighContrast, "--c-gold": "#7c3aed" });
  });

  test("applies no tokens for a default or absent slice", () => {
    render(tree({ themePreset: "MyHub", tokenOverrides: {} }));
    expect(appliedTokens()).toEqual({});
    render(tree(undefined));
    expect(appliedTokens()).toEqual({});
  });

  test("does not re-apply on re-render or StrictMode double-mount", () => {
    const setProperty = jest.spyOn(CSSStyleDeclaration.prototype, "setProperty");
    const { rerender } = render(tree({ themePreset: "Editorial" }, true));
    rerender(tree({ themePreset: "Editorial" }, true));
    expect(setProperty).toHaveBeenCalledTimes(CANONICAL_TOKENS.length);
    expect(appliedTokens()).toEqual(THEME_PRESETS.Editorial);
  });

  test("switching back to the default clears every applied token", () => {
    const { rerender } = render(tree({ themePreset: "Editorial" }));
    rerender(tree(undefined));
    expect(appliedTokens()).toEqual({});
  });

  test("never touches non-canonical inline properties", () => {
    document.body.style.setProperty("--mh-hover-t", "1s");
    render(tree({ themePreset: "Editorial" }));
    expect(document.body.style.getPropertyValue("--mh-hover-t")).toBe("1s");
  });

  test("useBranding exposes the same resolved token object that was applied", () => {
    let seen;
    const Probe = () => {
      seen = useBranding();
      return null;
    };
    render(
      <PublicConfigProvider value={{ branding: { themePreset: "Editorial", tokenOverrides: { "--c-gold": "#123456" } } }}>
        <BrandingProvider>
          <Probe />
        </BrandingProvider>
      </PublicConfigProvider>
    );
    expect(seen.tokens).toEqual(appliedTokens());
    expect(seen.isDefault).toBe(false);
  });
});

describe("applyBrandingTokens", () => {
  test("a second identical call makes no writes", () => {
    const style = document.createElement("div").style;
    expect(applyBrandingTokens(style, THEME_PRESETS.HighContrast)).toBe(CANONICAL_TOKENS.length);
    expect(applyBrandingTokens(style, THEME_PRESETS.HighContrast)).toBe(0);
  });
});
