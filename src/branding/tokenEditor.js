import { getContrastRatio } from "@mui/material/styles";
import { CANONICAL_TOKENS, DEFAULT_THEME_PRESET, isFontToken, THEME_PRESETS } from "./presets";
import { MIN_TEXT_CONTRAST, toMuiColor } from "./muiTheme";

// ─────────────────────────────────────────────────────────────────────────────────────────────────
// THE PURE HALF OF THE ADMIN PALETTE EDITOR (KAN-141, D1-colours). Grouping, validation, contrast and
// save-error mapping — no React, no DOM — so BrandingColoursSection stays a thin view over these.
//
// NO TOKEN LIST LIVES HERE. Groups are PATTERNS over CANONICAL_TOKENS (presets.js, kept identical to
// BrandingPolicy.CanonicalTokens server-side), so a token added there lands in a group without a second
// edit — and tokenEditor.test.js fails if one matches no group, or two.
// ─────────────────────────────────────────────────────────────────────────────────────────────────

const GROUP_PATTERNS = [
  // `simple` groups are the only ones shown until the admin opts into "Advanced": the rest are the ones
  // a non-designer most easily turns into an unreadable combination.
  { id: "brand", label: "Brand", match: /^--c-(primary|gold|gold-hover)$/, simple: true },
  { id: "status", label: "Status", match: /^--c-(error|warning|success|info)$/ },
  { id: "surfaces", label: "Surfaces", match: /^--c-surface-/ },
  { id: "borders", label: "Borders", match: /^--c-border/ },
  { id: "text", label: "Text", match: /^--c-text/ },
  { id: "on-colour", label: "Text on colour", match: /^--c-on-/ },
];

/** [{ id, label, simple, tokens }] — every canonical COLOUR in exactly one group, in canonical order. The
 * --font-* tokens are not colours: this editor does not show them, and saving carries them through. */
export const TOKEN_GROUPS = Object.freeze(
  GROUP_PATTERNS.map(({ id, label, match, simple = false }) =>
    Object.freeze({ id, label, simple, tokens: Object.freeze(CANONICAL_TOKENS.filter((n) => !isFontToken(n) && match.test(n))) })
  )
);

/**
 * The foreground/background pairs checked against WCAG AA (4.5:1). Warn, don't block: a brand may
 * knowingly accept a weaker pair, and the MUI bridge already swaps in a readable contrastText for its
 * own components (readableOn) — but myhub.css paints these pairs as-is.
 */
export const CONTRAST_PAIRS = Object.freeze([
  { fg: "--c-text", bg: "--c-surface-0" },
  { fg: "--c-text", bg: "--c-surface-1" },
  { fg: "--c-text", bg: "--c-surface-2" },
  { fg: "--c-on-gold", bg: "--c-gold" },
  { fg: "--c-on-primary", bg: "--c-primary" },
  { fg: "--c-on-error", bg: "--c-error" },
]);

/** The pairs in `tokens` (a complete resolved token object) below 4.5:1, as [{ fg, bg, ratio }]. A
 * value MUI cannot parse (oklch(), a font stack) is skipped rather than guessed at. */
export function contrastWarnings(tokens) {
  const out = [];
  for (const { fg, bg } of CONTRAST_PAIRS) {
    const f = toMuiColor(tokens?.[fg]);
    const b = toMuiColor(tokens?.[bg]);
    if (!f || !b) continue;
    const ratio = getContrastRatio(f, b);
    if (ratio < MIN_TEXT_CONTRAST) out.push({ fg, bg, ratio });
  }
  return out;
}

const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i;

/** TRUE for #rgb, #rrggbb and #rrggbbaa — the hex subset of BrandingPolicy's value whitelist, which is
 * all this editor writes. */
export const isHexColor = (value) => typeof value === "string" && HEX.test(value.trim());

/**
 * The value a native <input type="color"> can show: it accepts ONLY #rrggbb, so #rgb is expanded, an
 * alpha byte is dropped, and anything else (rgb(), oklch(), a half-typed hex) shows black while the text
 * field keeps the real value.
 */
export function toColorInputValue(value) {
  if (!isHexColor(value)) return "#000000";
  const hex = value.trim().toLowerCase();
  if (hex.length === 4) return `#${hex[1]}${hex[1]}${hex[2]}${hex[2]}${hex[3]}${hex[3]}`;
  return hex.slice(0, 7);
}

/**
 * The comparable form of one override value: trimmed, a hex lowercased with #rgb expanded to #rrggbb (so
 * "#ABC", "#abc" and "#aabbcc" are the same colour); anything else (rgb(), oklch()) trimmed as-is. A
 * blank value is no override at all — null.
 */
function comparableValue(value) {
  if (typeof value !== "string" || !value.trim()) return null;
  if (!isHexColor(value)) return value.trim();
  const hex = value.trim().toLowerCase();
  return hex.length === 4 ? `#${hex[1]}${hex[1]}${hex[2]}${hex[2]}${hex[3]}${hex[3]}` : hex;
}

function comparableOverrides(overrides) {
  const result = {};
  for (const [name, value] of Object.entries(overrides || {})) {
    const comparable = comparableValue(value);
    if (comparable !== null) result[name] = comparable;
  }
  return result;
}

/**
 * KAN-144: THE one answer to "does the pending palette differ from the saved one?" — the Save button
 * reads only this. Both arguments are { themePreset, tokenOverrides }. Overrides compare as normalised
 * maps: key order is irrelevant, hex case and #rgb/#rrggbb are irrelevant, and an absent key equals a
 * blank one (both mean "use the preset"). An override equal to the preset's own value is still an
 * override — saving it changes what is stored — so it counts.
 */
export function isDirty(saved, pending) {
  if ((saved?.themePreset ?? null) !== (pending?.themePreset ?? null)) return true;
  const a = comparableOverrides(saved?.tokenOverrides);
  const b = comparableOverrides(pending?.tokenOverrides);
  const names = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const name of names) {
    if (a[name] !== b[name]) return true;
  }
  return false;
}

/** The preset's own token object; an unknown name resolves to the default preset, like everywhere else. */
export const presetTokens = (name) => THEME_PRESETS[name] || THEME_PRESETS[DEFAULT_THEME_PRESET];

/**
 * Field copy for the 400 codes PUT /Settings answers a branding refusal with (BrandingPolicy — the code
 * strings are a contract). The server does not say WHICH token failed, so the copy lands on the token
 * editor as a whole rather than on one row.
 */
export const BRANDING_SAVE_ERRORS = Object.freeze({
  "branding-token-invalid": {
    field: "tokens",
    message: "One of the colours is not a value the server accepts. Use a hex colour such as #f5b60a.",
  },
  "branding-unknown-token": {
    field: "tokens",
    message: "One of the overrides names a colour token this server does not know. Reset it and try again.",
  },
});

export function brandingSaveError(err) {
  return (
    BRANDING_SAVE_ERRORS[err?.code] || {
      field: null,
      message: err?.message || "Could not save the colours.",
    }
  );
}
