import {
  ANNOUNCEMENT_KIND,
  ANNOUNCEMENT_SEVERITY,
  ANNOUNCEMENT_SOURCE,
  blankLocalizedText,
  formatInstantLocal,
  localizedDraft,
  missingTranslations,
  normalizeAdminAnnouncement,
  normalizeAdminAnnouncements,
  normalizeLocalizedText,
  resolveLocalizedText,
  formatRelativeTime,
  inputValueToUtcIso,
  isDismissed,
  isExpired,
  isMaintenance,
  isWarning,
  maintenanceWindowLabel,
  normalizeAnnouncement,
  normalizeAnnouncements,
  normalizeHistoryPage,
  parseUtcInstant,
  severityRank,
  sortAnnouncements,
  undismissedCount,
  utcIsoToInputValue,
} from "./announcements";

// The announcement contract, mirrored client-side. The two things that have actually broken in this
// codebase before are pinned hardest here: enum wire format (KAN-43) and UTC handling.

// ─────────────────────────────────────────────────────────────────────────────────────────────────
// ENUMS ARE NAMES, NEVER ORDINALS.
//
// KAN-43 shipped a completely dead admin toggle by comparing across this exact mismatch, and it failed
// SILENTLY — the control rendered, it just never matched. These tests exist to fail loudly if anyone
// reintroduces an ordinal comparison. Every announcement enum is serialised by NAME by a type-level
// [JsonConverter] on the DTO; there is no global JsonStringEnumConverter, and there must not be one.
// ─────────────────────────────────────────────────────────────────────────────────────────────────
describe("enum wire format — names, never ordinals", () => {
  test("the severity comparison matches the NAME", () => {
    expect(isWarning({ severity: "Warning" })).toBe(true);
    expect(isWarning({ severity: "Info" })).toBe(false);
  });

  test("an ORDINAL severity is NOT accepted as Warning — this is the KAN-43 failure mode", () => {
    // 1 is Warning's ordinal server-side. If anyone ever compares against numbers, this passes as
    // Warning and the guard is gone.
    expect(isWarning({ severity: 1 })).toBe(false);
    expect(isWarning({ severity: 0 })).toBe(false);
    expect(severityRank(1)).toBe(0); // an ordinal ranks as the quiet default, not as Warning
    expect(severityRank("Warning")).toBe(1);
  });

  test("an ORDINAL kind is NOT accepted as Maintenance", () => {
    expect(isMaintenance({ kind: "Maintenance" })).toBe(true);
    expect(isMaintenance({ kind: 1 })).toBe(false); // Maintenance's ordinal
  });

  test("normalization refuses numeric enum values outright and falls back to the quiet default", () => {
    const fromOrdinals = normalizeAnnouncement({
      id: "a", title: "t", bodyMarkdown: "b", kind: 1, severity: 1, audience: 2, source: 0,
    });
    expect(fromOrdinals.kind).toBe(ANNOUNCEMENT_KIND.Release);
    expect(fromOrdinals.severity).toBe(ANNOUNCEMENT_SEVERITY.Info);
    // Source falls back to Admin, i.e. the slug is NOT frozen — a numeric source must never be read
    // as Seeded, which would silently make a field read-only for the wrong row.
    expect(fromOrdinals.source).toBe(ANNOUNCEMENT_SOURCE.Admin);
  });

  test("the name values themselves match the server's members exactly", () => {
    expect(Object.values(ANNOUNCEMENT_KIND)).toEqual(["Release", "Maintenance"]);
    expect(Object.values(ANNOUNCEMENT_SEVERITY)).toEqual(["Info", "Warning"]);
    expect(Object.values(ANNOUNCEMENT_SOURCE)).toEqual(["Seeded", "Admin"]);
  });
});

describe("normalization", () => {
  test("a non-array body reads as an empty feed rather than throwing", () => {
    expect(normalizeAnnouncements(null)).toEqual([]);
    expect(normalizeAnnouncements({ error: "nope" })).toEqual([]);
    expect(normalizeAnnouncements([])).toEqual([]);
  });

  test("rows without a usable id are dropped (the id is what dismiss posts back)", () => {
    expect(normalizeAnnouncements([{ title: "no id" }, { id: "", title: "blank" }])).toEqual([]);
  });

  test("unknown enum NAMES also fall back rather than rendering blank", () => {
    const a = normalizeAnnouncement({ id: "x", kind: "Hologram", severity: "Catastrophe" });
    expect(a.kind).toBe(ANNOUNCEMENT_KIND.Release);
    expect(a.severity).toBe(ANNOUNCEMENT_SEVERITY.Info);
  });
});

