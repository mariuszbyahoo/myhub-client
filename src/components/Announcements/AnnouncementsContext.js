import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "../Account/AuthContext";
import { apiFetch } from "../Helpers/apiFetch";
import { DEFAULT_LANGUAGE, useCurrentLanguage } from "../Helpers/language";
import {
  normalizeAnnouncements,
  normalizeHistoryPage,
  sortAnnouncements,
  undismissedCount,
} from "./announcements";
import runtimeConfig from "../../runtimeConfig";

// ─────────────────────────────────────────────────────────────────────────────────────────────────
// "MyHub news" — the one place the announcement feed is fetched and the one place dismissal state lives.
// Backend contract: KAN-55 (GET /api/announcements/active, POST /api/announcements/{id}/dismiss) and
// KAN-59 (GET /api/announcements/history).
//
// TWO FEEDS, ON PURPOSE — /active drives the POPUP and the BADGE, /history drives the BELL'S LIST.
// /active answers "should this pop up?": it filters on expiry and subtracts the caller's dismissals.
// /history answers "what have I been sent?": no expiry term, dismissed rows kept. The badge stays wired
// to /active — "undismissed AND still active" — so an expired notice nobody opened cannot keep the
// badge lit forever. Do NOT re-point the badge at the history list.
//
// WHERE THIS IS MOUNTED, AND WHY IT IS NOT IN PublicConfigContext
// KAN-56 asks for the fetch to sit "alongside the existing public-config fetch in PublicConfigContext"
// AND "not before authentication is established". Those two cannot both hold: <PublicConfigProvider>
// is mounted OUTSIDE <AuthProvider> in App.js, deliberately and with a comment explaining why
// (/Settings/public is anonymous, and the purchase copy has to be right before anyone logs in), so it
// cannot observe auth state at all. Moving it inside AuthProvider to satisfy the letter of the ticket
// would break the reason it is outside. This provider therefore lives INSIDE AuthProvider instead,
// which honours the requirement that actually matters — the ordering one below. Flagged on the ticket.
//
// THE BOOT RACE THE TICKET WARNS ABOUT
// A request fired straight after /auth/token once arrived before the credential was attached, came back
// 401, and tripped a full re-authorize loop. Two properties here make that impossible:
//
//   1. The fetch does not run until `authResolved` is true AND the caller is authenticated. Nothing is
//      in flight during the window where the credential may not be attached yet.
//   2. It uses plain fetch, NOT useAuthFetch. That is the whole point: useAuthFetch answers a 401 with
//      refreshTokens() and, failing that, navigate("/logout"). A cosmetic popup must never be able to
//      log anybody out. Here a 401 — or any other failure — means exactly "no announcements": empty
//      list, no retry, no refresh, no navigation. Do not "improve" this by switching to useAuthFetch.
//
// An empty array is the overwhelmingly common case on a healthy instance, and it costs nothing visible:
// no spinner, no layout shift, no rendered node at all.
//
// LANGUAGE (KAN-95). Both reads carry `?lang=<current SPA language>`; the server resolves the stored
// per-language text down to one string before it leaves (ActiveAnnouncementDto.Title is a plain string),
// so nothing downstream of here knows the map exists. A QUERY PARAMETER rather than Accept-Language,
// because /active answers with `Cache-Control: private, max-age=60` and a body that varied by a request
// HEADER under one URL would need a matching `Vary:` or the browser's own cache would keep serving the
// previous language for a minute after the switch. The backend picked the parameter for that reason;
// this is the other half of it.
//
// RE-FETCHING ON A SWITCH, WITHOUT RE-OPENING THE BOOT RACE. `language` is just another dependency of
// the SAME effect, downstream of the same `authResolved && isAuthenticated` gate — flipping PL|EN
// re-runs a fetch that was already allowed to happen, it does not introduce a new one at boot. The two
// properties above are untouched: still plain fetch, still "any failure means no announcements", still
// nothing in flight before auth has settled.
// ─────────────────────────────────────────────────────────────────────────────────────────────────

const AnnouncementsContext = createContext(null);

/** First occurrence of each id wins — see the call site for why pages can overlap. */
const dedupeById = (rows) => {
  const seen = new Set();
  return rows.filter((row) => {
    if (seen.has(row.id)) return false;
    seen.add(row.id);
    return true;
  });
};

