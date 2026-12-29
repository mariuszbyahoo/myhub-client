import { externalHref } from "./externalHref";

// The client's half of the API's LinkRules: what a typed-in link may be. The API refuses the rest on save, the
// renderers refuse it again here.

/** "/x" on this site. Never "//host" or "/\host": browsers read both as another site. */
export const isSitePath = (url) => typeof url === "string" && /^\/(?!\/)[^\s\\]*$/.test(url);

/** An image: https or a path on this site. */
export const isImageSrc = (url) => isSitePath(url) || (typeof url === "string" && /^https:\/\//i.test(url) && externalHref(url) !== null);

/** TRUE when a browser would run or inline the value instead of navigating. */
export const isUnsafe = (url) =>
  /^(javascript|vbscript|data|file|blob|about):/i.test(String(url ?? "").replace(/[\s\u0000-\u001f\u007f-\u009f]/g, "")); // eslint-disable-line no-control-regex

/** { href, external } for an http(s) URL (new tab), a site path or "#anchor" (same tab); null for anything else. */
export function resolveLink(url) {
  if (isSitePath(url) || /^#[a-z0-9_-]{1,64}$/.test(url ?? "")) return { href: url, external: false };
  const href = /\s/.test(url ?? "") ? null : externalHref(url);
  return href ? { href, external: true } : null;
}
