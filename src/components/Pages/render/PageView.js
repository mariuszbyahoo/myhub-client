import { useCallback, useEffect, useLayoutEffect, useState } from "react";
import { useParams, useLocation, useNavigate, Link } from "react-router-dom";
import { apiFetch } from "../../Helpers/apiFetch";
import SectionRenderer from "./SectionRenderer";
import { canonicalRedirect } from "./pageUrl";
import { resolvePageTheme, usePageLayout } from "./pageTheme";
import "./sections.css";
import runtimeConfig from "../../../runtimeConfig";

// The IN-APP CSR page. Fetches GET /pages/{slug}/doc (public, anonymous) and renders its sections via
// <SectionRenderer>. App.js wraps every route in <Layout> (MyHubShell for myhub), so this renders INSIDE
// the app shell with the left nav retained. An unknown/unpublished slug -> an in-app not-found (never a
// blank pane). Used by the /p/:slug route (slug from the URL) AND, with a fixed `slug` prop, by the /about
// route + the anonymous bare-domain root (About reclassified to in-app in phase 4).
const API = () => `https://${runtimeConfig.apiAddress}`;

export default function PageView({ slug: slugProp }) {
  const params = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const slug = slugProp || params.slug;
  const isFixedMount = Boolean(slugProp); // About (/about) + anon root ("/") — never redirect these
  const [state, setState] = useState({ status: "loading", doc: null });

  const load = useCallback(async () => {
    setState({ status: "loading", doc: null });
    try {
      const res = await apiFetch(`${API()}/pages/${encodeURIComponent(slug)}/doc`);
      if (res.status === 404) { setState({ status: "notfound", doc: null }); return; }
      if (!res.ok) { setState({ status: "error", doc: null }); return; }
      const doc = await res.json();
      setState({ status: "ok", doc });
    } catch {
      setState({ status: "error", doc: null });
    }
  }, [slug]);

  useEffect(() => { load(); }, [load]);

  // Old→new canonical redirect (phase 5): once the page is resolved, if we're on a non-canonical path
  // (the old flat /p/:slug of a now-categorized page, or a wrong/absent category segment), replace-navigate
  // to /p/:category/:slug (or /p/:slug). Fixed-mount usages (About, root) are exempt.
  useEffect(() => {
    if (state.status !== "ok") return;
    if (!state.doc || state.doc.slug !== slug) return; // stale doc from a previous page — skip
    const target = canonicalRedirect(location.pathname, state.doc, isFixedMount);
    if (target && target !== location.pathname) navigate(target + location.hash, { replace: true });
  }, [state.status, state.doc, slug, location.pathname, location.hash, isFixedMount, navigate]);

  usePageLayout(state.doc?.layout === "landing" ? "landing" : "standard");

  // On a page-engine page the footer is not sticky (see myhub.css): a sticky bar would sit over the last buttons.
  useLayoutEffect(() => {
    document.body.classList.add("pt-engine");
    return () => document.body.classList.remove("pt-engine");
  }, []);

  // On load the browser looked for "#zapis" before the sections existed; on a click the router only changes the address.
  // Keyed on location.key, so a second click on the same link scrolls again.
  useEffect(() => {
    if (state.status === "ok" && location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView?.();
  }, [state.status, location.hash, location.key]);

  if (state.status === "loading") {
    return <div className="pt-page pt-msg"><p className="pt-muted">Loading…</p></div>;
  }
  if (state.status === "notfound") {
    return (
      <div className="pt-page pt-msg">
        <h1>Page not found</h1>
        <p>We couldn’t find a published page at <code>/p/{slug}</code>.</p>
        <p><Link to="/library">← Back to the library</Link></p>
      </div>
    );
  }
  if (state.status === "error") {
    return (
      <div className="pt-page pt-msg">
        <h1>Something went wrong</h1>
        <p>The page couldn’t be loaded.</p>
        <p><button type="button" className="pt-btn" onClick={load}>Try again</button></p>
      </div>
    );
  }
  // The page's own theme lives on this element and nowhere else, so the shell keeps the instance's.
  const theme = resolvePageTheme(state.doc?.theme);
  const themed = Object.keys(theme).length > 0;
  const landing = state.doc?.layout === "landing";
  return (
    <div className={`pt-page${themed ? " pt-themed" : ""}${landing ? " pt-landing" : ""}`} style={themed ? theme : undefined}>
      <SectionRenderer sections={state.doc?.sections} slug={state.doc?.slug || slug} />
    </div>
  );
}
