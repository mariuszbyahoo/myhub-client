import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

// ─────────────────────────────────────────────────────────────────────────────────────────────────
// The "MyHub news" popup end to end: fetch -> modal -> dismiss -> bell.
//
// The auth context is mocked rather than mounted, because the property under test in the last block is
// precisely that this feature NEVER touches the session: refreshTokens must not be called on a 401.
// ─────────────────────────────────────────────────────────────────────────────────────────────────

const mockRefreshTokens = jest.fn();
let mockAuthValue;

jest.mock("../Account/AuthContext", () => ({
  __esModule: true,
  useAuth: () => mockAuthValue,
  AuthProvider: ({ children }) => children,
}));

// eslint-disable-next-line import/first
import i18n from "i18next";
// The real init, not a stub: the provider reads the language off this singleton and the PL|EN block at
// the bottom drives it the same way MyHubShell's switcher does. A mocked i18next would prove nothing
// about the thing under test, which is that a language CHANGE reaches the fetch.
// eslint-disable-next-line import/first
import "../../i18n";
// eslint-disable-next-line import/first
import { AnnouncementsProvider } from "./AnnouncementsContext";
// eslint-disable-next-line import/first
import AnnouncementModal from "./AnnouncementModal";
// eslint-disable-next-line import/first
import AnnouncementsBell from "./AnnouncementsBell";

// `(\?|$)` on /active, not `$`: KAN-95 appends `?lang=`, and an anchored matcher would quietly stop
// recognising the endpoint rather than fail loudly.
const ACTIVE = /\/api\/announcements\/active(\?|$)/;
const HISTORY = /\/api\/announcements\/history(\?|$)/;
const DISMISS = /\/api\/announcements\/([^/]+)\/dismiss$/;

/** The `lang` this request carried, or null for one that carried none. */
const langOf = (url) => new URL(String(url)).searchParams.get("lang");

const RELEASE = {
  id: "11111111-1111-1111-1111-111111111111",
  slug: "2026-08-platform-update",
  kind: "Release",
  title: "Platform update",
  bodyMarkdown: "We shipped **refunds** and BYO OpenAI keys.",
  severity: "Info",
  publishFromUtc: "2026-08-06T17:45:55Z",
  expiresUtc: null,
  windowStartUtc: null,
  windowEndUtc: null,
};

const MAINTENANCE = {
  id: "22222222-2222-2222-2222-222222222222",
  slug: null,
  kind: "Maintenance",
  title: "Planned maintenance",
  bodyMarkdown: "The site will be briefly unavailable.",
  severity: "Warning",
  publishFromUtc: "2026-08-09T09:00:00Z",
  expiresUtc: null,
  windowStartUtc: "2026-08-12T22:00:00Z",
  windowEndUtc: "2026-08-13T00:00:00Z",
};

/**
 * Serve `rows` from /active with `status`; every dismiss POST 204s unless told otherwise.
 *
 * /history is deliberately NOT served here, so every KAN-56 test keeps exercising the DEGRADED path an
 * older API produces: history unreachable -> the bell falls back to the active list, i.e. to exactly the
 * behaviour those tests were written against. `serveHistory` below is the healthy path.
 */
const serve = (rows, { status = 200 } = {}) => {
  global.fetch = jest.fn((url) => {
    if (ACTIVE.test(url)) {
      return Promise.resolve({
        ok: status >= 200 && status < 300,
        status,
        json: async () => rows,
      });
    }
    if (DISMISS.test(url)) return Promise.resolve({ ok: true, status: 204, json: async () => null });
    throw new Error(`unexpected fetch: ${url}`);
  });
  return global.fetch;
};

/**
 * The healthy two-endpoint instance: /active answers the popup and the badge, /history answers the
 * bell's list. `pages` is keyed by the cursor the request carried — `null` for the first page — so a
 * test can pin what "Load older" is sent and what it gets back.
 */
const serveHistory = ({ active = [], pages = { null: { items: [], nextCursor: null } } } = {}) => {
  global.fetch = jest.fn((url) => {
    if (ACTIVE.test(url)) return Promise.resolve({ ok: true, status: 200, json: async () => active });
    if (HISTORY.test(url)) {
      const cursor = new URL(url).searchParams.get("cursor");
      const page = pages[cursor === null ? "null" : cursor];
      if (!page) throw new Error(`no page stubbed for cursor: ${cursor}`);
      return Promise.resolve({ ok: true, status: 200, json: async () => page });
    }
    if (DISMISS.test(url)) return Promise.resolve({ ok: true, status: 204, json: async () => null });
    throw new Error(`unexpected fetch: ${url}`);
  });
  return global.fetch;
};

