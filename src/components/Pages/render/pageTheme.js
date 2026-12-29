import { createContext, useContext, useLayoutEffect } from "react";
import { CANONICAL_TOKENS, THEME_PRESETS } from "../../../branding/presets";
import { normalizeTokenOverrides } from "../../Config/branding";

/** The CSS variables of a page's own theme, for the page container only. The API's PageTheme.Resolve. */
export function resolvePageTheme(theme) {
  const preset = Object.prototype.hasOwnProperty.call(THEME_PRESETS, theme?.preset ?? "") ? THEME_PRESETS[theme.preset] : null;
  const merged = { ...preset, ...normalizeTokenOverrides(theme?.tokens) };
  return Object.fromEntries(CANONICAL_TOKENS.filter((n) => n in merged).map((n) => [n, merged[n]]));
}

/** Given by the app shell: the open page tells it which chrome to draw. */
export const PageLayoutContext = createContext(() => {});

export function usePageLayout(layout) {
  const setLayout = useContext(PageLayoutContext);
  useLayoutEffect(() => {
    setLayout(layout);
    return () => setLayout("standard");
  }, [layout, setLayout]);
}
