import React, { useState, useEffect } from "react";
import { Link, useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import i18n from "i18next";
import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
} from "@mui/material";
import { useBrandIdentity } from "../../branding/brandIdentity";
import { useAuth } from "../Account/AuthContext";
import { ACCOUNT_PATHS } from "../../account";
import { useConsent } from "../ConsentContext/ConsentContext";
import LoginComponent from "../Account/Login";
import RegisterComponent from "../Account/Register";
import LogoutLinkComponent from "../Account/LogoutLink";
import { pageUrl } from "../Pages/render/pageUrl";
import { PageLayoutContext } from "../Pages/render/pageTheme";
import NavDropdown from "./NavDropdown";
import Footer from "../Footer";
import AdminPanel from "../Admin/AdminPanel";
import AnnouncementsBell from "../Announcements/AnnouncementsBell";
import { useBranding } from "../../branding/BrandingProvider";
import { usePublicConfig } from "../Config/PublicConfigContext";
import { apiFetch } from "../Helpers/apiFetch";
import runtimeConfig from "../../runtimeConfig";

// The static left-nav items, the single source rendered into BOTH the desktop sidebar AND the mobile
// bottom bar (previously duplicated JSX). `gate` controls visibility (always | auth | admin); `kind:"hard"`
// is a full-page <a> to an engine-served path (About stays hard this phase); `group:"admin"` renders under
// the admin section header (desktop only — the mobile bar omits admin, as before). Dynamic in-app pages
// from GET /pages/nav are appended to the "main" group at runtime (see below).
export const STATIC_NAV_ITEMS = [
  { id: "library", to: "/library", icon: "▤", labelKey: "PpLibrary", gate: "always", kind: "link", group: "main" },
  // Course catalogue: collections sold as a unit. Public (anyone can browse; checkout is gated). Hidden
  // while the public catalogue is EMPTY (requiresCollections) so an anonymous prospect never hits a "no
  // courses yet" tab; it reappears automatically once a collection exists.
  { id: "collections", to: "/collections", icon: "🎓", labelKey: "MhCourses", gate: "always", kind: "link", group: "main", requiresCollections: true },
  { id: "my-content", to: "/my-content", icon: "★", labelKey: "MhMyContent", gate: "auth", kind: "link", group: "main" },
  // KAN-166: saved videos (watchlist). Signed-in only, like My content.
  { id: "watchlist", to: "/watchlist", icon: "＋", labelKey: "MhWatchlist", gate: "auth", kind: "link", group: "main" },
  // About is an in-app CSR page (phase 4) -> soft <Link> (stays in the shell), no longer a hard <a>.
  { id: "about", to: "/about", icon: "ℹ", labelKey: "About", gate: "always", kind: "link", group: "main" },
  // Opens the central Admin panel modal (kind:"action" — no route). Holds the tools that embed
  // cleanly in a tab panel: Comments, Moderation, Pages, Users.
  { id: "admin-panel", icon: "🛠", labelText: "Admin", gate: "admin", kind: "action", action: "admin-panel", group: "admin" },
  // Direct shortcut to the Pages editor (Mariusz's request): a route-less action that opens the SAME
  // admin modal straight to its Pages tab (action:"admin-pages" -> runAction). It reuses the existing
  // PagesAdmin section — no new route, no rebuilt editor — so the modal stays the one home for admin UI.
  { id: "admin-pages", icon: "📄", labelKey: "MhPagesEditor", gate: "admin", kind: "action", action: "admin-pages", group: "admin" },
  // Full-page admin tools keep their own sidebar entries: Film upload navigates the router itself
  // and runs long uploads, and the Stripe dashboard opens its own modals — neither belongs inside
  // the panel. (The Users list deliberately has NO sidebar entry; it lives only in the modal.)
  { id: "films-upload", to: "/films-upload", icon: "⬆", labelKey: "FilmUpload", gate: "admin", kind: "link", group: "admin" },
  { id: "stripe", to: "/stripeProductsDashboard", icon: "$", labelText: "Stripe", gate: "admin", kind: "link", group: "admin" },
];

/** A nav category is a URL segment; its label is the same word written for people: "first-aid" -> "First aid". */
export const categoryLabel = (category) => {
  const words = String(category).replace(/[-_]+/g, " ").trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
};

