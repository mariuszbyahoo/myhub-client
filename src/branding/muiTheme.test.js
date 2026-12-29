import { getContrastRatio } from "@mui/material/styles";
import { THEME_PRESETS } from "./presets";
import { DEFAULT_MUI_THEME, MIN_TEXT_CONTRAST, createBrandTheme, readableOn, toMuiColor } from "./muiTheme";

// KAN-115. The bridge must hand MUI resolved colours only — never a var(...) reference — and every
// contrastText it produces must be readable, whatever accent an admin picks.

const PALETTE_ROLES = ["primary", "secondary", "error", "warning", "success", "info"];

/** Every colour string in the palette slots the bridge sets. */
const paletteColors = (theme) => {
  const p = theme.palette;
  return [
    ...PALETTE_ROLES.flatMap((role) => [p[role].main, p[role].light, p[role].dark, p[role].contrastText]),
    p.background.default, p.background.paper,
    p.text.primary, p.text.secondary, p.text.disabled,
    p.divider,
  ];
};

describe("createBrandTheme", () => {
  test.each(Object.keys(THEME_PRESETS))("palette values are resolved colours, not var() references (%s)", (name) => {
    const colors = paletteColors(createBrandTheme(THEME_PRESETS[name]));
    for (const color of colors) {
      expect(color).not.toMatch(/var\(/i);
      expect(toMuiColor(color)).toBe(color);
    }
  });

  test("maps the resolved tokens onto the palette", () => {
    const tokens = { ...THEME_PRESETS.Editorial, "--c-gold": "#ff00ff" };
    const { palette } = createBrandTheme(tokens, THEME_PRESETS.Editorial);
    expect(palette.primary.main).toBe("#ff00ff");
    expect(palette.secondary.main).toBe(tokens["--c-primary"]);
    expect(palette.error.main).toBe(tokens["--c-error"]);
    expect(palette.warning.main).toBe(tokens["--c-warning"]);
    expect(palette.success.main).toBe(tokens["--c-success"]);
    expect(palette.info.main).toBe(tokens["--c-info"]);
    expect(palette.background).toEqual({ default: tokens["--c-surface-0"], paper: tokens["--c-surface-1"] });
    expect(palette.text.primary).toBe(tokens["--c-text-1"]);
    expect(palette.text.secondary).toBe(tokens["--c-text-2"]);
    expect(palette.text.disabled).toBe(tokens["--c-text-3"]);
    expect(palette.divider).toBe(tokens["--c-border"]);
  });

  test("picks the palette mode from the page surface", () => {
    expect(createBrandTheme(THEME_PRESETS.MyHub).palette.mode).toBe("dark");
    expect(createBrandTheme(THEME_PRESETS.HighContrast).palette.mode).toBe("dark");
    expect(createBrandTheme(THEME_PRESETS.Editorial).palette.mode).toBe("light");
  });

  test("keeps the brand's own on-* label when it is readable", () => {
    const { palette } = createBrandTheme(THEME_PRESETS.MyHub);
    expect(palette.primary.contrastText).toBe(THEME_PRESETS.MyHub["--c-on-gold-label"]);
  });

  test.each([
    ["very light", "#fffde7"],
    ["very dark", "#0b0014"],
  ])("contrastText stays readable on a %s accent", (_, accent) => {
    for (const preset of Object.values(THEME_PRESETS)) {
      const tokens = { ...preset, "--c-gold": accent, "--c-primary": accent };
      const { palette } = createBrandTheme(tokens, preset);
      for (const role of ["primary", "secondary"]) {
        expect(palette[role].main).toBe(accent);
        expect(getContrastRatio(palette[role].contrastText, accent)).toBeGreaterThanOrEqual(MIN_TEXT_CONTRAST);
      }
    }
  });

  test("an override MUI cannot parse falls back to the preset instead of breaking the theme", () => {
    const tokens = {
      ...THEME_PRESETS.Editorial,
      "--c-gold": "oklch(70% 0.1 200)",
      "--c-surface-0": "red",
      "--c-text-1": "12px",
      "--c-border": "var(--c-gold)",
    };
    const { palette } = createBrandTheme(tokens, THEME_PRESETS.Editorial);
    expect(palette.primary.main).toBe(THEME_PRESETS.Editorial["--c-gold"]);
    expect(palette.background.default).toBe(THEME_PRESETS.Editorial["--c-surface-0"]);
    expect(palette.text.primary).toBe(THEME_PRESETS.Editorial["--c-text-1"]);
    expect(palette.divider).toBe(THEME_PRESETS.Editorial["--c-border"]);
  });

  test("the default theme is MUI's stock theme", () => {
    expect(DEFAULT_MUI_THEME.palette.primary.main).toBe("#1976d2");
    expect(DEFAULT_MUI_THEME.palette.mode).toBe("light");
  });
});

describe("toMuiColor", () => {
  test.each(["#abc", "#aabbcc", "#aabbcc80", "rgb(1, 2, 3)", "rgba(1,2,3,0.5)", "hsl(200, 50%, 40%)"])(
    "accepts %s",
    (value) => expect(toMuiColor(value)).toBe(value)
  );

  test.each(["var(--c-gold)", "oklch(70% 0.1 200)", "red", "12px", "", null, undefined])(
    "refuses %s",
    (value) => expect(toMuiColor(value)).toBeNull()
  );
});

describe("readableOn", () => {
  test("falls back to white or black when no candidate is readable", () => {
    expect(readableOn("#000000", ["#111111"])).toBe("#ffffff");
    expect(readableOn("#ffffff", ["#eeeeee"])).toBe("#000000");
  });
});