describe("ordering — Warning above Info, then newest first", () => {
  const rows = [
    { id: "old-info", severity: "Info", publishFromUtc: "2026-01-01T00:00:00Z" },
    { id: "new-info", severity: "Info", publishFromUtc: "2026-06-01T00:00:00Z" },
    { id: "old-warn", severity: "Warning", publishFromUtc: "2025-01-01T00:00:00Z" },
  ];

  test("a Warning outranks a newer Info", () => {
    expect(sortAnnouncements(rows).map((r) => r.id)).toEqual(["old-warn", "new-info", "old-info"]);
  });

  test("within one severity, newest publish date wins", () => {
    const infos = rows.filter((r) => r.severity === "Info");
    expect(sortAnnouncements(infos).map((r) => r.id)).toEqual(["new-info", "old-info"]);
  });

  test("sorting does not mutate the input", () => {
    const input = [...rows];
    sortAnnouncements(input);
    expect(input.map((r) => r.id)).toEqual(["old-info", "new-info", "old-warn"]);
  });
});

describe("badge count — undismissed only", () => {
  const rows = [{ id: "a" }, { id: "b" }, { id: "c" }];

  test("counts everything when nothing is dismissed", () => {
    expect(undismissedCount(rows, new Set())).toBe(3);
  });

  test("a dismissed row stops being counted (but is still in the list)", () => {
    expect(undismissedCount(rows, new Set(["b"]))).toBe(2);
    expect(undismissedCount(rows, ["a", "b", "c"])).toBe(0);
  });
});

// ─────────────────────────────────────────────────────────────────────────────────────────────────
// UTC HANDLING. The admin authors ONE window in UTC and every viewer reads it in their own zone; if
// the parse is wrong, every maintenance notice is silently off by the viewer's offset.
// ─────────────────────────────────────────────────────────────────────────────────────────────────
describe("UTC parsing", () => {
  const instant = Date.UTC(2026, 7, 12, 22, 0, 0); // 2026-08-12 22:00 UTC

  test("an explicit Z is honoured", () => {
    expect(parseUtcInstant("2026-08-12T22:00:00Z").getTime()).toBe(instant);
  });

  test("an OFFSET-LESS value is read as UTC, not as local time", () => {
    // The trap: `new Date("2026-08-12T22:00:00")` is parsed by JS as LOCAL time, which would shift the
    // window by the viewer's offset on any machine that is not on UTC.
    expect(parseUtcInstant("2026-08-12T22:00:00").getTime()).toBe(instant);
  });

  test("an explicit non-Z offset is honoured as written", () => {
    expect(parseUtcInstant("2026-08-13T05:00:00+07:00").getTime()).toBe(instant);
  });

  test("junk and blanks are null, never an Invalid Date leaking into the UI", () => {
    for (const bad of [null, undefined, "", "   ", "not a date", 42, {}]) {
      expect(parseUtcInstant(bad)).toBeNull();
    }
  });
});

describe("admin panel datetime fields are UTC in both directions", () => {
  test("an instant becomes the UTC wall-clock the input displays", () => {
    expect(utcIsoToInputValue("2026-08-12T22:00:00Z")).toBe("2026-08-12T22:00");
  });

  test("what the admin typed is read back as UTC, not as their local zone", () => {
    expect(inputValueToUtcIso("2026-08-12T22:00")).toBe("2026-08-12T22:00:00.000Z");
  });

  test("round-trips without drifting", () => {
    const iso = "2026-12-31T23:30:00Z";
    expect(inputValueToUtcIso(utcIsoToInputValue(iso))).toBe("2026-12-31T23:30:00.000Z");
  });

  test("blank means unset in both directions", () => {
    expect(utcIsoToInputValue(null)).toBe("");
    expect(utcIsoToInputValue("")).toBe("");
    expect(inputValueToUtcIso("")).toBeNull();
    expect(inputValueToUtcIso("   ")).toBeNull();
  });
});

