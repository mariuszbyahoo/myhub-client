import { render, screen } from "@testing-library/react";
import { Button, CircularProgress } from "@mui/material";
import { useTheme } from "@mui/material/styles";
import BrandingProvider from "./BrandingProvider";
import BrandThemeProvider from "./BrandThemeProvider";
import { DEFAULT_MUI_THEME } from "./muiTheme";
import { PublicConfigProvider } from "../components/Config/PublicConfigContext";

// KAN-115. Rendered under the real PublicConfigProvider + BrandingProvider, as in App.js. MUI's
// ThemeProvider hands useTheme() a wrapped copy of the theme, so "is it the stock theme" is compared by
// content, while "was it rebuilt" is compared by identity across renders.

let seen = [];
const Probe = () => {
  seen.push(useTheme());
  return null;
};

const tree = (branding, children = <Probe />) => (
  <PublicConfigProvider value={{ coolingOffMode: "None", branding }}>
    <BrandingProvider>
      <BrandThemeProvider>{children}</BrandThemeProvider>
    </BrandingProvider>
  </PublicConfigProvider>
);

beforeEach(() => {
  seen = [];
});

afterEach(() => {
  document.body.removeAttribute("style");
});

describe("BrandThemeProvider", () => {
  test("with no branding slice, MUI keeps its stock theme", () => {
    render(tree(undefined));
    expect(JSON.stringify(seen.at(-1))).toBe(JSON.stringify(DEFAULT_MUI_THEME));
  });

  test("the default MyHub slice also keeps the stock theme", () => {
    render(tree({ themePreset: "MyHub", tokenOverrides: {} }));
    expect(JSON.stringify(seen.at(-1))).toBe(JSON.stringify(DEFAULT_MUI_THEME));
  });

  test("a branded slice builds the theme from the resolved tokens", () => {
    render(tree({ themePreset: "Editorial", tokenOverrides: { "--c-gold": "#ff00ff" } }));
    expect(seen.at(-1).palette.primary.main).toBe("#ff00ff");
    expect(seen.at(-1).palette.mode).toBe("light");
  });

  test("re-rendering with an unchanged branding object does not rebuild the theme", () => {
    const branding = { themePreset: "HighContrast", tokenOverrides: { "--c-gold": "#00ff00" } };
    const { rerender } = render(tree(branding));
    // A fresh but equal object, as an unchanged public-config reload produces.
    rerender(tree({ ...branding, tokenOverrides: { ...branding.tokenOverrides } }));
    expect(seen.length).toBeGreaterThan(1);
    expect(new Set(seen).size).toBe(1);
  });

  test("a changed branding slice re-derives the theme", () => {
    const { rerender } = render(tree({ themePreset: "Editorial" }));
    const first = seen.at(-1);
    rerender(tree({ themePreset: "Editorial", tokenOverrides: { "--c-gold": "#123456" } }));
    expect(seen.at(-1)).not.toBe(first);
    expect(seen.at(-1).palette.primary.main).toBe("#123456");
  });

  test("MUI components pick the brand colour up", () => {
    render(
      tree(
        { themePreset: "Editorial", tokenOverrides: { "--c-gold": "#ff00ff" } },
        <>
          <Button variant="contained">Go</Button>
          <CircularProgress />
        </>
      )
    );
    expect(getComputedStyle(screen.getByRole("button")).backgroundColor).toBe("rgb(255, 0, 255)");
    expect(getComputedStyle(screen.getByRole("progressbar")).color).toBe("rgb(255, 0, 255)");
  });
});
