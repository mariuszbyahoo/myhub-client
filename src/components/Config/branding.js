import {
  CANONICAL_TOKENS,
  DEFAULT_THEME_PRESET,
  THEME_PRESET_NAMES,
} from "../../branding/presets";
import { externalHref } from "../../externalHref";

// ─────────────────────────────────────────────────────────────────────────────────────────────────
// THE CLIENT-SIDE MIRROR OF THE BRANDING SLICE (backend contract: PublicConfigModel.Branding ->
// BrandingModel, added by KAN-113 / B4). It rides in the same anonymous GET /Settings/public body as
// the cooling-off and web-analytics slices and is normalised by the same function, with the same rule:
// an unknown value is coerced to its default rather than trusted.
//
// The default in every field is today's appearance — preset MyHub, no overrides, Sidebar / Grid / Full
// / Comfortable — so an older backend that sends no branding at all, or a garbled body, renders the
// site exactly as it looked before branding existed.
// ─────────────────────────────────────────────────────────────────────────────────────────────────

/**
 * The layout variants, as NAMES. Every layout enum carries a type-level JsonStringEnumConverter
 * server-side, so these travel as strings — an ordinal here would be the KAN-43 bug, and matches
 * nothing, so it falls back to the default. The first entry of each list is the default.
 */
export const LAYOUT_VARIANTS = Object.freeze({
  nav: Object.freeze(["Sidebar", "Topbar"]),
  library: Object.freeze(["Grid", "List", "Masonry"]),
  hero: Object.freeze(["Full", "Compact", "None"]),
  density: Object.freeze(["Comfortable", "Compact"]),
});

export const DEFAULT_LAYOUT = Object.freeze({
  nav: LAYOUT_VARIANTS.nav[0],
  library: LAYOUT_VARIANTS.library[0],
  hero: LAYOUT_VARIANTS.hero[0],
  density: LAYOUT_VARIANTS.density[0],
  showCourses: true,
});

export const DEFAULT_BRANDING = Object.freeze({
  siteName: null,
  logoUrl: null,
  faviconUrl: null,
  appleTouchIconUrl: null,
  ogImageUrl: null,
  heroImageUrl: null,
  heroImageMobileUrl: null,
  defaultLanguage: null,
  themePreset: DEFAULT_THEME_PRESET,
  tokenOverrides: Object.freeze({}),
  layout: DEFAULT_LAYOUT,
  footer: null,
  stringOverrides: null,
});

const trimmedOrNull = (value) => {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
};

const isPlainObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);

const oneOf = (allowed, value) => (allowed.includes(value) ? value : allowed[0]);

/**
 * One layout axis ("nav" | "library" | "hero" | "density") coerced to a known variant: an unknown value
 * — a typo, an ordinal, or a variant a newer backend knows and this build does not — renders as the
 * axis default instead of throwing. For components that take a variant as a PROP (the tile's density),
 * where the value has not necessarily been through normalizeBranding.
 */
export function layoutVariant(axis, value) {
  return oneOf(LAYOUT_VARIANTS[axis], value);
}

/**
 * Only canonical token names with a non-blank string value survive. The server already drops anything
 * that fails BrandingPolicy (ForPublic), and that is the security boundary — this is the cheap second
 * layer, so a hand-edited or older body can never make the provider write an arbitrary property.
 * `url(` is refused here too: it is the one value shape the CSSOM would accept that the policy exists
 * to keep out.
 */
export function normalizeTokenOverrides(raw) {
  if (!isPlainObject(raw)) return {};
  const result = {};
  for (const name of CANONICAL_TOKENS) {
    const value = trimmedOrNull(raw[name]);
    if (value && !/url\(/i.test(value)) result[name] = value;
  }
  return result;
}

function normalizeStringOverrides(raw) {
  if (!isPlainObject(raw)) return null;
  const entries = Object.entries(raw).filter(([, value]) => typeof value === "string");
  return entries.length > 0 ? Object.fromEntries(entries) : null;
}

/**
 * The footer's call to action, { cta: { text, url } } = the instance's own, anything else = none.
 * An unusable one becomes "none".
 */
function normalizeFooter(raw) {
  if (!isPlainObject(raw)) return null;
  const text = trimmedOrNull(raw.cta?.text);
  const url = externalHref(raw.cta?.url);
  return { cta: text && url ? { text, url } : null };
}

/** Coerce the `branding` slice into the shape BrandingProvider relies on. Pure. */
export function normalizeBranding(raw) {
  const layout = isPlainObject(raw?.layout) ? raw.layout : {};
  return {
    siteName: trimmedOrNull(raw?.siteName),
    logoUrl: trimmedOrNull(raw?.logoUrl),
    faviconUrl: trimmedOrNull(raw?.faviconUrl),
    appleTouchIconUrl: trimmedOrNull(raw?.appleTouchIconUrl),
    ogImageUrl: trimmedOrNull(raw?.ogImageUrl),
    heroImageUrl: trimmedOrNull(raw?.heroImageUrl),
    heroImageMobileUrl: trimmedOrNull(raw?.heroImageMobileUrl),
    // Null = English, the language the app has always started in. See branding/startLanguage.js.
    defaultLanguage: trimmedOrNull(raw?.defaultLanguage),
    // An unknown preset (a typo, or one a newer admin panel knows and this build does not) renders as
    // MyHub rather than as no theme at all.
    themePreset: oneOf([DEFAULT_THEME_PRESET, ...THEME_PRESET_NAMES], raw?.themePreset),
    tokenOverrides: normalizeTokenOverrides(raw?.tokenOverrides),
    layout: {
      nav: layoutVariant("nav", layout.nav),
      library: layoutVariant("library", layout.library),
      hero: layoutVariant("hero", layout.hero),
      density: layoutVariant("density", layout.density),
      // Off only on an explicit false, so an API that predates the switch keeps the course catalogue.
      showCourses: layout.showCourses !== false,
    },
    footer: normalizeFooter(raw?.footer),
    stringOverrides: normalizeStringOverrides(raw?.stringOverrides),
  };
}