describe("maintenance window label", () => {
  test("both ends render, joined", () => {
    const label = maintenanceWindowLabel({
      windowStartUtc: "2026-08-12T22:00:00Z",
      windowEndUtc: "2026-08-13T00:00:00Z",
    });
    expect(label).toContain("—");
    expect(label.split("—")).toHaveLength(2);
  });

  test("half a window is still shown rather than suppressed", () => {
    expect(maintenanceWindowLabel({ windowStartUtc: "2026-08-12T22:00:00Z" })).toBeTruthy();
    expect(maintenanceWindowLabel({ windowEndUtc: "2026-08-12T22:00:00Z" })).toBeTruthy();
  });

  test("no window at all -> null, so the component renders nothing", () => {
    expect(maintenanceWindowLabel({})).toBeNull();
    expect(maintenanceWindowLabel(null)).toBeNull();
  });

  test("the formatted instant names its timezone — '02:00' with no zone is the ambiguity to avoid", () => {
    expect(formatInstantLocal("2026-08-12T22:00:00Z")).toMatch(/[A-Z]{2,}/);
  });
});

// ─────────────────────────────────────────────────────────────────────────────────────────────────
// KAN-60 — HISTORY: "what have I been sent?", which is a different question from /active's "should
// this pop up?". No expiry filter, dismissed rows kept, paged with an opaque cursor.
// ─────────────────────────────────────────────────────────────────────────────────────────────────

describe("history page normalization", () => {
  const ROW = {
    id: "11111111-1111-1111-1111-111111111111",
    kind: "Release",
    title: "Platform update",
    bodyMarkdown: "body",
    severity: "Info",
    publishFromUtc: "2026-05-01T10:00:00Z",
    expiresUtc: "2026-05-08T10:00:00Z",
    dismissedAtUtc: "2026-05-02T09:00:00Z",
  };

  test("the dismissal instant survives — /active drops those rows, history keeps them and says when", () => {
    const { items } = normalizeHistoryPage({ items: [ROW], nextCursor: "b64" });
    expect(items).toHaveLength(1);
    expect(items[0].dismissedAtUtc).toBe("2026-05-02T09:00:00Z");
    // ...and the expiry is carried through rather than used to filter, which is the whole point.
    expect(items[0].expiresUtc).toBe("2026-05-08T10:00:00Z");
  });

  test("the cursor is echoed verbatim — it is opaque and must never be parsed or rebuilt here", () => {
    expect(normalizeHistoryPage({ items: [], nextCursor: "eyJwIjoxfQ" }).nextCursor).toBe("eyJwIjoxfQ");
  });

  test("anything that is not a usable cursor reads as 'no more pages', so the affordance disappears", () => {
    // The safe direction: a bogus cursor posted back is a 400 from the server (`invalid-cursor`) and a
    // "Load older" button that can never finish.
    expect(normalizeHistoryPage({ items: [], nextCursor: null }).nextCursor).toBeNull();
    expect(normalizeHistoryPage({ items: [], nextCursor: "" }).nextCursor).toBeNull();
    expect(normalizeHistoryPage({ items: [], nextCursor: 7 }).nextCursor).toBeNull();
    expect(normalizeHistoryPage({ items: [] }).nextCursor).toBeNull();
  });

  test("junk bodies read as an empty page rather than throwing", () => {
    expect(normalizeHistoryPage(null)).toEqual({ items: [], nextCursor: null });
    expect(normalizeHistoryPage("nope")).toEqual({ items: [], nextCursor: null });
    expect(normalizeHistoryPage({ items: "nope" })).toEqual({ items: [], nextCursor: null });
    // Rows without a usable id are dropped, same rule as /active — the id is what dismiss posts back.
    expect(normalizeHistoryPage({ items: [{ title: "no id" }] }).items).toEqual([]);
  });

  test("a bare ARRAY is read as one complete page, not as nothing", () => {
    // Not the documented shape; it is what an API deployed behind this SPA would return. Degrading to
    // "here is everything, no more pages" beats degrading to an empty bell.
    const page = normalizeHistoryPage([ROW]);
    expect(page.items).toHaveLength(1);
    expect(page.nextCursor).toBeNull();
  });

  test("enum names, not ordinals — the KAN-43 rule applies to history rows too", () => {
    const { items } = normalizeHistoryPage({ items: [{ ...ROW, severity: 1, kind: 1 }] });
    expect(items[0].severity).toBe(ANNOUNCEMENT_SEVERITY.Info);
    expect(items[0].kind).toBe(ANNOUNCEMENT_KIND.Release);
  });
});