const urlsMatching = (pattern) =>
  global.fetch.mock.calls.map(([url]) => String(url)).filter((url) => pattern.test(url));

const Harness = () => (
  <AnnouncementsProvider>
    <AnnouncementsBell />
    <AnnouncementModal />
  </AnnouncementsProvider>
);

/**
 * Render and let the boot fetch settle INSIDE act(), so the provider's state lands before any
 * assertion runs. Without this every test that asserts synchronously races the resolved promise and
 * React (correctly) complains about an update outside act().
 */
const renderHarness = async () => {
  let view;
  await act(async () => {
    view = render(<Harness />);
  });
  return view;
};

const dismissedUrls = () =>
  global.fetch.mock.calls.map(([url]) => url).filter((url) => DISMISS.test(url));

const bellButton = () => screen.getByRole("button", { name: /MyHub news/i });

/**
 * The BELL's dialog specifically. Both dialogs are titled "MyHub news", so a `getByRole("dialog")` would
 * be ambiguous whenever the popup is on screen at the same time — which is most of the interesting
 * cases. The aria-labelledby id is what actually tells them apart.
 */
const bellDialog = () => document.querySelector('[aria-labelledby="announcements-bell-title"]');

/**
 * Click the bell and hand back its dialog.
 *
 * `hidden: true` because MUI's modal manager marks everything OUTSIDE an open Dialog `aria-hidden`, so
 * whenever an announcement is currently popped up the bell button is invisible to an accessibility-role
 * query — the focus trap working as designed. A real reader would close the popup first; these tests are
 * about what the bell LISTS, not about the trap, so they reach past it rather than dismissing rows they
 * did not mean to dismiss.
 */
const openBell = () => {
  fireEvent.click(screen.getByRole("button", { name: /MyHub news/i, hidden: true }));
  return bellDialog();
};

/** The card element for `title`, whichever dialog it is in — carries data-expired / data-dismissed. */
const cardFor = (scope, title) => within(scope).getByText(title).closest("[data-expired]");

let originalTz;

beforeAll(() => {
  // The maintenance-window block asserts a real UTC -> local conversion, so the test process needs a
  // zone that is NOT UTC — otherwise the assertion would pass on a CI runner (which is UTC) even if the
  // conversion never happened. Node re-reads process.env.TZ on assignment.
  originalTz = process.env.TZ;
  process.env.TZ = "Asia/Bangkok"; // UTC+7, no DST
});

afterAll(() => {
  process.env.TZ = originalTz;
});

beforeEach(async () => {
  jest.clearAllMocks();
  mockAuthValue = { isAuthenticated: true, authResolved: true, refreshTokens: mockRefreshTokens };
  // The language lives on a MODULE SINGLETON, so a test that switches it would otherwise leak into
  // every test after it — and since KAN-95 the language is in the request URL, that leak would be a
  // silently different assertion rather than an obvious failure.
  await i18n.changeLanguage("en");
});

// ── the boring, overwhelmingly common case ─────────────────────────────────────────────────────────
describe("an empty feed", () => {
  test("renders NOTHING AT ALL — no modal, no bell, no placeholder", async () => {
    const fetchMock = serve([]);
    const { container } = await renderHarness();

    await waitFor(() => expect(fetchMock).toHaveBeenCalled());

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByRole("button", { name: /MyHub news/i })).toBeNull();
    expect(container).toBeEmptyDOMElement();
  });

  test("a malformed body is treated as empty rather than crashing the app", async () => {
    serve({ unexpected: "shape" });
    await renderHarness();
    await waitFor(() => expect(global.fetch).toHaveBeenCalled());
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

// ── the popup ──────────────────────────────────────────────────────────────────────────────────────
describe("the popup", () => {
  test("a single announcement opens the modal, titled 'MyHub news'", async () => {
    serve([RELEASE]);
    await renderHarness();

    expect(await screen.findByRole("dialog")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "MyHub news" })).toBeInTheDocument();
    expect(screen.getByText("Platform update")).toBeInTheDocument();
    // The body is markdown-rendered, not dumped raw.
    expect(screen.getByText("refunds").tagName).toBe("STRONG");
  });

  test("the highest severity comes first even though it is older", async () => {
    serve([RELEASE, MAINTENANCE]);
    await renderHarness();

    await screen.findByRole("dialog");
    // MAINTENANCE is a Warning published BEFORE the Info release, and still leads.
    expect(screen.getByText("Planned maintenance")).toBeInTheDocument();
    expect(screen.queryByText("Platform update")).toBeNull();
  });

  test("dismissing POSTs the dismissal and advances to the next announcement", async () => {
    serve([RELEASE, MAINTENANCE]);
    await renderHarness();

    await screen.findByText("Planned maintenance");
    fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));

    // ...the next one takes its place, and only one modal is ever on screen.
    await screen.findByText("Platform update");
    expect(screen.queryByText("Planned maintenance")).toBeNull();
    expect(screen.getAllByRole("dialog")).toHaveLength(1);

    await waitFor(() => expect(dismissedUrls()).toHaveLength(1));
    expect(dismissedUrls()[0]).toContain(MAINTENANCE.id);

    // Dismissing the last one closes the popup for good.
    fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(dismissedUrls()).toHaveLength(2));
    expect(dismissedUrls()[1]).toContain(RELEASE.id);
  });
});

