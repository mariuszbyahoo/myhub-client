import { createContext, useContext, useLayoutEffect, useMemo, useState } from "react";
import { usePublicConfig } from "../components/Config/PublicConfigContext";
import { DEFAULT_BRANDING, normalizeBranding } from "../components/Config/branding";
import { CANONICAL_TOKENS, isDefaultBranding, resolveBrandingTokens } from "./presets";
import { applyBrandingHead } from "./brandIdentity";

// ─────────────────────────────────────────────────────────────────────────────────────────────────
// THE BRANDING PROVIDER (KAN-117, T3 of the per-instance branding design — Layer 2).
//
// Same move as the KAN-65 Umami beacon: read a slice of GET /Settings/public at app root and apply it to
// the document at runtime. The served index.html is one build artifact shared by every instance, so a
// per-instance theme is only knowable after the public config has answered.
//
// HOW TOKENS REACH THE PAGE: CSSOM only — style.setProperty(name, value), one call per token. NEVER a
// generated <style> block: that would make an admin-supplied value a CSS injection surface (a `}` in a
// value closes the rule and opens a new one). setProperty cannot break out of its declaration. It does
// accept url(), which is why BrandingPolicy validation on the server stays the security boundary.
//
// WHERE: document.body, not documentElement. myhub.css declares the tokens on `body.brand-myhub`, and a
// value set on <html> would be shadowed by that declaration for everything inside <body> — it would
// apply and change nothing. An inline declaration on <body> outranks the class rule, and MUI portals
// render inside <body>, so they follow too.
// ─────────────────────────────────────────────────────────────────────────────────────────────────

const BrandingContext = createContext(null);

/** On <body> while anything but the default look is rendered. myhub.css uses it to point the few colours
 * that have no token of their own (poster gradients, section accents) at the instance's palette. */
export const CUSTOM_BRAND_CLASS = "brand-custom";

/**
 * Make `style` carry exactly `tokens` among the canonical properties, and return the number of
 * writes it made. Diff-based and reads the current state from the style declaration ITSELF, not from
 * React state, so a second call with the same tokens is a no-op — which is what keeps a re-render or a
 * StrictMode double-mount from re-applying anything. `null` clears every canonical token, handing the
 * page back to myhub.css. Non-canonical properties are never touched.
 */
export function applyBrandingTokens(style, tokens) {
  let writes = 0;
  for (const name of CANONICAL_TOKENS) {
    const wanted = tokens?.[name] ?? null;
    const current = style.getPropertyValue(name) || null;
    if (wanted === current) continue;
    if (wanted === null) style.removeProperty(name);
    else style.setProperty(name, wanted);
    writes += 1;
  }
  return writes;
}

/**
 * Mounted ONCE at app root, inside PublicConfigProvider and OUTSIDE AuthProvider: branding applies to
 * logged-out visitors, who are most of the people who ever see it.
 */
export const BrandingProvider = ({ children }) => {
  const { config } = usePublicConfig();
  const branding = config?.branding ?? DEFAULT_BRANDING;
  // An UNSAVED palette the admin colour editor is showing (KAN-141): { themePreset, tokenOverrides },
  // layered over the served slice, or null for "render what is saved". Held here, not in the editor, so
  // the preview flows through the exact path a saved slice takes — <body> tokens AND the MUI theme.
  const [preview, setPreview] = useState(null);

  // `config` is a fresh object whenever the public config reloads; key the resolved value on its
  // CONTENT so an unchanged reload neither re-renders consumers nor re-runs the effect.
  const key = JSON.stringify(branding);
  const previewKey = JSON.stringify(preview);
  const value = useMemo(() => {
    const saved = JSON.parse(key);
    const pending = JSON.parse(previewKey);
    const normalized = normalizeBranding(pending ? { ...saved, ...pending } : saved);
    return {
      branding: normalized,
      tokens: resolveBrandingTokens(normalized),
      isDefault: isDefaultBranding(normalized),
      setPreview,
    };
  }, [key, previewKey]);

  // Layout effect so the tokens land before the first paint that could show the old theme. For the
  // default slice nothing is written: myhub.css already renders it, and the default instance stays
  // byte-identical to before branding existed.
  //
  // DELIBERATELY NO CLEANUP, like the beacon. The provider unmounts only with the whole app, and a
  // cleanup that cleared the tokens would make StrictMode's mount/unmount/remount clear and re-apply
  // every one of them. A branding CHANGE is handled by the diff instead.
  useLayoutEffect(() => {
    applyBrandingTokens(document.body.style, value.isDefault ? null : value.tokens);
    document.body.classList.toggle(CUSTOM_BRAND_CLASS, !value.isDefault);
    applyBrandingHead(document, value.branding);
  }, [value]);

  return <BrandingContext.Provider value={value}>{children}</BrandingContext.Provider>;
};

// Stable, so a consumer's effect keyed on setPreview does not re-run outside the provider.
const noPreview = () => {};

/**
 * { branding, tokens, isDefault, setPreview } — `tokens` is THE resolved token object (preset +
 * overrides, always complete) that everything theme-aware reads, the MUI theme bridge (B6) included, so
 * the CSS variables and the JS theme can never disagree. While a preview is set, all three describe the
 * PREVIEWED slice. `setPreview(null)` hands the page back to the saved one. Safe outside the provider:
 * falls back to the default slice, with a no-op setPreview.
 */
export const useBranding = () => {
  const ctx = useContext(BrandingContext);
  if (ctx) return ctx;
  return {
    branding: DEFAULT_BRANDING,
    tokens: resolveBrandingTokens(DEFAULT_BRANDING),
    isDefault: true,
    setPreview: noPreview,
  };
};

export default BrandingProvider;