describe("expiry — the thing the history list must NOT hide", () => {
  const NOW = new Date("2026-08-09T12:00:00Z");

  test("a lapsed ExpiresUtc is expired; a future one is not", () => {
    expect(isExpired({ expiresUtc: "2026-08-09T11:59:59Z" }, NOW)).toBe(true);
    expect(isExpired({ expiresUtc: "2026-08-09T12:00:01Z" }, NOW)).toBe(false);
  });

  test("the boundary matches the server's /active predicate exactly (ExpiresUtc > now stays active)", () => {
    // The server keeps a row active while ExpiresUtc > now, so ExpiresUtc == now is already expired.
    expect(isExpired({ expiresUtc: "2026-08-09T12:00:00Z" }, NOW)).toBe(true);
  });

  test("no expiry at all is evergreen, never expired", () => {
    expect(isExpired({ expiresUtc: null }, NOW)).toBe(false);
    expect(isExpired({}, NOW)).toBe(false);
    expect(isExpired(null, NOW)).toBe(false);
  });

  test("an UNREADABLE expiry is treated as evergreen, not as expired", () => {
    // De-emphasising a notice because we could not read its date is worse than showing it in full.
    expect(isExpired({ expiresUtc: "not a date" }, NOW)).toBe(false);
  });

  test("an offset-less expiry is read as UTC, so it cannot expire early or late by the viewer's offset", () => {
    expect(isExpired({ expiresUtc: "2026-08-09T11:00:00" }, NOW)).toBe(true);
    expect(isExpired({ expiresUtc: "2026-08-09T13:00:00" }, NOW)).toBe(false);
  });
});

describe("dismissal — server-side (a previous page load) or local (this one)", () => {
  test("dismissedAtUtc from the server counts", () => {
    expect(isDismissed({ id: "a", dismissedAtUtc: "2026-05-02T09:00:00Z" }, new Set())).toBe(true);
  });

  test("a dismissal made during THIS page load counts, before the server has echoed it back", () => {
    expect(isDismissed({ id: "a", dismissedAtUtc: null }, new Set(["a"]))).toBe(true);
    expect(isDismissed({ id: "a", dismissedAtUtc: null }, new Set(["b"]))).toBe(false);
  });

  test("expiry and dismissal are independent — a row can be one, the other, both or neither", () => {
    const expiredNeverDismissed = { id: "a", dismissedAtUtc: null, expiresUtc: "2020-01-01T00:00:00Z" };
    expect(isDismissed(expiredNeverDismissed, new Set())).toBe(false);
    expect(isExpired(expiredNeverDismissed)).toBe(true);
  });
});

describe("relative time — the actual user request: 'the note from a few hours ago'", () => {
  const NOW = new Date("2026-08-09T12:00:00Z");
  const ago = (ms) => new Date(NOW.getTime() - ms).toISOString();
  const HOUR = 3600e3;
  const DAY = 24 * HOUR;

  test("hours, days and months all read the way a person would say them", () => {
    expect(formatRelativeTime(ago(3 * HOUR), NOW)).toBe("3 hours ago");
    expect(formatRelativeTime(ago(12 * DAY), NOW)).toBe("12 days ago");
    expect(formatRelativeTime(ago(62 * DAY), NOW)).toBe("2 months ago");
  });

  test("the reference instant is INJECTED, so these assertions are not a property of the wall clock", () => {
    // KAN-58 had to fix exactly this class of test in the maintenance-window block: an assertion that
    // silently depends on when or where it runs is not an assertion.
    const other = new Date("2027-01-01T00:00:00Z");
    expect(formatRelativeTime(ago(3 * HOUR), other)).not.toBe("3 hours ago");
  });

  test("an offset-less publish date is read as UTC, not as the viewer's local time", () => {
    // Otherwise every relative timestamp would drift by the reader's offset — "3 hours ago" in Bangkok
    // and "10 hours ago" in Warsaw for the same row.
    expect(formatRelativeTime("2026-08-09T09:00:00", NOW)).toBe("3 hours ago");
  });

  test("no readable instant -> null, so the component renders nothing rather than 'Invalid date'", () => {
    expect(formatRelativeTime(null, NOW)).toBeNull();
    expect(formatRelativeTime("", NOW)).toBeNull();
    expect(formatRelativeTime("junk", NOW)).toBeNull();
  });
});

