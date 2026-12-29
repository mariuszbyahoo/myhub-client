// Email-link screens (design §2.6) carry a one-time code in the query string. It must not outlive the
// first render in the address bar: it would otherwise reach browser history, a bookmark, a shared
// screenshot, an analytics page view or a Referer. Screens copy the params into state during render and
// call stripQueryParams() from a layout effect, which runs before any other effect (and so before the
// request that uses the code).

/**
 * Removes `names` from the current URL with history.replaceState (no navigation, other params and the
 * hash are kept). Returns true when it changed the URL.
 */
export function stripQueryParams(names, win = window) {
  const url = new URL(win.location.href);
  if (!names.some((p) => url.searchParams.has(p))) return false;
  names.forEach((p) => url.searchParams.delete(p));
  const search = url.searchParams.toString();
  win.history.replaceState(win.history.state, "", `${url.pathname}${search ? `?${search}` : ""}${url.hash}`);
  return true;
}
