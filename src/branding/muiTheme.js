import { createTheme, decomposeColor, getContrastRatio, getLuminance } from "@mui/material/styles";
import { DEFAULT_THEME_PRESET, SYSTEM_FONT_STACK, THEME_PRESETS } from "./presets";

// ─────────────────────────────────────────────────────────────────────────────────────────────────
// THE MUI THEME BRIDGE (KAN-115, B6 of the per-instance branding work).
//
// MUI does not read the --c-* custom properties: its components get their colours from the JS theme,
// as emotion classes. Without a theme built from the SAME resolved token object BrandingProvider
// applies to <body>, a branded instance would recolour everything except MUI's own defaults — the
// focus rings, spinners, chips and colour="…" buttons myhub.css never overrides.
//
// RESOLVED VALUES ONLY, NEVER "var(--c-…)". MUI runs alpha()/darken()/lighten() and contrast maths on
// every palette colour, and a CSS variable reference is not a colour it can parse — it throws, or
// worse, quietly produces unreadable text and invisible focus rings. Every value handed to createTheme
// goes through toMuiColor first.
// ─────────────────────────────────────────────────────────────────────────────────────────────────

/** WCAG AA for normal text. The bar every contrastText in the branded theme has to clear. */
export const MIN_TEXT_CONTRAST = 4.5;

/**
 * The theme for the default slice: MUI's stock theme, exactly what rendered before this bridge
 * existed. The default instance's MUI styling stays byte-identical, and so does its rendering — the
 * same rule BrandingProvider follows by writing nothing to <body> for the default slice.
 */
export const DEFAULT_MUI_THEME = createTheme();

/**
 * `value` if MUI's colour maths can parse it, otherwise null. BrandingPolicy accepts values MUI 5
 * cannot (oklch(), a bare identifier such as `red`, a length), and one of those in a palette slot
 * would throw inside createTheme or inside a component at render time.
 */
export function toMuiColor(value) {
  if (typeof value !== "string" || value.length === 0) return null;
  try {
    const { values } = decomposeColor(value);
    return values.every((n) => Number.isFinite(n)) ? value : null;
  } catch {
    return null;
  }
}

/**
 * The first candidate that is readable on `background`, falling back to whichever of pure white and
 * pure black reads better — one of the two always clears 4.5:1. The brand's own on-* tokens are
 * preferred so the default look is kept, but only when they still work: an admin who overrides the
 * accent to a very light or very dark colour must not get a label that disappears into it.
 */
export function readableOn(background, candidates = []) {
  for (const candidate of candidates) {
    const color = toMuiColor(candidate);
    if (color && getContrastRatio(color, background) >= MIN_TEXT_CONTRAST) return color;
  }
  return getContrastRatio("#ffffff", background) >= getContrastRatio("#000000", background)
    ? "#ffffff"
    : "#000000";
}

function typographyFrom(tokens) {
  const custom = (name) => (tokens?.[name] && tokens[name] !== SYSTEM_FONT_STACK ? tokens[name] : null);
  const body = custom("--font-body");
  const display = custom("--font-display");
  return {
    ...(body ? { fontFamily: body } : {}),
    ...(display ? Object.fromEntries(["h1", "h2", "h3", "h4", "h5"].map((v) => [v, { fontFamily: display }])) : {}),
  };
}

/**
 * Build the MUI theme from a RESOLVED token object (resolveBrandingTokens — preset + overrides,
 * always complete). A token MUI cannot parse falls back to the same token in `fallbackTokens` (the
 * instance's preset, whose values are all hex), so one exotic override degrades one colour rather
 * than the whole theme. Pure; createTheme is not cheap, so callers memoise (BrandThemeProvider).
 *
 * Mapping, following the roles myhub.css already gives each token:
 *   primary   <- --c-gold     the primary action / accent (MUI contained buttons are gold today)
 *   secondary <- --c-primary  the brand base colour
 *   error / warning / success / info <- the matching semantic roles
 *   background.default / paper <- --c-surface-0 / --c-surface-1
 *   text.primary / secondary / disabled <- --c-text-1 / --c-text-2 / --c-text-3 (body copy ramp)
 *   divider   <- --c-border
 *   mode      <- dark when the page surface is dark, so MUI's own action/hover tints match it.
 *
 *   typography <- --font-body, and --font-display for h1-h5, ONLY when the instance overrides them: an
 *                 instance on the system stack keeps MUI's own typography, as before these tokens existed.
 *
 * Shape stays MUI's default: there is no radius token.
 */
export function createBrandTheme(tokens, fallbackTokens = THEME_PRESETS[DEFAULT_THEME_PRESET]) {
  const color = (name) =>
    toMuiColor(tokens?.[name]) ?? toMuiColor(fallbackTokens?.[name]) ?? THEME_PRESETS[DEFAULT_THEME_PRESET][name];

  const role = (name, onCandidates = []) => {
    const main = color(name);
    return { main, contrastText: readableOn(main, onCandidates.map((n) => tokens?.[n] ?? fallbackTokens?.[n])) };
  };

  const surface = color("--c-surface-0");

  return createTheme({
    palette: {
      mode: getLuminance(surface) < 0.5 ? "dark" : "light",
      primary: role("--c-gold", ["--c-on-gold-label", "--c-on-gold"]),
      secondary: role("--c-primary", ["--c-on-primary"]),
      error: role("--c-error", ["--c-on-error"]),
      warning: role("--c-warning"),
      success: role("--c-success", ["--c-on-success"]),
      info: role("--c-info"),
      background: { default: surface, paper: color("--c-surface-1") },
      text: {
        primary: color("--c-text-1"),
        secondary: color("--c-text-2"),
        disabled: color("--c-text-3"),
      },
      divider: color("--c-border"),
    },
    typography: typographyFrom(tokens),
  });
}
