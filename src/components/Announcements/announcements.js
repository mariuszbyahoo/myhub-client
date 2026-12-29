import moment from "moment";
import { DEFAULT_LANGUAGE, SUPPORTED_LANGUAGES, normalizeLanguage } from "../Helpers/language";

// ─────────────────────────────────────────────────────────────────────────────────────────────────
// THE CLIENT-SIDE MIRROR OF THE ANNOUNCEMENTS CONTRACT (backend: KAN-55 — GET /api/announcements/active,
// POST /api/announcements/{id}/dismiss, and the admin CRUD under /api/admin/announcements; KAN-59 —
// GET /api/announcements/history).
//
// Everything here is PURE, so the rules that decide what the "MyHub news" popup shows — and, more
// importantly, the timezone arithmetic on a maintenance window — are unit-testable without rendering.
//
// WIRE FORMAT: the four announcement enums are serialised by NAME. Each one carries a type-level
// [JsonConverter(typeof(JsonStringEnumConverter<T>))] server-side (DTOs/Announcements/*.cs); there is NO
// global JsonStringEnumConverter on AddControllers(), and SettingsEnumWireFormatTests deliberately fails
// if anyone adds one. So: compare against NAMES, never ordinals. KAN-43 shipped a completely dead admin
// toggle by comparing against the other side of exactly this mismatch, and the failure was silent —
// the control rendered, it just never matched. coerceEnum() below therefore treats a NUMBER as
// unrecognised rather than as an index into the values: an ordinal arriving here is a contract
// regression, and falling back to the safe default surfaces it as "shows as Info" instead of quietly
// half-working.
// ─────────────────────────────────────────────────────────────────────────────────────────────────

// TWO TEXT SHAPES, AND WHICH ROUTE SPEAKS WHICH (KAN-94/KAN-95). Title and BodyMarkdown are stored
// per-language server-side, but only the ADMIN routes return that map. The reader routes — /active and
// /history — resolve ONE language against `?lang=` and send a PLAIN STRING, so the popup never has to
// know the map exists. That split is deliberate on the backend (ActiveAnnouncementDto carries a string,
// AnnouncementDto carries a LocalizedText) and this file keeps it: `normalizeAnnouncement` produces
// strings, `normalizeAdminAnnouncement` produces maps, and neither guesses which it was handed.
// ─────────────────────────────────────────────────────────────────────────────────────────────────

/** What the announcement is about. Drives presentation only — no behaviour keys off it. */
export const ANNOUNCEMENT_KIND = Object.freeze({
  Release: "Release",
  Maintenance: "Maintenance",
});

/**
 * How loudly the popup presents it. The ORDER is load-bearing: /active is served Severity DESC, and the
 * bell re-sorts the same way, so Warning must always rank above Info.
 */
export const ANNOUNCEMENT_SEVERITY = Object.freeze({
  Info: "Info",
  Warning: "Warning",
});

/** Who a row is addressed to. Enforced server-side; the admin panel only chooses it. */
export const ANNOUNCEMENT_AUDIENCE = Object.freeze({
  Everyone: "Everyone",
  Subscribers: "Subscribers",
  AdminOnly: "AdminOnly",
});

/**
 * Provenance, not a permission. A Seeded row is fully editable and deletable — the ONE thing it gates is
 * slug immutability, because that slug is the startup seeder's idempotency key (AnnouncementSeedLog) and
 * renaming it would make the next container restart insert the announcement a second time.
 */
export const ANNOUNCEMENT_SOURCE = Object.freeze({
  Seeded: "Seeded",
  Admin: "Admin",
});

/**
 * Map a wire value onto one of `allowed`, falling back to `fallback` for anything unrecognised.
 *
 * A NUMBER is unrecognised on purpose — see the wire-format note at the top of this file. This is the
 * single choke point that makes "compare against names, never ordinals" true for the whole feature.
 */
function coerceEnum(value, allowed, fallback) {
  return typeof value === "string" && Object.values(allowed).includes(value) ? value : fallback;
}

