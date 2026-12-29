// Canonical in-app page URL (page-types phase 5). A page WITH a NavCategory nests under it
// (/p/:category/:slug); WITHOUT one it stays flat (/p/:slug). Slugs are globally unique, so the category
// segment is purely structural — the page always resolves by slug. Segments are encoded so a category with
// spaces still forms a valid path.
export function pageUrl({ slug, navCategory } = {}) {
  const s = encodeURIComponent(slug || "");
  return navCategory ? `/p/${encodeURIComponent(navCategory)}/${s}` : `/p/${s}`;
}

// Old→new redirect decision for PageView. Given the current pathname and a resolved doc (with slug +
// navCategory), returns the canonical URL to replace-navigate to, or null if already canonical. Fixed-mount
// usages (About at /about, anon root at "/") never redirect. Handles: old flat /p/:slug of a now-categorized
// page, a wrong category segment, and a category segment on a now-uncategorized page.
export function canonicalRedirect(pathname, doc, isFixedMount) {
  if (isFixedMount || !doc || !doc.slug) return null;
  const canonical = pageUrl(doc);
  return pathname === canonical ? null : canonical;
}