// Pure nav assembly (no React/i18n) so it's directly unit-testable. Applies the visibility gates and folds
// the dynamic in-app pages (from GET /pages/nav) into the "main" list. A page with NO NavCategory becomes a
// top-level leaf; pages sharing a NavCategory collapse into ONE group entry ({kind:"group"}) rendered as a
// collapsible dropdown (phase 5). Server order (NavOrder, then Title) is preserved: leaves and each group's
// first appearance keep their position, and items within a group stay in server order. Static main items
// come first (fixed order). Returns visible { mainItems, adminItems }; labels stay unresolved for the caller.
export function buildNavItems(navPages, { isAuthenticated, isAdmin, hasCollections = false, showCourses = true }) {
  const isVisible = (item) =>
    // Items flagged requiresCollections are hidden while the public catalogue is empty (see the
    // collections entry) or the instance switched it off — independent of the gate, which still applies.
    (!item.requiresCollections || (hasCollections && showCourses)) &&
    (item.gate === "always" ||
      (item.gate === "auth" && isAuthenticated) ||
      (item.gate === "admin" && isAdmin));

  const dynamicEntries = [];
  const groupByCat = new Map();
  for (const p of navPages || []) {
    const leaf = {
      id: `page-${p.slug}`, to: pageUrl(p), icon: "•", labelText: p.title,
      gate: "always", kind: "link", group: "main",
    };
    if (!p.navCategory) {
      dynamicEntries.push(leaf);
    } else {
      let g = groupByCat.get(p.navCategory);
      if (!g) {
        g = { id: `cat-${p.navCategory}`, kind: "group", category: p.navCategory, label: categoryLabel(p.navCategory), gate: "always", items: [] };
        groupByCat.set(p.navCategory, g);
        dynamicEntries.push(g); // first appearance fixes the group's position (server-ordered)
      }
      g.items.push(leaf);
    }
  }

  const staticMain = STATIC_NAV_ITEMS.filter((i) => i.group === "main").filter(isVisible);
  const mainItems = [...staticMain, ...dynamicEntries];
  const adminItems = STATIC_NAV_ITEMS.filter((i) => i.group === "admin").filter(isVisible);
  return { mainItems, adminItems };
}