// ── the bell ───────────────────────────────────────────────────────────────────────────────────────
describe("the bell", () => {
  test("a DISMISSED announcement is still reachable — dismissal hides the popup, not the information", async () => {
    serve([RELEASE]);
    await renderHarness();

    await screen.findByText("Platform update");
    fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    // The popup is gone, but the bell still lists it — and says it was dismissed.
    fireEvent.click(bellButton());
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
    expect(screen.getByText("Platform update")).toBeInTheDocument();
    expect(screen.getByText(/dismissed/i)).toBeInTheDocument();
  });

  test("the badge counts UNDISMISSED announcements only", async () => {
    serve([RELEASE, MAINTENANCE]);
    await renderHarness();

    expect(await screen.findByTestId("announcements-badge")).toHaveTextContent("2");

    fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    await waitFor(() => expect(screen.getByTestId("announcements-badge")).toHaveTextContent("1"));

    fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    // Everything dismissed: the badge disappears entirely, but the bell itself stays, because the
    // announcements are still active and still readable.
    await waitFor(() => expect(screen.queryByTestId("announcements-badge")).toBeNull());
    expect(bellButton()).toBeInTheDocument();
  });
});

// ── the whole point of storing the window in UTC ───────────────────────────────────────────────────
describe("a Maintenance window renders in the viewer's LOCAL time", () => {
  // formatInstantLocal calls Intl.DateTimeFormat(undefined, ...), which resolves the zone from the
  // MACHINE. That made the assertions below a property of whoever ran them: they passed on a UTC+7
  // laptop and failed on the UTC CI runner, which renders the window as "22:00 UTC" (found on KAN-58;
  // it went unnoticed because KAN-56's PR merged without CI checks reporting). Pinning the zone here
  // is the point of the test — it should prove that a UTC instant is CONVERTED for the viewer, and
  // that claim is only meaningful against a known viewer zone. The locale is deliberately left to the
  // runtime, so the assertions below stay spelling-agnostic exactly as they were written.
  //
  // Swapped by plain assignment rather than jest.spyOn: react-scripts' Jest preset sets
  // `resetMocks: true`, which clears every mock's implementation before each test — a spy installed
  // in beforeAll would be stripped back to a stub returning undefined by the time the test body runs.
  // A plain `function`, NOT an arrow, because the code under test does `new Intl.DateTimeFormat(...)`
  // and arrows cannot be constructed. Both failure modes are silent here: formatInstantLocal catches
  // whatever the constructor throws and degrades to the raw ISO string, so a mistake in this stub
  // surfaces as an unrelated-looking assertion failure rather than as an error.
  const RealDateTimeFormat = Intl.DateTimeFormat;
  beforeAll(() => {
    Intl.DateTimeFormat = function (locale, options) {
      return new RealDateTimeFormat(locale, { timeZone: "Asia/Bangkok", ...options });
    };
  });
  afterAll(() => {
    Intl.DateTimeFormat = RealDateTimeFormat;
  });

  test("22:00 UTC is shown as 05:00 the next day in UTC+7, with the zone named", async () => {
    serve([MAINTENANCE]);
    await renderHarness();

    const window = await screen.findByTestId("maintenance-window");
    const text = window.textContent;

    // Converted, not echoed: the stored value is 2026-08-12 22:00Z and the viewer is on UTC+7, so the
    // window reads 05:00–07:00 and has rolled over onto the 13th. Asserted without naming a month,
    // because the runner's locale decides how the date is spelled (this machine renders "13 sie 2026").
    expect(text).toMatch(/05:00/);
    expect(text).toMatch(/07:00/);
    expect(text).toMatch(/\b13\b/);
    expect(text).not.toMatch(/\b12\b/); // the UTC day never survives the conversion
    // And the zone is spelled out — "05:00" with no zone is exactly the ambiguity that makes someone
    // miss an outage.
    expect(text).toMatch(/GMT\+7/);
    // The raw UTC times never reach the screen.
    expect(text).not.toContain("22:00");
    expect(text).not.toContain("00:00");
  });

  test("a Release announcement shows no window at all", async () => {
    serve([RELEASE]);
    await renderHarness();
    await screen.findByText("Platform update");
    expect(screen.queryByTestId("maintenance-window")).toBeNull();
  });
});