const EMPTY_HISTORY = Object.freeze({
  items: [],
  nextCursor: null,
  loading: false,
  // `loaded` is "did /history ever answer successfully", NOT "is it non-empty". The bell needs to tell
  // an empty history apart from an unreachable one: empty means "you have never been sent anything",
  // unreachable means "fall back to the active list so a deploy-skew between the SPA and the API does
  // not blank the bell out".
  loaded: false,
  loadOlder: async () => {},
});

const EMPTY = Object.freeze({
  items: [],
  dismissedIds: new Set(),
  badgeCount: 0,
  current: null,
  ready: false,
  dismiss: async () => {},
  history: EMPTY_HISTORY,
});

export const AnnouncementsProvider = ({ children, value }) => {
  const auth = useAuth() || {};
  const { isAuthenticated, authResolved } = auth;
  // The SPA's current language, subscribed rather than read once — see the LANGUAGE note above. This is
  // the i18next singleton the PL|EN switcher writes to, not a second source of truth.
  const language = useCurrentLanguage();

  // Everything the server told us is active for this caller. The server has ALREADY excluded rows this
  // user dismissed on a previous page load, so this list only ever shrinks locally, never grows.
  const [items, setItems] = useState([]);
  // Dismissed during THIS page load. Kept separately from `items` on purpose: dismissing must hide the
  // popup without destroying access to the information, so the bell keeps listing these while the badge
  // stops counting them.
  const [dismissedIds, setDismissedIds] = useState(() => new Set());
  const [ready, setReady] = useState(false);

  // Everything ever published to this caller, newest first — expired and dismissed rows included. Paged:
  // `nextCursor` is the opaque value the server hands back, echoed into the next request untouched.
  const [history, setHistory] = useState({ items: [], nextCursor: null, loading: false, loaded: false });
  // Guards "Load older" against a double-fired click. `history.loading` is a render behind, so two
  // clicks in the same tick would both see false and request the same cursor twice. Deliberately NOT
  // applied to the boot fetch: a guard that outlives a remount would make the second mount skip the
  // request while the first mount's result is discarded as stale, and the list would never load at all.
  const olderInFlight = useRef(false);

  const load = useCallback(async (lang, isLive = () => true) => {
    try {
      const url = new URL(`https://${runtimeConfig.apiAddress}/api/announcements/active`);
      url.searchParams.set("lang", lang);
      const res = await apiFetch(url.toString(), { credentials: "include" });
      // Deliberately flat: 401, 403, 500 and a network error are all just "nothing to show". See the
      // header note — this endpoint is not allowed to influence the session.
      if (!res.ok) return;
      const parsed = normalizeAnnouncements(await res.json());
      if (isLive()) setItems(parsed);
    } catch {
      /* nothing to show */
    } finally {
      if (isLive()) setReady(true);
    }
  }, []);

  /**
   * Fetch one page of history. `cursor` null = the first page (replaces), otherwise APPEND — the server
   * pages strictly older, so appending preserves its PublishFromUtc DESC ordering and no client-side
   * re-sort is needed. The bell must NOT re-sort by severity the way /active is sorted: history is a
   * chronological record, and "newest first" is the ordering the reader is navigating by.
   *
   * Same session discipline as `load`: plain fetch, every failure is silent, nothing retries.
   */
  const loadHistory = useCallback(async (cursor = null, lang = DEFAULT_LANGUAGE, isLive = () => true) => {
    if (isLive()) setHistory((prev) => ({ ...prev, loading: true }));
    try {
      const url = new URL(`https://${runtimeConfig.apiAddress}/api/announcements/history`);
      if (cursor) url.searchParams.set("cursor", cursor);
      url.searchParams.set("lang", lang);
      const res = await apiFetch(url.toString(), { credentials: "include" });
      if (!res.ok) return;
      const page = normalizeHistoryPage(await res.json());
      if (!isLive()) return;
      setHistory((prev) => ({
        // A row already on screen wins over a re-fetched copy of itself: keyset paging can overlap if an
        // announcement is published between two page requests, and a duplicate key would be a React
        // warning plus a row rendered twice.
        items: cursor ? dedupeById([...prev.items, ...page.items]) : page.items,
        nextCursor: page.nextCursor,
        loading: false,
        loaded: true,
      }));
    } catch {
      /* the bell falls back to the active list — see EMPTY_HISTORY.loaded */
    } finally {
      if (isLive()) setHistory((prev) => (prev.loading ? { ...prev, loading: false } : prev));
    }
  }, []);

  // `value` is the test/embedding escape hatch, matching PublicConfigContext's convention: when supplied
  // no fetch happens at all.
  useEffect(() => {
    if (value) return undefined;
    if (!authResolved) return undefined;
    if (!isAuthenticated) {
      // Auth has settled and there is no session: this surface does not exist for anonymous visitors.
      // Both feeds are cleared, not just the active one — signing out must not leave the previous
      // account's archive sitting behind the bell.
      setItems([]);
      setHistory({ items: [], nextCursor: null, loading: false, loaded: false });
      setReady(true);
      return undefined;
    }
    let live = true;
    load(language, () => live);
    // History is fetched at boot alongside /active rather than lazily when the bell opens, because the
    // bell's VISIBILITY depends on it: a user whose every announcement has expired must still get a bell,
    // and that is exactly the case /active cannot answer. Two small requests, one round trip apart.
    //
    // A language switch re-enters here and asks for the FIRST page again, discarding any older pages the
    // reader had loaded. That is the honest answer rather than a gap: the cursor is opaque and keyset,
    // so there is no way to re-request "the same three pages, in Polish" as one call, and re-paging from
    // the top is how the list stays in one language throughout. The paging MECHANISM (KAN-60) is
    // untouched — same cursor, same "Load older", same dedupe.
    loadHistory(null, language, () => live);
    return () => {
      live = false;
    };
  }, [authResolved, isAuthenticated, language, load, loadHistory, value]);

  /**
   * Dismiss one announcement: POST, then advance. The local state is updated even if the POST fails —
   * a close button that visibly does nothing because the network blipped is a worse outcome than a
   * dismissal that is not persisted, and the row simply reappears on the next page load.
   */
  const dismiss = useCallback(async (id) => {
    if (!id) return;
    setDismissedIds((prev) => {
      if (prev.has(id)) return prev;
      const next = new Set(prev);
      next.add(id);
      return next;
    });
    try {
      await apiFetch(
        `https://${runtimeConfig.apiAddress}/api/announcements/${encodeURIComponent(id)}/dismiss`,
        { method: "POST", credentials: "include" }
      );
    } catch {
      /* see above — the local dismissal stands */
    }
  }, []);

  /** "Load older" — one more page, appended. A no-op once the server says there is nothing older. */
  const loadOlder = useCallback(async () => {
    if (!history.nextCursor || olderInFlight.current) return;
    olderInFlight.current = true;
    try {
      await loadHistory(history.nextCursor, language);
    } finally {
      olderInFlight.current = false;
    }
  }, [history.nextCursor, language, loadHistory]);

  const provided = useMemo(() => {
    if (value) {
      const supplied = sortAnnouncements(normalizeAnnouncements(value.items ?? value));
      const dismissed = new Set(value.dismissedIds || []);
      return {
        ...EMPTY,
        items: supplied,
        dismissedIds: dismissed,
        badgeCount: undismissedCount(supplied, dismissed),
        current: supplied.find((a) => !dismissed.has(a.id)) || null,
        ready: true,
        dismiss: value.dismiss || (async () => {}),
        history: value.history
          ? {
              ...EMPTY_HISTORY,
              ...normalizeHistoryPage(value.history),
              loaded: true,
              loadOlder: value.history.loadOlder || EMPTY_HISTORY.loadOlder,
            }
          : EMPTY_HISTORY,
      };
    }
    const sorted = sortAnnouncements(items);
    return {
      // Everything still ACTIVE, INCLUDING rows dismissed during this page load. Severity DESC then
      // newest — the popup's ordering. The bell reads `history` instead; see the header note.
      items: sorted,
      dismissedIds,
      // Undismissed AND still active — what the badge counts. Expired rows are absent from `items` by
      // construction (the server filters them out of /active), which is exactly why the badge is wired
      // here and not to the history list.
      badgeCount: undismissedCount(sorted, dismissedIds),
      // The single announcement the popup is showing: highest severity first, then newest. Dismissing it
      // moves this to the next one, so at most one modal is ever on screen.
      current: sorted.find((a) => !dismissedIds.has(a.id)) || null,
      ready,
      dismiss,
      // Chronological, server-ordered, NOT re-sorted by severity — see loadHistory.
      history: { ...history, loadOlder },
    };
  }, [items, dismissedIds, ready, dismiss, history, loadOlder, value]);

  return (
    <AnnouncementsContext.Provider value={provided}>{children}</AnnouncementsContext.Provider>
  );
};

/**
 * Safe outside the provider — a component rendered in isolation (unit tests, the standalone island
 * builds) gets the empty feed rather than throwing. "No announcements" is the correct degraded answer
 * for a surface that is purely additive.
 */
export const useAnnouncements = () => useContext(AnnouncementsContext) || EMPTY;

export default AnnouncementsContext;