// ─────────────────────────────────────────────────────────────────────────────────────────────────
// LOCALIZED TEXT — the client half of the API's LocalizedText (DTOs/Localization/LocalizedText.cs).
// A plain `{ "en": "…", "pl": "…" }` object; there is no class here because nothing on this side needs
// one, and a plain object survives JSON.stringify into the request body unchanged.
// ─────────────────────────────────────────────────────────────────────────────────────────────────

/** The two text fields that are per-language, spelled as they appear ON THE WIRE. */
export const ANNOUNCEMENT_TEXT_FIELDS = Object.freeze(["title", "bodyMarkdown"]);

/**
 * Whatever arrived -> a clean `{ language: text }` map: keys lowercased to bare ISO 639-1, and BLANK
 * VALUES DROPPED so a `{"en":"t","pl":""}` from a hand-edited row reads as "Polish is absent" rather
 * than as a deliberately empty Polish title. Same rule as LocalizedText.Normalized() server-side, and
 * the reason both sides can agree on what "missing" means.
 *
 * A PLAIN STRING is accepted and filed under the default language. That is the deploy-skew case — an
 * API older than this SPA on the admin route — and reading it as "untranslated English" lets the editor
 * show it and ask for the Polish, which beats showing the admin an empty form over a row that has text.
 */
export function normalizeLocalizedText(raw) {
  if (typeof raw === "string") return raw.trim() === "" ? {} : { [DEFAULT_LANGUAGE]: raw };
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const text = {};
  for (const [key, value] of Object.entries(raw)) {
    const language = normalizeLanguage(key);
    if (!language || typeof value !== "string" || value.trim() === "") continue;
    text[language] = value;
  }
  return text;
}

/**
 * One language out of a map, and it NEVER FAILS: the requested language, else the default, else any
 * language that has text (ordered by code so the choice is stable), else "".
 *
 * Mirrors LocalizedText.Resolve exactly. The falling-back is the announcement rule specifically — the
 * public Section Engine pages 404 on a missing language instead — because showing a Polish reader an
 * English maintenance notice beats showing them an empty modal.
 */
export function resolveLocalizedText(map, language, defaultLanguage = DEFAULT_LANGUAGE) {
  const text = normalizeLocalizedText(map);
  return (
    text[normalizeLanguage(language)] ??
    text[normalizeLanguage(defaultLanguage)] ??
    Object.keys(text).sort().map((key) => text[key])[0] ??
    ""
  );
}

/**
 * Every (field, language) pair `draft` leaves empty — the client mirror of
 * AnnouncementTranslationPolicy.FindMissing, and what disables the admin panel's Save button.
 *
 * STRICTER than the server's version in one way, on purpose: the server skips a field that is empty in
 * EVERY language, because its own `title-required` check already owns that case with better copy. Here
 * there is no second check to defer to — the button is either enabled or it is not — so "nothing typed
 * at all" is reported as every language missing, which is also what the boxes show.
 */
export function missingTranslations(draft, languages = SUPPORTED_LANGUAGES) {
  const missing = [];
  for (const field of ANNOUNCEMENT_TEXT_FIELDS) {
    const text = normalizeLocalizedText(draft?.[field]);
    for (const code of languages) {
      const language = normalizeLanguage(code);
      if (language && !text[language]) missing.push({ field, language });
    }
  }
  return missing;
}

/** A blank per-language map for `languages` — the shape every editor box binds to. */
export const blankLocalizedText = (languages = SUPPORTED_LANGUAGES) =>
  Object.fromEntries(languages.map((code) => [normalizeLanguage(code), ""]));

/**
 * An existing map widened to cover every configured language, so the editor always has a box per
 * language and a newly-added language shows up as empty rather than as absent.
 */
export const localizedDraft = (raw, languages = SUPPORTED_LANGUAGES) => ({
  ...blankLocalizedText(languages),
  ...normalizeLocalizedText(raw),
});

export const isMaintenance = (a) => a?.kind === ANNOUNCEMENT_KIND.Maintenance;
export const isWarning = (a) => a?.severity === ANNOUNCEMENT_SEVERITY.Warning;

/**
 * Severity as a sortable rank. Warning (1) above Info (0); anything unrecognised sorts as Info, which
 * is the quiet end — an announcement whose severity we cannot read must not shout.
 */