// ── the race this feature is forbidden from losing ─────────────────────────────────────────────────
describe("failure never touches the session", () => {
  test("a 401 renders nothing and does NOT trigger re-authentication", async () => {
    const fetchMock = serve([RELEASE], { status: 401 });
    await renderHarness();

    await waitFor(() => expect(fetchMock).toHaveBeenCalled());

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByRole("button", { name: /MyHub news/i })).toBeNull();
    // The bug this guards: a boot-time authenticated request that lost the credential race came back
    // 401 and tripped a full re-authorize loop. A cosmetic popup must never be able to do that.
    expect(mockRefreshTokens).not.toHaveBeenCalled();
    // ...and it must not retry, either. Counted PER ENDPOINT rather than over `fetch` as a whole: KAN-60
    // added a second boot request (/history, for the bell's list), so a bare
    // `toHaveBeenCalledTimes(1)` would now be asserting how many endpoints exist rather than the
    // property this test is about, which is that a 401 is answered with silence and not a retry.
    expect(urlsMatching(ACTIVE)).toHaveLength(1);
    expect(urlsMatching(HISTORY)).toHaveLength(1);
  });

  test("a network error is just 'no announcements'", async () => {
    global.fetch = jest.fn(() => Promise.reject(new Error("offline")));
    await renderHarness();
    await waitFor(() => expect(global.fetch).toHaveBeenCalled());
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(mockRefreshTokens).not.toHaveBeenCalled();
  });

  test("nothing is requested at all until auth has settled", async () => {
    mockAuthValue = { isAuthenticated: false, authResolved: false, refreshTokens: mockRefreshTokens };
    const fetchMock = serve([RELEASE]);
    await renderHarness();

    // authResolved is false: the credential may not be attached yet, so no request may be in flight.
    expect(fetchMock).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  test("an anonymous visitor never sees this surface", async () => {
    mockAuthValue = { isAuthenticated: false, authResolved: true, refreshTokens: mockRefreshTokens };
    const fetchMock = serve([RELEASE]);
    await renderHarness();

    expect(fetchMock).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

// ─────────────────────────────────────────────────────────────────────────────────────────────────
// KAN-60 — THE BELL LISTS /history, NOT /active.
//
// The regression this whole ticket exists to prevent: /active filters on ExpiresUtc, so as shipped in
// KAN-56 a notice vanished from the bell the moment it lapsed and could never be read again. The bell
// now reads GET /api/announcements/history — everything ever published to this reader, expired and
// dismissed included — while the POPUP and the BADGE are untouched and still read /active.
// ─────────────────────────────────────────────────────────────────────────────────────────────────

const HOUR = 3600e3;
const DAY = 24 * HOUR;
/** An ISO instant `ms` in the past, measured from the real clock the component will compare against. */
const agoIso = (ms) => new Date(Date.now() - ms).toISOString();

const EXPIRED = {
  id: "33333333-3333-3333-3333-333333333333",
  kind: "Maintenance",
  title: "February maintenance",
  bodyMarkdown: "This window has been and gone.",
  severity: "Warning",
  publishFromUtc: "2026-02-01T09:00:00Z",
  // Long past — /active would not return this row at all.
  expiresUtc: "2026-02-03T09:00:00Z",
  windowStartUtc: null,
  windowEndUtc: null,
  dismissedAtUtc: null,
};

/** Dismissed on a PREVIOUS page load, and still current. Two different things. */
const DISMISSED_ACTIVE = {
  id: "44444444-4444-4444-4444-444444444444",
  kind: "Release",
  title: "Read and closed",
  bodyMarkdown: "You closed this one, but it still applies.",
  severity: "Info",
  publishFromUtc: "2026-08-01T09:00:00Z",
  expiresUtc: "2099-01-01T00:00:00Z",
  windowStartUtc: null,
  windowEndUtc: null,
  dismissedAtUtc: "2026-08-01T10:00:00Z",
};

const page = (items, nextCursor = null) => ({ items, nextCursor });

describe("the bell reads the HISTORY", () => {
  test("an EXPIRED announcement /active never returns is still reachable — the KAN-56 regression", async () => {
    // The server has filtered it out of /active, exactly as it should: it must not pop up, and it must
    // not be counted. But it must still be READABLE, which is the entire point of this ticket.
    serveHistory({ active: [], pages: { null: page([EXPIRED]) } });
    await renderHarness();

    // No popup — nothing is current.
    await waitFor(() => expect(bellButton()).toBeInTheDocument());
    expect(screen.queryByRole("dialog")).toBeNull();

    const dialog = openBell();
    expect(within(dialog).getByText("February maintenance")).toBeInTheDocument();
    expect(within(dialog).getByText(/This window has been and gone/)).toBeInTheDocument();
  });

  test("the bell exists even when NOTHING is active — otherwise the archive is unreachable", async () => {
    serveHistory({ active: [], pages: { null: page([EXPIRED]) } });
    await renderHarness();
    // Under KAN-56 this rendered nothing at all, because the bell keyed off the active feed.
    await waitFor(() => expect(bellButton()).toBeInTheDocument());
    expect(screen.queryByTestId("announcements-badge")).toBeNull();
  });

  test("an expired row is DE-EMPHASISED, and a dismissed-but-current one is NOT", async () => {
    serveHistory({ active: [], pages: { null: page([DISMISSED_ACTIVE, EXPIRED]) } });
    await renderHarness();
    await waitFor(() => expect(bellButton()).toBeInTheDocument());

    const dialog = openBell();

    // Expired: de-emphasised and labelled as such.
    const expired = cardFor(dialog, "February maintenance");
    expect(expired).toHaveAttribute("data-expired", "true");
    expect(within(expired).getByText(/expired/i)).toBeInTheDocument();

    // Dismissed but still current: listed, labelled "dismissed", and NOT styled as expired. Dismissal
    // is not expiry — one means "you closed it", the other means "it no longer applies".
    const dismissed = cardFor(dialog, "Read and closed");
    expect(dismissed).toHaveAttribute("data-dismissed", "true");
    expect(dismissed).toHaveAttribute("data-expired", "false");
    expect(within(dismissed).getByText(/dismissed/i)).toBeInTheDocument();
    expect(within(dismissed).queryByText(/expired/i)).toBeNull();
  });

  test("history order is CHRONOLOGICAL — the server's newest-first, not the popup's severity-first", async () => {
    // /active is served Severity DESC, and the popup re-applies that. The bell must not: this is a
    // record being read backwards through time, and re-ranking an old Warning to the top would break
    // the one navigational property the reader has.
    serveHistory({ active: [], pages: { null: page([DISMISSED_ACTIVE, EXPIRED]) } });
    await renderHarness();
    await waitFor(() => expect(bellButton()).toBeInTheDocument());

    const dialog = openBell();
    const titles = within(dialog)
      .getAllByRole("heading")
      .map((h) => h.textContent)
      .filter((t) => t !== "MyHub news");
    // EXPIRED is the Warning and would lead under the popup's ordering; it is older, so it comes last.
    expect(titles).toEqual(["Read and closed", "February maintenance"]);
  });
});

describe("the badge ignores the history — it stays 'undismissed AND still active'", () => {
  test("an undismissed EXPIRED announcement does not light the badge", async () => {
    // The failure this guards: wiring the badge to the history list would leave it lit forever over a
    // notice that lapsed months ago and that nobody ever opened.
    serveHistory({ active: [RELEASE], pages: { null: page([RELEASE, EXPIRED]) } });
    await renderHarness();

    expect(await screen.findByTestId("announcements-badge")).toHaveTextContent("1");

    // ...and the expired row is nonetheless in the list.
    const dialog = openBell();
    expect(within(dialog).getByText("February maintenance")).toBeInTheDocument();
  });

  test("a row dismissed on a previous page load is listed but not counted", async () => {
    serveHistory({ active: [], pages: { null: page([DISMISSED_ACTIVE]) } });
    await renderHarness();

    await waitFor(() => expect(bellButton()).toBeInTheDocument());
    expect(screen.queryByTestId("announcements-badge")).toBeNull();
    expect(within(openBell()).getByText("Read and closed")).toBeInTheDocument();
  });
});

describe("relative timestamps — 'the note from a few hours ago'", () => {
  const ROW = (id, title, ms) => ({
    id,
    kind: "Release",
    title,
    bodyMarkdown: "body",
    severity: "Info",
    publishFromUtc: agoIso(ms),
    expiresUtc: null,
    windowStartUtc: null,
    windowEndUtc: null,
    dismissedAtUtc: null,
  });

  test("hours, days and months render as the PRIMARY timestamp, absolute on hover", async () => {
    serveHistory({
      active: [],
      pages: {
        null: page([
          ROW("a1111111-1111-1111-1111-111111111111", "Three hours", 3 * HOUR),
          ROW("b1111111-1111-1111-1111-111111111111", "Twelve days", 12 * DAY),
          ROW("c1111111-1111-1111-1111-111111111111", "Two months", 62 * DAY),
        ]),
      },
    });
    await renderHarness();
    await waitFor(() => expect(bellButton()).toBeInTheDocument());

    const dialog = openBell();
    const stamps = within(dialog).getAllByTestId("announcement-time");
    expect(stamps.map((s) => s.textContent)).toEqual(["3 hours ago", "12 days ago", "2 months ago"]);

    // The exact instant is one hover away for when the answer has to be precise — and it names its
    // timezone, because "05:00" with no zone is the ambiguity this feature exists to abolish.
    const title = stamps[0].getAttribute("title");
    expect(title).toBeTruthy();
    expect(title).not.toMatch(/ago/);
    expect(title).toMatch(/\d{4}/); // a real formatted date, not a relative phrase
  });

  test("the POPUP carries no relative timestamp — this is a bell affordance only", async () => {
    serveHistory({ active: [RELEASE], pages: { null: page([RELEASE]) } });
    await renderHarness();

    const modal = await screen.findByRole("dialog");
    expect(within(modal).queryByTestId("announcement-time")).toBeNull();
  });
});

describe("paging — 'Load older', not infinite scroll", () => {
  const OLDER = {
    id: "55555555-5555-5555-5555-555555555555",
    kind: "Release",
    title: "Something from last year",
    bodyMarkdown: "older page",
    severity: "Info",
    publishFromUtc: "2025-03-01T09:00:00Z",
    expiresUtc: null,
    windowStartUtc: null,
    windowEndUtc: null,
    dismissedAtUtc: null,
  };

  test("it requests the server's cursor, appends the page, and then disappears", async () => {
    serveHistory({
      active: [],
      pages: {
        null: page([EXPIRED], "eyJwIjoxfQ"),
        eyJwIjoxfQ: page([OLDER], null),
      },
    });
    await renderHarness();
    await waitFor(() => expect(bellButton()).toBeInTheDocument());

    const dialog = openBell();
    const older = within(dialog).getByTestId("announcements-load-older");

    await act(async () => {
      fireEvent.click(older);
    });

    // The cursor went back VERBATIM — it is opaque and this client only ever echoes it.
    expect(urlsMatching(HISTORY).some((url) => url.includes("cursor=eyJwIjoxfQ"))).toBe(true);
    // The older page is appended below the first, not swapped in.
    expect(within(bellDialog()).getByText("February maintenance")).toBeInTheDocument();
    expect(within(bellDialog()).getByText("Something from last year")).toBeInTheDocument();
    // A null cursor means there is nothing older: the affordance goes, so it can never become a button
    // to nowhere.
    expect(within(bellDialog()).queryByTestId("announcements-load-older")).toBeNull();
  });

  test("no affordance at all when the first page is already the whole list", async () => {
    serveHistory({ active: [], pages: { null: page([EXPIRED], null) } });
    await renderHarness();
    await waitFor(() => expect(bellButton()).toBeInTheDocument());
    expect(within(openBell()).queryByTestId("announcements-load-older")).toBeNull();
  });
});

describe("the empty state", () => {
  test("a plain line of copy — not an error, not a spinner left spinning", async () => {
    // The bell is on screen because something is live; the archive endpoint answered, and answered with
    // nothing. That is a sentence, not a failure.
    serveHistory({ active: [RELEASE], pages: { null: page([], null) } });
    await renderHarness();

    const dialog = openBell();
    expect(within(dialog).getByTestId("announcements-empty")).toBeInTheDocument();
    expect(within(dialog).queryByRole("progressbar")).toBeNull();
    expect(within(dialog).queryByTestId("announcements-load-older")).toBeNull();
  });

  test("nothing live AND nothing in history still renders no bell at all", async () => {
    serveHistory({ active: [], pages: { null: page([], null) } });
    const { container } = await renderHarness();
    await waitFor(() => expect(urlsMatching(HISTORY)).toHaveLength(1));
    expect(container).toBeEmptyDOMElement();
  });
});

describe("an unreachable /history degrades, it does not blank the bell", () => {
  test("a live announcement is still listed when the archive endpoint fails", async () => {
    // The SPA and the API deploy independently, so an SPA can be in front of an API that has never
    // heard of /history. Losing the archive is a degradation; losing the notice that is live right now
    // would be a bug.
    global.fetch = jest.fn((url) => {
      if (ACTIVE.test(url)) return Promise.resolve({ ok: true, status: 200, json: async () => [RELEASE] });
      if (HISTORY.test(url)) return Promise.resolve({ ok: false, status: 404, json: async () => null });
      if (DISMISS.test(url)) return Promise.resolve({ ok: true, status: 204, json: async () => null });
      throw new Error(`unexpected fetch: ${url}`);
    });
    await renderHarness();

    expect(await screen.findByTestId("announcements-badge")).toHaveTextContent("1");
    expect(within(openBell()).getByText("Platform update")).toBeInTheDocument();
    // ...and it must not have logged anybody out or retried on the way.
    expect(mockRefreshTokens).not.toHaveBeenCalled();
    expect(urlsMatching(HISTORY)).toHaveLength(1);
  });
});

// ── KAN-93: the body renders the same, and correctly, in BOTH surfaces ─────────────────────────────
// The popup (KAN-56) and the bell list (KAN-60) both render the body through AnnouncementCard, so one
// renderer serves both. That is an invariant worth PINNING rather than assuming: the unit tests in
// markdown.test.js prove the parser, and these two prove each surface actually reaches it.
describe("a hard-wrapped body renders unbroken in both the popup and the bell (KAN-93)", () => {
  const WRAPPED = {
    ...RELEASE,
    title: "Cooling-off options",
    bodyMarkdown: [
      "- **No cooling-off** — the default, and the right answer if you do not sell into the EU. Buyers get",
      "access immediately and there is no refund window.",
      "- **14-day cooling-off** — required if you sell to EU consumers, where buyers get a refund",
      "window before access begins.",
      "",
      "There is a small live indicator that will tie up the encoder and",
      "quietly stall everything queued behind it.",
    ].join("\n"),
  };

  /** The assertions the prod screenshot failed: two whole bullets, one flowing paragraph, no stray <br>. */
  const expectUnbroken = (scope) => {
    const items = scope.querySelectorAll("li");
    expect(items).toHaveLength(2);
    expect(items[0].textContent).toBe(
      "No cooling-off — the default, and the right answer if you do not sell into the EU. " +
        "Buyers get access immediately and there is no refund window."
    );
    expect(scope.querySelectorAll("ul")).toHaveLength(1);
    expect(scope.querySelectorAll("br")).toHaveLength(0);
    expect(
      [...scope.querySelectorAll("p")].map((p) => p.textContent)
    ).toContain(
      "There is a small live indicator that will tie up the encoder and quietly stall everything queued behind it."
    );
  };

  test("the popup modal", async () => {
    serve([WRAPPED]);
    await renderHarness();
    expect(await screen.findByText("Cooling-off options")).toBeInTheDocument();
    expectUnbroken(cardFor(document.body, "Cooling-off options"));
  });

  test("the bell history list", async () => {
    serveHistory({ active: [], pages: { null: page([WRAPPED], null) } });
    await renderHarness();
    await waitFor(() => expect(bellButton()).toBeInTheDocument());
    expectUnbroken(cardFor(openBell(), "Cooling-off options"));
  });
});

// ─────────────────────────────────────────────────────────────────────────────────────────────────
// KAN-95 — THE READER ASKS FOR THE LANGUAGE THE SPA IS IN.
//
// The server stores Title and BodyMarkdown per language and resolves ONE of them against `?lang=`
// before the row leaves (KAN-94), so everything downstream of the fetch still sees a plain string. The
// two properties worth pinning are that the parameter is sent at all, and that flipping the switcher
// RE-FETCHES — without it the already-fetched rows sit in the old language until a full reload, which
// is the bug this ticket exists to prevent.
// ─────────────────────────────────────────────────────────────────────────────────────────────────

const BY_LANGUAGE = {
  en: {
    ...RELEASE,
    title: "Platform update",
    bodyMarkdown: "We shipped **refunds**.",
  },
  pl: {
    ...RELEASE,
    title: "Aktualizacja platformy",
    bodyMarkdown: "Wdrożyliśmy **zwroty**.",
  },
};

/** Both feeds answer in whatever language the request asked for — the server's job, stubbed. */
const serveLocalized = () => {
  global.fetch = jest.fn((url) => {
    const row = BY_LANGUAGE[langOf(url)] ?? BY_LANGUAGE.en;
    if (ACTIVE.test(url)) return Promise.resolve({ ok: true, status: 200, json: async () => [row] });
    if (HISTORY.test(url)) {
      return Promise.resolve({ ok: true, status: 200, json: async () => page([row], null) });
    }
    if (DISMISS.test(url)) return Promise.resolve({ ok: true, status: 204, json: async () => null });
    throw new Error(`unexpected fetch: ${url}`);
  });
  return global.fetch;
};

describe("the announcements are requested in the SPA's language (KAN-95)", () => {
  test("the popup, the bell and the badge all read one feed, and it carries ?lang=", async () => {
    serveLocalized();
    await renderHarness();
    await screen.findByText("Platform update");

    // Both reads, not just the popup's: the bell's list is resolved server-side too.
    expect(urlsMatching(ACTIVE).map(langOf)).toEqual(["en"]);
    expect(urlsMatching(HISTORY).map(langOf)).toEqual(["en"]);
  });

  test("flipping PL|EN re-fetches and renders the other language's text", async () => {
    serveLocalized();
    await renderHarness();
    await screen.findByText("Platform update");

    await act(async () => {
      await i18n.changeLanguage("pl");
    });

    // The point of the ticket: the text on screen CHANGED, rather than staying English until a reload.
    await screen.findByText("Aktualizacja platformy");
    expect(screen.queryByText("Platform update")).toBeNull();
    // ...and it changed because a new request went out asking for Polish, not because anything was
    // translated client-side.
    expect(urlsMatching(ACTIVE).map(langOf)).toEqual(["en", "pl"]);
    expect(urlsMatching(HISTORY).map(langOf)).toEqual(["en", "pl"]);
  });

  test("the bell list follows the switch too, and 'Load older' keeps asking in that language", async () => {
    const OLDER_PL = { ...BY_LANGUAGE.pl, id: "66666666-6666-6666-6666-666666666666", title: "Starszy wpis" };
    global.fetch = jest.fn((url) => {
      const lang = langOf(url);
      if (ACTIVE.test(url)) return Promise.resolve({ ok: true, status: 200, json: async () => [] });
      if (HISTORY.test(url)) {
        const cursor = new URL(String(url)).searchParams.get("cursor");
        const row = cursor ? OLDER_PL : (BY_LANGUAGE[lang] ?? BY_LANGUAGE.en);
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => page([row], cursor ? null : "eyJwIjoxfQ"),
        });
      }
      throw new Error(`unexpected fetch: ${url}`);
    });

    await renderHarness();
    await waitFor(() => expect(bellButton()).toBeInTheDocument());
    expect(within(openBell()).getByText("Platform update")).toBeInTheDocument();

    await act(async () => {
      await i18n.changeLanguage("pl");
    });
    await within(bellDialog()).findByText("Aktualizacja platformy");

    // Paging is unchanged (KAN-60): same opaque cursor, echoed back verbatim — it just also carries the
    // language now, so page two cannot arrive in the language page one was left behind in.
    await act(async () => {
      fireEvent.click(within(bellDialog()).getByTestId("announcements-load-older"));
    });
    const paged = urlsMatching(HISTORY).filter((url) => url.includes("cursor=eyJwIjoxfQ"));
    expect(paged).toHaveLength(1);
    expect(langOf(paged[0])).toBe("pl");
    expect(within(bellDialog()).getByText("Starszy wpis")).toBeInTheDocument();
  });

  test("a 401 after a language switch is STILL just 'no announcements' — the KAN-56 guard holds", async () => {
    // The re-fetch runs through the same code path as the boot fetch, so it inherits the same rule:
    // a 401 means an empty feed, never a refresh and never a navigation. Asserted after a SWITCH
    // specifically, because that is the new way into this path.
    global.fetch = jest.fn((url) => {
      if (langOf(url) === "pl") return Promise.resolve({ ok: false, status: 401, json: async () => null });
      const row = BY_LANGUAGE.en;
      if (ACTIVE.test(url)) return Promise.resolve({ ok: true, status: 200, json: async () => [row] });
      if (HISTORY.test(url)) return Promise.resolve({ ok: true, status: 200, json: async () => page([row], null) });
      throw new Error(`unexpected fetch: ${url}`);
    });

    await renderHarness();
    await screen.findByText("Platform update");

    await act(async () => {
      await i18n.changeLanguage("pl");
    });

    await waitFor(() => expect(urlsMatching(ACTIVE)).toHaveLength(2));
    expect(mockRefreshTokens).not.toHaveBeenCalled();
    // No retry either — one request per endpoint per language, and the previous rows simply stand.
    expect(urlsMatching(ACTIVE).map(langOf)).toEqual(["en", "pl"]);
    expect(urlsMatching(HISTORY).map(langOf)).toEqual(["en", "pl"]);
  });

  test("a region-tagged language is narrowed to the ISO 639-1 code the API accepts", async () => {
    // LanguagePolicy validates `^[a-z]{2}$` and falls back to the instance default for anything else,
    // so sending "en-GB" would silently serve the default language to someone who asked for English.
    serveLocalized();
    await renderHarness();
    await act(async () => {
      await i18n.changeLanguage("pl-PL");
    });

    await waitFor(() => expect(urlsMatching(ACTIVE)).toHaveLength(2));
    expect(urlsMatching(ACTIVE).map(langOf)).toEqual(["en", "pl"]);
  });
});
