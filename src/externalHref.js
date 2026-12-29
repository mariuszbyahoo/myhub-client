/** The href for a link an operator typed in (course tile, footer CTA): an absolute http(s) URL without credentials, else null. The backend refuses
 * anything else on save; this is the second layer. */
export function externalHref(url) {
  try {
    const u = new URL(url || "");
    const web = u.protocol === "https:" || u.protocol === "http:";
    return web && !u.username && !u.password ? u.href : null;
  } catch {
    return null;
  }
}