// MyHub navy/gold app shell: a persistent left sidebar (nav + account + language) replacing the
// ppp top-nav, with the routed screen rendered in the main column. Rendered only when the myhub
// brand key is active (Layout gates on it); ppp keeps NavMenu. Reuses the SAME auth state, route
// targets, and Login/Logout/Register components so auth / re-hydration / routes are untouched.
const MyHubShell = ({ children }) => {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const { isAuthenticated, userEmail, userRole, login, logout } = useAuth();
  const { showConsentPopup, acceptCookies } = useConsent();
  // Branding layout (KAN-125): where the desktop nav lives. Sidebar (default) = today's left column;
  // Topbar = a horizontal header above a full-width main column. The phone bars are the same for both.
  const { nav: navVariant, showCourses } = useBranding().branding.layout;
  const { ready: configReady } = usePublicConfig();
  const brand = useBrandIdentity();
  // The open page may ask for the "landing" chrome: a logo and the footer, no navigation.
  const [pageLayout, setPageLayout] = useState("standard");
  const landing = pageLayout === "landing";

  const isAdmin = userRole === "admin" || userRole === "ADMIN";
  const active = (path) => (pathname === path ? " active" : "");

  const changeLanguage = (lng) => i18n.changeLanguage(lng);
  const currentLang = (i18n.language || "pl").slice(0, 2);

  // Auto-generated nav for published in-app pages (RenderMode=InAppCsr && ShowInNav). Anonymous fetch;
  // an empty/failed response just leaves the static items. Already ordered by NavOrder then Title server-
  // side; pages sharing a NavCategory are grouped into a collapsible dropdown by buildNavItems (phase 5).
  const [navPages, setNavPages] = useState([]);
  useEffect(() => {
    let live = true;
    apiFetch(`https://${runtimeConfig.apiAddress}/pages/nav`)
      .then((r) => (r.ok ? r.json() : []))
      .then((d) => { if (live) setNavPages(Array.isArray(d) ? d : []); })
      .catch(() => { if (live) setNavPages([]); });
    return () => { live = false; };
  }, []);

  // Whether the public course catalogue has ANY collection. Drives whether the "Courses" nav entry shows
  // (hidden while empty, so a prospect never lands on an empty tab). Anonymous fetch; failure => stays
  // hidden (safe default). GET /Collections is the same list the /collections page uses. Not asked at all
  // when the instance hides its catalogue, nor before the configuration says whether it does.
  const [hasCollections, setHasCollections] = useState(false);
  const askForCollections = configReady && showCourses;
  useEffect(() => {
    if (!askForCollections) return undefined;
    let live = true;
    apiFetch(`https://${runtimeConfig.apiAddress}/Collections`)
      .then((r) => (r.ok ? r.json() : []))
      .then((d) => { if (live) setHasCollections(Array.isArray(d) && d.length > 0); })
      .catch(() => { if (live) setHasCollections(false); });
    return () => { live = false; };
  }, [askForCollections]);

  // In-memory expand/collapse state for category dropdowns (no localStorage). A group is open when the user
  // has toggled it, else auto-open when it contains the active route (so the current page is visible).
  const [expandedCats, setExpandedCats] = useState({});
  // Central Admin panel modal (opened from the admin nav entry; see components/Admin/AdminPanel.js).
  // adminSection lets a shortcut (the Pages entry) open the modal straight to a specific tab; undefined
  // means "the default first tab" (the plain Admin entry).
  const [adminOpen, setAdminOpen] = useState(false);
  const [adminSection, setAdminSection] = useState(undefined);
  const isCatOpen = (group) =>
    Object.prototype.hasOwnProperty.call(expandedCats, group.category)
      ? expandedCats[group.category]
      : group.items.some((it) => it.to === pathname);
  const toggleCat = (group) => {
    const cur = isCatOpen(group);
    setExpandedCats((s) => ({ ...s, [group.category]: !cur }));
  };

  const labelOf = (item) => (item.labelKey ? t(item.labelKey) : item.labelText);
  const { mainItems, adminItems } = buildNavItems(navPages, { isAuthenticated, isAdmin, hasCollections, showCourses });

  // Route-less nav actions. One switch so a new modal entry is a case here + a STATIC_NAV_ITEMS row.
  const runAction = (action) => {
    if (action === "admin-panel") { setAdminSection(undefined); setAdminOpen(true); }
    else if (action === "admin-pages") { setAdminSection("pages"); setAdminOpen(true); }
  };
  // The Admin entry also appears in the MOBILE bar, unlike the other admin links (which stay
  // sidebar-only) — the panel is the primary admin surface and has to be reachable on a phone.
  const adminPanelItem = isAdmin ? adminItems.find((i) => i.id === "admin-panel") : null;

  // One leaf item -> its desktop-sidebar / mobile-bottom-bar element (same data, two class vocabularies).
  // `sub` marks a leaf nested inside a category dropdown (indented).
  const renderDesktopItem = (item, sub) => {
    const cls = `mh-nav-item${sub ? " mh-nav-subitem" : ""}${active(item.to)}`;
    const inner = (<><span className="mh-nav-ico">{item.icon}</span>{labelOf(item)}</>);
    if (item.kind === "action") {
      // Route-less entry (the Admin panel modal): a button, so it doesn't fake being a link.
      return (
        <button key={item.id} type="button" className={cls} onClick={() => runAction(item.action)}>
          {inner}
        </button>
      );
    }
    return item.kind === "hard"
      ? <a key={item.id} className={cls} href={item.to}>{inner}</a>
      : <Link key={item.id} className={cls} to={item.to}>{inner}</Link>;
  };
  const renderMobileItem = (item, sub) => {
    const cls = `mh-bn-item${sub ? " mh-bn-subitem" : ""}${active(item.to)}`;
    const inner = (<><span className="mh-bn-ico">{item.icon}</span><span className="mh-bn-label">{labelOf(item)}</span></>);
    if (item.kind === "action") {
      return (
        <button key={item.id} type="button" className={cls} onClick={() => runAction(item.action)}>
          {inner}
        </button>
      );
    }
    return item.kind === "hard"
      ? <a key={item.id} className={cls} href={item.to}>{inner}</a>
      : <Link key={item.id} className={cls} to={item.to}>{inner}</Link>;
  };

  // A category dropdown: a toggle button + (when open) its child leaves. Shared shape for both bars.
  const renderDesktopGroup = (group) => {
    const open = isCatOpen(group);
    const menuId = `nav-side-${group.category}`;
    return (
      <div className="mh-nav-group" key={group.id} onKeyDown={(e) => {
        if (e.key !== "Escape" || !open) return;
        e.currentTarget.querySelector("button").focus();
        toggleCat(group);
      }}>
        <button type="button" className={`mh-nav-item mh-nav-grouphead${open ? " open" : ""}`}
          aria-expanded={open} aria-controls={menuId} onClick={() => toggleCat(group)}>
          <span className="mh-nav-ico" aria-hidden="true">{open ? "▼" : "▶"}</span>{group.label}
        </button>
        <div id={menuId} hidden={!open}>{group.items.map((it) => renderDesktopItem(it, true))}</div>
      </div>
    );
  };
  const renderMobileGroup = (group) => (
    <NavDropdown key={group.id} id={`nav-bottom-${group.category}`} label={group.label} items={group.items}
      variant="bottom" renderItem={(it) => renderDesktopItem(it, true)} />
  );

  // Topbar variant: a category is a dropdown menu hanging under its head, not an indented run of rows.
  const renderTopbarGroup = (group) => (
    <NavDropdown key={group.id} id={`nav-top-${group.category}`} label={group.label} items={group.items}
      variant="bar" renderItem={(it) => renderDesktopItem(it, true)} />
  );

  const renderDesktopEntry = (entry) =>
    entry.kind === "group" ? renderDesktopGroup(entry) : renderDesktopItem(entry);
  const renderTopbarEntry = (entry) =>
    entry.kind === "group" ? renderTopbarGroup(entry) : renderDesktopItem(entry);
  const renderMobileEntry = (entry) =>
    entry.kind === "group" ? renderMobileGroup(entry) : renderMobileItem(entry);

  // The pieces BOTH desktop nav variants render; only where they sit differs.
  // Logo -> app home (library) via in-SPA Link, NOT "/" (which would redirect to /showcase).
  const desktopBrand = (
    <Link to="/library" className="mh-brand" style={{ textDecoration: "none" }}>
      {/* Cutout icon (gold square, knocked-out play triangle) to the LEFT of the wordmark. */}
      {brand.icon && (
        <img
          className="mh-brand-icon"
          src={brand.icon}
          alt=""
          aria-hidden="true"
          onError={(e) => { e.currentTarget.style.display = "none"; }}
        />
      )}
      <span className="mh-brand-name">{brand.siteName}</span>
    </Link>
  );
  const desktopLang = (
    <div className="mh-lang">
      <button className={currentLang === "pl" ? "active" : ""} onClick={() => changeLanguage("pl")}>PL</button>
      <button className={currentLang === "en" ? "active" : ""} onClick={() => changeLanguage("en")}>EN</button>
    </div>
  );
  const desktopAccount = isAuthenticated && userEmail && userEmail.length > 0 ? (
    <>
      <AnnouncementsBell className="mh-bell-sidebar" />
      <a className="mh-nav-item" href={ACCOUNT_PATHS.manage}>
        <span className="mh-nav-ico">⚙</span>{userEmail.toLowerCase()}
      </a>
      <LogoutLinkComponent className="mh-nav-item" />
    </>
  ) : (
    <>
      <LoginComponent className="mh-nav-item" />
      <RegisterComponent className="mh-nav-item" />
    </>
  );
  const mainColumn = (
    <div className="mh-main">
      <div className="mh-main-inner">
        <PageLayoutContext.Provider value={setPageLayout}>{children}</PageLayoutContext.Provider>
      </div>
      <Footer />
    </div>
  );

  return (
    <>
      {/* Mobile-only top bar (logo + language + account); the desktop sidebar that held these is
          hidden below the breakpoint. Toggled purely via CSS media queries — desktop is untouched. */}
      {!landing && <header className="mh-topbar">
        {/* Logo -> app home (library) via in-SPA Link, NOT "/" — clicking the brand inside the app
            must stay in the app, never bounce out to the /showcase sales page. */}
        <Link to="/library" className="mh-brand" style={{ textDecoration: "none" }}>
          {brand.icon && (
            <img
              className="mh-brand-icon"
              src={brand.icon}
              alt=""
              aria-hidden="true"
              onError={(e) => { e.currentTarget.style.display = "none"; }}
            />
          )}
          <span className="mh-brand-name">{brand.siteName}</span>
        </Link>
        <div className="mh-topbar-right">
          {/* The announcement bell. Renders nothing when there is nothing active, so the bar is
              unchanged on a quiet instance. Mounted in BOTH bars because the desktop sidebar and the
              mobile topbar are shown by mutually exclusive media queries. */}
          <AnnouncementsBell />
          {isAuthenticated && userEmail && userEmail.length > 0 && (
            <a className="mh-topbar-gear" href={ACCOUNT_PATHS.manage} title={userEmail.toLowerCase()} aria-label={userEmail.toLowerCase()}>⚙</a>
          )}
          <div className="mh-lang">
            <button className={currentLang === "pl" ? "active" : ""} onClick={() => changeLanguage("pl")}>PL</button>
            <button className={currentLang === "en" ? "active" : ""} onClick={() => changeLanguage("en")}>EN</button>
          </div>
        </div>
      </header>}

      {/* The main column is the second child in every branch, so a change of chrome never remounts the screen. */}
      {landing ? (
        <div className="mh-shell mh-shell-top mh-shell-landing">
          <header className="mh-landing-head">{desktopBrand}</header>
          {mainColumn}
        </div>
      ) : navVariant === "Topbar" ? (
        <div className="mh-shell mh-shell-top">
          <header className="mh-hnav">
            {desktopBrand}
            <nav className="mh-nav mh-hnav-nav">
              {mainItems.map(renderTopbarEntry)}
              {adminItems.length > 0 && (
                <>
                  <span className="mh-hnav-sep" aria-hidden="true" />
                  {adminItems.map((it) => renderDesktopItem(it))}
                </>
              )}
            </nav>
            <div className="mh-hnav-end">
              {desktopLang}
              {desktopAccount}
            </div>
          </header>
          {mainColumn}
        </div>
      ) : (
        <div className="mh-shell">
          <aside className="mh-sidebar">
            {desktopBrand}

            {/* Data-driven: static main items + auto in-app pages (grouped by category), then admin. */}
            <nav className="mh-nav">
              {mainItems.map(renderDesktopEntry)}
              {adminItems.length > 0 && (
                <>
                  <div className="mh-nav-section">{t("MhAdmin")}</div>
                  {adminItems.map((it) => renderDesktopItem(it))}
                </>
              )}
            </nav>

            <div className="mh-sidebar-spacer" />

            {desktopLang}

            <div className="mh-sidebar-foot">{desktopAccount}</div>
          </aside>

          {mainColumn}
        </div>
      )}

      {/* Mobile-only bottom icon bar (app-style, thumb-reachable). Replaces the vertical sidebar nav
          below the breakpoint. Includes the auth item (Login when logged out, Logout when logged in)
          so mobile users can actually authenticate — the sidebar footer that held it is hidden. */}
      {!landing && <nav className="mh-bottomnav" aria-label="Primary">
        {/* Same main items as the sidebar (static + auto in-app pages, grouped); the other admin links
            stay sidebar-only, but the Admin panel entry is here too — it's the primary admin surface. */}
        {mainItems.map(renderMobileEntry)}
        {adminPanelItem && renderMobileItem(adminPanelItem)}
        {isAuthenticated ? (
          <a
            className="mh-bn-item"
            href="#logout"
            onClick={(e) => { e.preventDefault(); logout("/"); }}
          >
            <span className="mh-bn-ico">⎋</span><span className="mh-bn-label">{t("Logout")}</span>
          </a>
        ) : (
          <a
            className="mh-bn-item"
            href="#login"
            onClick={(e) => { e.preventDefault(); login(pathname); }}
          >
            <span className="mh-bn-ico">👤</span><span className="mh-bn-label">Login</span>
          </a>
        )}
      </nav>}

      {/* The central Admin panel. Mounted once at the shell level so any screen can be behind it. */}
      <AdminPanel open={adminOpen} initialSection={adminSection} onClose={() => setAdminOpen(false)} />

      <Dialog open={showConsentPopup} autoFocus={true}>
        <DialogContent>
          <DialogContentText>{t("CookieConsentTxt")}</DialogContentText>
        </DialogContent>
        <DialogActions>
          <Button onClick={acceptCookies}>{t("Accept")}</Button>
        </DialogActions>
      </Dialog>
    </>
  );
};

export default MyHubShell;
