import { useMemo } from "react";
import { ThemeProvider } from "@mui/material/styles";
import { useBranding } from "./BrandingProvider";
import { THEME_PRESETS } from "./presets";
import { DEFAULT_MUI_THEME, createBrandTheme } from "./muiTheme";

/**
 * The MUI half of the per-instance theme (KAN-115). Mounted ONCE at app root, directly inside
 * BrandingProvider and OUTSIDE AuthProvider, so logged-out visitors get it too. It reads the same
 * resolved token object BrandingProvider applies to <body>, so the CSS variables and the MUI theme
 * cannot disagree.
 *
 * Memoised on that token object, which BrandingProvider itself keys on the slice's content: a
 * re-render or an unchanged public-config reload hands back the same theme instead of rebuilding it.
 *
 * DELIBERATELY NO CssBaseline. It would restyle <body> (background, colour, margins, font smoothing)
 * on every instance, on top of Bootstrap's reboot and myhub.css's body rules — a rendering change for
 * the default instance that this ticket must not make. Resets belong with the Bootstrap decision (B7).
 */
export const BrandThemeProvider = ({ children }) => {
  const { branding, tokens, isDefault } = useBranding();
  const preset = THEME_PRESETS[branding?.themePreset];
  const theme = useMemo(
    () => (isDefault ? DEFAULT_MUI_THEME : createBrandTheme(tokens, preset)),
    [isDefault, tokens, preset]
  );
  return <ThemeProvider theme={theme}>{children}</ThemeProvider>;
};

export default BrandThemeProvider;