// ─────────────────────────────────────────────────────────────────────────────────────────────────
// LOCALIZED TEXT (KAN-94/KAN-95).
//
// Two shapes on one contract: the READER routes send a plain string the server already resolved, the
// ADMIN routes send the whole per-language map. The rules below are the client half of
// DTOs/Localization/LocalizedText.cs, and they have to agree with it on one question in particular —
// what counts as "missing" — because that is what the save button and the server's 400 both key off.
// ─────────────────────────────────────────────────────────────────────────────────────────────────

describe("a per-language map is cleaned the same way the server cleans it", () => {
  test("keys are lowercased to bare ISO 639-1 and blank values are DROPPED, not kept as empty", () => {
    // An empty string would satisfy a naive presence check forever — LocalizedText.Normalized() drops
    // it for exactly that reason, and "never invent a translation" has to hold on both sides.
    expect(normalizeLocalizedText({ EN: "Hello", pl: "   ", de: "" })).toEqual({ en: "Hello" });
  });

  test("a region-tagged key is narrowed, so 'en-GB' and 'en' are not two languages", () => {
    expect(normalizeLocalizedText({ "en-GB": "Colour" })).toEqual({ en: "Colour" });
  });

  test("anything that is not a map reads as 'nothing authored'", () => {
    for (const raw of [null, undefined, 42, [], ["en"], true]) {
      expect(normalizeLocalizedText(raw)).toEqual({});
    }
  });

  test("a PLAIN STRING is filed under the default language — the deploy-skew case, not an error", () => {
    // An API older than this SPA on the admin route. Reading it as untranslated English lets the editor
    // show the text and ask for the Polish; blanking it would lose an announcement that has a body.
    expect(normalizeLocalizedText("Legacy title")).toEqual({ en: "Legacy title" });
    expect(normalizeLocalizedText("   ")).toEqual({});
  });

  test("leading whitespace is preserved — markdown indentation is content, not a paste artefact", () => {
    expect(normalizeLocalizedText({ en: "  indented" })).toEqual({ en: "  indented" });
  });
});

describe("resolving one language NEVER fails", () => {
  const BOTH = { en: "Maintenance tonight", pl: "Prace serwisowe dzisiaj" };

  test("the requested language wins", () => {
    expect(resolveLocalizedText(BOTH, "pl")).toBe("Prace serwisowe dzisiaj");
    expect(resolveLocalizedText(BOTH, "en")).toBe("Maintenance tonight");
  });

  test("an unauthored language falls back to the default rather than rendering an empty modal", () => {
    // Deliberately NOT the public-pages rule, where a missing language 404s. An announcement popup is
    // transient and authenticated: an English notice beats a blank dialog. Do not "fix" this.
    expect(resolveLocalizedText({ en: "Only English" }, "pl")).toBe("Only English");
  });

  test("with neither the requested language nor the default, ANY language with text is used", () => {
    // Reachable through a hand-edited jsonb row. Ordered by code so the choice is stable across calls.
    expect(resolveLocalizedText({ pl: "Tylko po polsku" }, "de", "fr")).toBe("Tylko po polsku");
    expect(resolveLocalizedText({ pl: "b", de: "a" }, "fr", "fr")).toBe("a");
  });

  test("nothing authored at all resolves to the empty string, never undefined", () => {
    expect(resolveLocalizedText({}, "pl")).toBe("");
    expect(resolveLocalizedText(null, "pl")).toBe("");
  });
});