export function severityRank(severity) {
  return coerceEnum(severity, ANNOUNCEMENT_SEVERITY, ANNOUNCEMENT_SEVERITY.Info) ===
    ANNOUNCEMENT_SEVERITY.Warning
    ? 1
    : 0;
}

/**
 * Parse a UTC instant the API sent.
 *
 * DEFENSIVE about the trailing Z. The columns are `timestamp with time zone`, so Npgsql hands back
 * DateTimeKind.Utc and System.Text.Json writes "…Z" — but a value that ever loses its Kind would
 * serialise WITHOUT an offset, and `new Date("2026-08-12T22:00")` is parsed by JS as LOCAL time. That
 * would silently shift every maintenance window by the viewer's offset, which is precisely the hand
 * arithmetic this feature exists to abolish. An offset-less string is therefore read as UTC explicitly.
 */
export function parseUtcInstant(value) {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  if (typeof value !== "string" || value.trim() === "") return null;
  const raw = value.trim();
  const hasZone = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(raw);
  const parsed = new Date(hasZone ? raw : `${raw}Z`);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

/**
 * Reader-facing text: a PLAIN STRING is what /active and /history send, because the server already
 * resolved `?lang=`.
 *
 * A MAP arriving here means the SPA is talking to an API that has not learned to resolve it yet — the
 * reverse deploy-skew to the one normalizeLocalizedText covers. Resolving it to the default language is
 * the same never-fail choice the server makes: an English notice is a degradation, an empty modal is a
 * bug. The language is not a parameter because these rows are already one language by contract; the
 * component reading them must not be given a second opinion to hold.
 */
const readerText = (value) =>
  typeof value === "string" ? value : resolveLocalizedText(value, DEFAULT_LANGUAGE);

/**
 * Coerce one wire row into the shape the UI relies on. Unknown enum values fall back to the quiet /
 * narrowest option rather than being trusted, and the dates are parsed once here so no component does
 * it twice with different rules.
 */
export function normalizeAnnouncement(raw) {
  if (!raw || typeof raw !== "object") return null;
  if (typeof raw.id !== "string" || raw.id === "") return null;
  return {
    id: raw.id,
    slug: typeof raw.slug === "string" ? raw.slug : null,
    kind: coerceEnum(raw.kind, ANNOUNCEMENT_KIND, ANNOUNCEMENT_KIND.Release),
    title: readerText(raw.title),
    bodyMarkdown: readerText(raw.bodyMarkdown),
    severity: coerceEnum(raw.severity, ANNOUNCEMENT_SEVERITY, ANNOUNCEMENT_SEVERITY.Info),
    // Admin-only fields; absent from the reader projection (ActiveAnnouncementDto) by design.
    audience: coerceEnum(raw.audience, ANNOUNCEMENT_AUDIENCE, ANNOUNCEMENT_AUDIENCE.AdminOnly),
    source: coerceEnum(raw.source, ANNOUNCEMENT_SOURCE, ANNOUNCEMENT_SOURCE.Admin),
    publishFromUtc: raw.publishFromUtc ?? null,
    expiresUtc: raw.expiresUtc ?? null,
    windowStartUtc: raw.windowStartUtc ?? null,
    windowEndUtc: raw.windowEndUtc ?? null,
    createdAtUtc: raw.createdAtUtc ?? null,
    createdByUserId: typeof raw.createdByUserId === "string" ? raw.createdByUserId : null,
  };
}

/** Whatever the endpoint returned -> a clean array. A non-array body reads as "nothing to show". */
export function normalizeAnnouncements(raw) {
  return (Array.isArray(raw) ? raw : []).map(normalizeAnnouncement).filter(Boolean);
}

/**
 * One row from the ADMIN routes, whose Title and BodyMarkdown are the WHOLE per-language map — the
 * editor has to show and write every language, so it must not be handed one resolved string.
 *
 * Layered on top of normalizeAnnouncement rather than folded into it, the same way normalizeHistoryItem
 * is: the reader's shape must not grow a field it would then have to ignore, and — more to the point —
 * a component that renders `announcement.title` straight into a <Typography> has to fail LOUDLY if it
 * is given the wrong one of these two, not silently render "[object Object]".
 */
export function normalizeAdminAnnouncement(raw) {
  const base = normalizeAnnouncement(raw);
  if (!base) return null;
  return {
    ...base,
    title: normalizeLocalizedText(raw.title),
    bodyMarkdown: normalizeLocalizedText(raw.bodyMarkdown),
  };
}

/** The admin management list -> clean rows. Same "a non-array body is nothing" rule as the reader's. */
export function normalizeAdminAnnouncements(raw) {
  return (Array.isArray(raw) ? raw : []).map(normalizeAdminAnnouncement).filter(Boolean);
}

// ─────────────────────────────────────────────────────────────────────────────────────────────────
// HISTORY (KAN-59/KAN-60): "what have I been sent?", as opposed to /active's "should this pop up?".
//
// The two are different questions, not one question with a switch — see the table in the backend's
// docs/design/announcements-popup.md. History applies NO expiry filter and KEEPS dismissed rows (with
// the instant they were dismissed), so the bell can still show a notice from months ago. /active is
// untouched, and the popup and the badge both still read it.
// ─────────────────────────────────────────────────────────────────────────────────────────────────

/**
 * One history row. Everything `normalizeAnnouncement` produces plus `dismissedAtUtc`, which is the one
 * field /active has no use for: /active removes dismissed rows outright, history keeps them and says
 * WHEN. Deliberately layered on top rather than folded into normalizeAnnouncement, so the popup's shape
 * does not grow a field it would only have to ignore.
 */
export function normalizeHistoryItem(raw) {
  const base = normalizeAnnouncement(raw);
  if (!base) return null;
  return { ...base, dismissedAtUtc: raw.dismissedAtUtc ?? null };
}

/**
 * One page of history -> `{ items, nextCursor }`.
 *
 * The cursor is OPAQUE: it is only ever echoed back as `?cursor=`, never parsed or constructed here, so
 * the server can change its encoding without breaking this client. Anything that is not a non-empty
 * string reads as "there is no next page", which makes the "Load older" affordance disappear — the safe
 * direction, because a bogus cursor sent back would be a 400 and an affordance that never stops.
 *
 * A bare ARRAY is accepted as a single complete page. That is not the documented shape; it is the shape
 * an older API returns from /active, and reading it as "here is everything, no more pages" degrades
 * better than reading it as nothing.
 */
export function normalizeHistoryPage(raw) {
  const page = Array.isArray(raw) ? { items: raw, nextCursor: null } : raw;
  if (!page || typeof page !== "object") return { items: [], nextCursor: null };
  const items = (Array.isArray(page.items) ? page.items : []).map(normalizeHistoryItem).filter(Boolean);
  const nextCursor = typeof page.nextCursor === "string" && page.nextCursor !== "" ? page.nextCursor : null;
  return { items, nextCursor };
}

/**
 * Has this announcement stopped being current?
 *
 * Mirrors the server's /active predicate exactly — `ExpiresUtc == null || ExpiresUtc > now` — so the two
 * agree on which rows the popup would have shown. A NULL expiry is evergreen, never expired. An
 * unparseable one is treated as evergreen too: de-emphasising a row because we could not read its date
 * is worse than showing it at full strength.
 */
export function isExpired(announcement, now = new Date()) {
  const expires = parseUtcInstant(announcement?.expiresUtc);
  if (!expires) return false;
  return expires.getTime() <= (now instanceof Date ? now.getTime() : new Date(now).getTime());
}

/** Was this row dismissed at some point — on a previous page load (server) or during this one (local)? */
export function isDismissed(announcement, dismissedIds) {
  if (!announcement) return false;
  if (announcement.dismissedAtUtc) return true;
  const dismissed = dismissedIds instanceof Set ? dismissedIds : new Set(dismissedIds || []);
  return dismissed.has(announcement.id);
}

/**
 * "3 hours ago", "12 days ago", "2 months ago" — the bell's PRIMARY timestamp, because the thing a
 * reader is actually looking for is the note from a few hours back, not a date they have to subtract.
 *
 * Uses `moment`, which is ALREADY a dependency (AuthContext does the entitlement-window arithmetic with
 * it); no package is added for this. `.from(now)` rather than `.fromNow()` so the reference instant is
 * injectable and the tests do not assert against the wall clock — the exact trap KAN-58 had to fix in
 * the maintenance-window test.
 *
 * Null when there is no readable instant, so the caller renders nothing rather than "Invalid date".
 */
export function formatRelativeTime(value, now = new Date()) {
  const date = parseUtcInstant(value);
  if (!date) return null;
  return moment(date).from(now instanceof Date ? now : new Date(now));
}

/**
 * Severity DESC, then PublishFromUtc DESC (newest first). The server already sends /active in this
 * order; we re-apply it because the bell merges the server list with rows dismissed during this page
 * load, and a merge must not be allowed to scramble the ranking.
 */
export function sortAnnouncements(list) {
  return [...(Array.isArray(list) ? list : [])].sort((a, b) => {
    const bySeverity = severityRank(b?.severity) - severityRank(a?.severity);
    if (bySeverity !== 0) return bySeverity;
    const at = parseUtcInstant(a?.publishFromUtc)?.getTime() ?? 0;
    const bt = parseUtcInstant(b?.publishFromUtc)?.getTime() ?? 0;
    return bt - at;
  });
}

/** The badge number: UNDISMISSED only. The bell still lists the dismissed ones; the badge ignores them. */
export function undismissedCount(list, dismissedIds) {
  const dismissed = dismissedIds instanceof Set ? dismissedIds : new Set(dismissedIds || []);
  return (Array.isArray(list) ? list : []).filter((a) => a && !dismissed.has(a.id)).length;
}

/**
 * A UTC instant rendered in the VIEWER'S OWN timezone, with the zone abbreviation spelled out.
 *
 * This is the entire point of storing the window in UTC: the admin authors one window against a deploy
 * slot and nobody — in Bangkok, Warsaw or Denver — does the arithmetic by hand. The zone name is not
 * decoration either: "02:00–04:00" with no zone is exactly the ambiguity that makes someone miss an
 * outage.
 *
 * Uses the runtime's own locale/zone (`undefined` locale = the browser's). Falls back to the ISO string
 * if Intl is unavailable or throws, so a formatting failure degrades to an unambiguous UTC string rather
 * than to nothing at all.
 */
export function formatInstantLocal(value) {
  const date = parseUtcInstant(value);
  if (!date) return null;
  try {
    return new Intl.DateTimeFormat(undefined, {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      timeZoneName: "short",
    }).format(date);
  } catch {
    return date.toISOString();
  }
}

/**
 * The one-line maintenance window for the popup, in local time. Null when there is nothing to say —
 * a Maintenance row is not REQUIRED to carry a window, and half a window (start with no end) is still
 * worth showing rather than suppressing.
 */
export function maintenanceWindowLabel(announcement) {
  const start = formatInstantLocal(announcement?.windowStartUtc);
  const end = formatInstantLocal(announcement?.windowEndUtc);
  if (start && end) return `${start} — ${end}`;
  return start || end || null;
}

// ─────────────────────────────────────────────────────────────────────────────────────────────────
// ADMIN PANEL <-> WIRE DATETIME CONVERSION.
//
// The admin panel's datetime inputs are entered and displayed in UTC, LABELLED UTC, because these rows
// are scheduled against deploy windows that are themselves planned in UTC. An <input type="datetime-local">
// has no timezone of its own — it is just "YYYY-MM-DDTHH:mm" — so these two functions are what pin that
// text to UTC instead of to whatever zone the admin's laptop happens to be in. Getting this backwards
// would shift every scheduled window by the author's offset, silently.
// ─────────────────────────────────────────────────────────────────────────────────────────────────

/** ISO instant -> the "YYYY-MM-DDTHH:mm" an <input type="datetime-local"> wants, expressed in UTC. */
export function utcIsoToInputValue(value) {
  const date = parseUtcInstant(value);
  if (!date) return "";
  return date.toISOString().slice(0, 16);
}

/** The input's "YYYY-MM-DDTHH:mm" READ AS UTC -> a full ISO instant. Blank -> null (means "unset"). */
export function inputValueToUtcIso(value) {
  if (typeof value !== "string" || value.trim() === "") return null;
  const parsed = parseUtcInstant(value.trim());
  return parsed ? parsed.toISOString() : null;
}
