// ─────────────────────────────────────────────────────────────────────────────────────────────────
// THE THEME PRESET REGISTRY (KAN-117, T3 of the per-instance branding design — Layer 2).
//
// A preset is a COMPLETE token set: every canonical --c-* and --font-* token, as a plain object. An instance picks
// one by name (BrandingModel.ThemePreset, served on GET /Settings/public) and may layer TokenOverrides
// on top. Nothing here touches the DOM — BrandingProvider applies what resolveBrandingTokens returns.
//
// Three presets on purpose, two of them deliberately far from MyHub: a LIGHT editorial theme and a
// high-contrast dark one. If either renders badly, the token set is not yet sufficient — some rule is
// still reading a raw value instead of a token (B5 / B6 / B7 close those gaps).
// ─────────────────────────────────────────────────────────────────────────────────────────────────

/**
 * The canonical token set — exactly the --c-* and --font-* custom properties declared in ./myhub.css, and exactly
 * the whitelist BrandingPolicy.CanonicalTokens enforces server-side. Adding a token means adding it in
 * all three places, and to every preset below (presets.test.js fails otherwise).
 */
export const CANONICAL_TOKENS = Object.freeze([
  // semantic roles
  "--c-primary", "--c-gold", "--c-gold-hover", "--c-error", "--c-warning", "--c-success", "--c-info",
  // surfaces
  "--c-surface-0", "--c-surface-1", "--c-surface-2",
  // borders
  "--c-border", "--c-border-2",
  // text ramp
  "--c-text", "--c-text-1", "--c-text-2", "--c-text-3",
  // text on coloured fills
  "--c-on-gold", "--c-on-gold-label", "--c-on-error", "--c-on-success", "--c-on-primary",
  // font stacks: short display headings, and everything else
  "--font-display", "--font-body",
]);

/** The --font-* tokens take a font stack; every other token is a colour. */
export const isFontToken = (name) => name.startsWith("--font-");

/** The stack the app has always rendered in (index.css). Every preset keeps it. */
export const SYSTEM_FONT_STACK =
  "-apple-system, BlinkMacSystemFont, 'Segoe UI', 'Roboto', 'Oxygen', 'Ubuntu', 'Cantarell', 'Fira Sans', 'Droid Sans', 'Helvetica Neue', sans-serif";

/** The preset every instance ran before branding existed (BrandingModel.DefaultThemePreset). */
export const DEFAULT_THEME_PRESET = "MyHub";

export const THEME_PRESETS = Object.freeze({
  /** Today's navy + gold. A verbatim copy of the body.brand-myhub block in ./myhub.css. */
  MyHub: Object.freeze({
    "--c-primary": "#0d1b2a",
    "--c-gold": "#f5b60a",
    "--c-gold-hover": "#ffc21f",
    "--c-error": "#a82834",
    "--c-warning": "#cf5a0c",
    "--c-success": "#2c8c3c",
    "--c-info": "#8fbaee",
    "--c-surface-0": "#0a1622",
    "--c-surface-1": "#0d1b2a",
    "--c-surface-2": "#14263a",
    "--c-border": "#1c3049",
    "--c-border-2": "#2d4562",
    "--c-text": "#ffffff",
    "--c-text-1": "#c5d4e3",
    "--c-text-2": "#8ba0b8",
    "--c-text-3": "#5f7690",
    "--c-on-gold": "#0a1622",
    "--c-on-gold-label": "#1a1a1a",
    "--c-on-error": "#f2c9ce",
    "--c-on-success": "#cdeccd",
    "--c-on-primary": "#c5d4e3",
    "--font-display": SYSTEM_FONT_STACK,
    "--font-body": SYSTEM_FONT_STACK,
  }),

  /** Light, paper-and-ink. The opposite of MyHub on every axis: light surfaces, dark text, warm accent. */
  Editorial: Object.freeze({
    "--c-primary": "#1f2933",
    "--c-gold": "#b4452f",
    "--c-gold-hover": "#9c3a27",
    "--c-error": "#b3261e",
    "--c-warning": "#9a5200",
    "--c-success": "#2e7d32",
    "--c-info": "#1d5fa8",
    "--c-surface-0": "#faf7f2",
    "--c-surface-1": "#ffffff",
    "--c-surface-2": "#f1ece4",
    "--c-border": "#e4ddd2",
    "--c-border-2": "#cfc6b8",
    "--c-text": "#1a1a1a",
    "--c-text-1": "#333a42",
    "--c-text-2": "#5b6470",
    "--c-text-3": "#8a929c",
    "--c-on-gold": "#fffaf3",
    "--c-on-gold-label": "#fffaf3",
    "--c-on-error": "#ffffff",
    "--c-on-success": "#ffffff",
    "--c-on-primary": "#f4f1ec",
    "--font-display": SYSTEM_FONT_STACK,
    "--font-body": SYSTEM_FONT_STACK,
  }),

  /** Pure black surfaces, white hairlines, saturated roles: every foreground/background pair at max contrast. */
  HighContrast: Object.freeze({
    "--c-primary": "#000000",
    "--c-gold": "#ffd600",
    "--c-gold-hover": "#ffe14d",
    "--c-error": "#ff5c5c",
    "--c-warning": "#ff9f1a",
    "--c-success": "#3ddc84",
    "--c-info": "#6cb8ff",
    "--c-surface-0": "#000000",
    "--c-surface-1": "#0a0a0a",
    "--c-surface-2": "#1a1a1a",
    "--c-border": "#ffffff",
    "--c-border-2": "#ffffff",
    "--c-text": "#ffffff",
    "--c-text-1": "#ffffff",
    "--c-text-2": "#e0e0e0",
    "--c-text-3": "#bdbdbd",
    "--c-on-gold": "#000000",
    "--c-on-gold-label": "#000000",
    "--c-on-error": "#000000",
    "--c-on-success": "#000000",
    "--c-on-primary": "#ffffff",
    "--font-display": SYSTEM_FONT_STACK,
    "--font-body": SYSTEM_FONT_STACK,
  }),
});

export const THEME_PRESET_NAMES = Object.freeze(Object.keys(THEME_PRESETS));

/**
 * THE resolved token object: the chosen preset, with the instance's overrides on top. Always complete —
 * every canonical token has a value — so a consumer (the MUI theme bridge, B6) never needs its own
 * fallback. Expects a NORMALISED branding slice (normalizeBranding); an unknown preset still resolves
 * to MyHub rather than to nothing.
 */
export function resolveBrandingTokens(branding) {
  const preset = THEME_PRESETS[branding?.themePreset] || THEME_PRESETS[DEFAULT_THEME_PRESET];
  return Object.freeze({ ...preset, ...(branding?.tokenOverrides || {}) });
}

/**
 * TRUE when the slice renders exactly as myhub.css already does — MyHub, no overrides — so there is
 * nothing to write into the DOM. Keeps the default instance byte-identical to before branding existed.
 */
export function isDefaultBranding(branding) {
  const preset = THEME_PRESETS[branding?.themePreset] ? branding.themePreset : DEFAULT_THEME_PRESET;
  return preset === DEFAULT_THEME_PRESET && Object.keys(branding?.tokenOverrides || {}).length === 0;
}