describe("the reader's rows stay PLAIN STRINGS", () => {
  test("/active's already-resolved title passes through untouched", () => {
    const row = normalizeAnnouncement({ id: "a", title: "Resolved", bodyMarkdown: "Body" });
    expect(row.title).toBe("Resolved");
    expect(row.bodyMarkdown).toBe("Body");
  });

  test("a MAP arriving on the reader route is resolved rather than rendered as [object Object]", () => {
    // The reverse deploy skew: an API that has not learned to resolve ?lang= yet. The server's own
    // never-fail philosophy applies — a degradation, not a blank popup.
    const row = normalizeAnnouncement({
      id: "a", title: { en: "English", pl: "Polski" }, bodyMarkdown: { pl: "Tresc" },
    });
    expect(row.title).toBe("English");
    expect(row.bodyMarkdown).toBe("Tresc"); // no English authored — falls through to what exists
    expect(typeof row.title).toBe("string");
  });
});

describe("the ADMIN rows keep the whole map, because the editor writes every language", () => {
  const RAW = {
    id: "a", slug: "s", kind: "Maintenance", severity: "Warning", audience: "Everyone", source: "Seeded",
    title: { en: "Title", pl: "Tytul" },
    bodyMarkdown: { en: "Body", pl: "Tresc" },
    publishFromUtc: "2026-08-10T09:00:00Z",
  };

  test("title and bodyMarkdown come back as maps, not as one resolved string", () => {
    const row = normalizeAdminAnnouncement(RAW);
    expect(row.title).toEqual({ en: "Title", pl: "Tytul" });
    expect(row.bodyMarkdown).toEqual({ en: "Body", pl: "Tresc" });
  });

  test("everything else is normalized exactly as the reader's row is — enums still by NAME", () => {
    const row = normalizeAdminAnnouncement({ ...RAW, severity: 1, kind: 0 });
    expect(row.severity).toBe(ANNOUNCEMENT_SEVERITY.Info); // an ordinal is unrecognised, per KAN-43
    expect(row.kind).toBe(ANNOUNCEMENT_KIND.Release);
    expect(normalizeAdminAnnouncement(RAW).source).toBe(ANNOUNCEMENT_SOURCE.Seeded);
    expect(normalizeAdminAnnouncement(RAW).slug).toBe("s");
  });

  test("a row with no id is dropped, and a non-array body is 'no rows'", () => {
    expect(normalizeAdminAnnouncement({ title: { en: "x" } })).toBeNull();
    expect(normalizeAdminAnnouncements([RAW, { nope: true }])).toHaveLength(1);
    expect(normalizeAdminAnnouncements(null)).toEqual([]);
  });
});

describe("what counts as a MISSING translation — the rule the save button keys off", () => {
  const FULL = { title: { pl: "T", en: "T" }, bodyMarkdown: { pl: "B", en: "B" } };

  test("a complete draft has nothing missing", () => {
    expect(missingTranslations(FULL)).toEqual([]);
  });

  test("one blank language of one field is reported as that exact (field, language) pair", () => {
    expect(missingTranslations({ ...FULL, title: { en: "T", pl: "   " } })).toEqual([
      { field: "title", language: "pl" },
    ]);
  });

  test("whitespace is not a translation — the server drops it, so the button must not accept it", () => {
    expect(missingTranslations({ title: { pl: "\n", en: "T" }, bodyMarkdown: { pl: "B", en: "B" } }))
      .toEqual([{ field: "title", language: "pl" }]);
  });

  test("an entirely empty draft names every pair, so the form can say what it is waiting for", () => {
    // Stricter than the server's FindMissing, which defers an all-empty field to its own
    // title-required code. Here there is no second check to defer to: the button is enabled or it is not.
    expect(missingTranslations({ title: {}, bodyMarkdown: {} })).toEqual([
      { field: "title", language: "pl" },
      { field: "title", language: "en" },
      { field: "bodyMarkdown", language: "pl" },
      { field: "bodyMarkdown", language: "en" },
    ]);
    expect(missingTranslations(null)).toHaveLength(4);
  });
});

describe("the editor's draft shape", () => {
  test("a blank draft has one empty box per language, not one field that is half a requirement", () => {
    expect(blankLocalizedText()).toEqual({ pl: "", en: "" });
  });

  test("an existing row is WIDENED — a language it was never authored in opens as an empty box", () => {
    expect(localizedDraft({ en: "Only English" })).toEqual({ pl: "", en: "Only English" });
  });

  test("widening preserves what is there and invents nothing", () => {
    expect(localizedDraft({ en: "E", pl: "P" })).toEqual({ en: "E", pl: "P" });
    expect(localizedDraft(null)).toEqual({ pl: "", en: "" });
  });
});
