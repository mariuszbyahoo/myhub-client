// ─────────────────────────────────────────────────────────────────────────────────────────────────
// THE CLIENT-SIDE MIRROR OF THE WEB-ANALYTICS CONFIGURATION (backend contract: WebAnalyticsMode +
// WebAnalyticsPolicy, added by KAN-62 — MyHubSettingsModel.WebAnalytics*).
//
// Everything here is PURE, so the rules that decide whether a configuration is savable are unit-
// testable without rendering anything. The rules themselves are OWNED server-side (WebAnalyticsPolicy
// validates the PUT /Settings path and computes Enabled); this module only mirrors them so the admin
// panel can refuse a body the server would reject anyway, with the error on the field that caused it
// rather than as a generic failure after a round-trip.
//
// SCOPE: the admin editor only. Nothing here injects a beacon or reads /Settings/public — that is
// milestone B, and this instance stays inert (mode None) after this ships.
// ─────────────────────────────────────────────────────────────────────────────────────────────────

/**
 * The modes, as NAMES. WebAnalyticsMode carries a type-level [JsonConverter(JsonStringEnumConverter)]
 * server-side, so it travels as "None"/"Umami" in BOTH directions — never as an ordinal. Comparing
 * against a number here is the KAN-43 bug verbatim: it silently matches nothing, so an instance
 * actually running Umami renders as Off and the admin "fixes" it by saving Off over a live config.
 *
 * Only the providers that exist are listed. GA4 and Plausible are reserved in the design but have no
 * provider behind them, and the backend enum deliberately omits them too.
 */
export const WEB_ANALYTICS_MODE = {
  /** DEFAULT. No analytics at all: no beacon, no third-party script, no behaviour change. */
  None: "None",
  /** Self-hosted Umami, configured with a bare host + the website UUID. */
  Umami: "Umami",
};

/**
 * The fallback config. None on purpose and in BOTH directions of failure (still loading, fetch failed,
 * malformed body): an instance that reads as Off ships no third-party script, which is always the safe
 * answer, whereas one that reads as Umami on a garbled body would point a beacon at nothing. Matches
 * the backend default (MyHubSettingsModel.WebAnalyticsMode = None).
 */
export const DEFAULT_WEB_ANALYTICS = Object.freeze({
  webAnalyticsMode: WEB_ANALYTICS_MODE.None,
  webAnalyticsHost: "",
  webAnalyticsWebsiteId: "",
});

/** Admin-panel choices. Labels are deliberately plain English, like every other admin section. */
export const WEB_ANALYTICS_MODE_OPTIONS = [
  {
    value: WEB_ANALYTICS_MODE.None,
    label: "Off — no web analytics",
    hint:
      "Off. No analytics script is loaded and no visitor data leaves this site. This is the default " +
      "for every instance.",
  },
  {
    value: WEB_ANALYTICS_MODE.Umami,
    label: "Umami — self-hosted analytics",
    hint:
      "Visits are counted by the Umami instance you host yourself. Enter the host and the website ID " +
      "from that instance's settings; nothing is sent to a third party you do not run.",
  },
];

// A BARE hostname, mirroring WebAnalyticsPolicy.BareHostname: dot-separated DNS labels, each 1–63
// chars, alphanumeric with internal hyphens, 253 overall. Everything the operator might paste by
// mistake is rejected as a side effect of the SHAPE rather than by a list of special cases — a scheme
// fails on ':' and '/', a path on '/', a query on '?', credentials on '@', an explicit port on ':',
// and whitespace matches no label. A trailing dot is rejected too (a legal FQDN, but not what the
// Umami UI hands you, and it would put a second spelling of the same host into the script URL).
// No dot is REQUIRED, so a single-label host (a docker service name, localhost) stays usable on dev.
const BARE_HOSTNAME =
  /^(?=.{1,253}$)[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*$/;

// The canonical hyphenated UUID ("D" format), mirroring Guid.TryParseExact(value, "D"). Exact rather
// than lenient on purpose: the value is echoed verbatim into the beacon's data-website-id, and the
// brace/parenthesis/"N" spellings a lenient parse also accepts are not what Umami will match.
const WEBSITE_ID = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

/** True when `host` is a bare hostname — no scheme, path, query, port, credentials or whitespace. */
export function isValidHost(host) {
  return typeof host === "string" && host.trim().length > 0 && BARE_HOSTNAME.test(host);
}

/** True when `websiteId` is a canonical hyphenated UUID. */
export function isValidWebsiteId(websiteId) {
  return typeof websiteId === "string" && WEBSITE_ID.test(websiteId);
}

/**
 * Coerce whatever GET /Settings returned into a mode the UI can render. An unknown, missing — or
 * ORDINAL — value falls back to None rather than being trusted.
 *
 * The ordinal case is the load-bearing one and the reason this is a function rather than an inline
 * `data.webAnalyticsMode`: `Object.values` here are strings, so a numeric 1 from a backend that lost
 * its [JsonConverter] matches nothing and reads as Off. That is the correct failure — Off ships no
 * script — and it is what the KAN-43 regression guard pins.
 */
export function normalizeMode(raw) {
  return Object.values(WEB_ANALYTICS_MODE).includes(raw) ? raw : WEB_ANALYTICS_MODE.None;
}

/**
 * The host field's rule, kept pure so it is testable without rendering. Only enforced in Umami: mode
 * None is always valid regardless of what the fields hold (WebAnalyticsPolicy.Validate short-circuits
 * the same way), so an instance flipped back off — keeping its old values in the form — can still save.
 *
 * Returns null when there is nothing to complain about YET: a blank field in Umami is incomplete
 * rather than wrong, and blocks the save through `isSavable` without being painted red mid-typing.
 */
export function validateHost(mode, host) {
  if (mode !== WEB_ANALYTICS_MODE.Umami) return null;
  const value = (host ?? "").trim();
  if (value.length === 0) return null;
  if (isValidHost(value)) return null;
  return "Enter the bare hostname only — no https://, no path or port. For example stats.example.com.";
}

/** The website-id field's rule. Same "blank is incomplete, not wrong" contract as validateHost. */
export function validateWebsiteId(mode, websiteId) {
  if (mode !== WEB_ANALYTICS_MODE.Umami) return null;
  const value = (websiteId ?? "").trim();
  if (value.length === 0) return null;
  if (isValidWebsiteId(value)) return null;
  return "Enter the website ID exactly as Umami shows it — a UUID like 0b1f2c3d-4e5f-6a7b-8c9d-0e1f2a3b4c5d.";
}

/**
 * Whether the current form state may be PUT at all. Distinct from the two validators because blank
 * fields must block the save without rendering an error: in Umami both values are load-bearing (they
 * go straight into the script URL and data-website-id), so missing is as unsavable as malformed —
 * exactly as WebAnalyticsPolicy.Validate treats them.
 */
export function isSavable(mode, host, websiteId) {
  if (mode !== WEB_ANALYTICS_MODE.Umami) return true;
  return isValidHost((host ?? "").trim()) && isValidWebsiteId((websiteId ?? "").trim());
}

/**
 * The machine-readable 400 codes WebAnalyticsPolicy returns, mapped to the FIELD they belong to and
 * admin-readable copy. These slugs are a contract: adminApi surfaces `body.code` on err.code, and
 * renaming one server-side silently degrades a specific field error into the generic message.
 */
export const WEB_ANALYTICS_SAVE_ERRORS = Object.freeze({
  "web-analytics-host-invalid": Object.freeze({
    field: "host",
    message: "The server rejected that host. It must be a bare hostname — no scheme, path or port. Nothing was saved.",
  }),
  "web-analytics-websiteid-invalid": Object.freeze({
    field: "websiteId",
    message: "The server rejected that website ID. It must be a UUID exactly as Umami shows it. Nothing was saved.",
  }),
});

/**
 * Turn a failed save into { field, message }. A recognised code lands on its own field; anything else
 * keeps the server's message (or a last-resort default) with no field, so an unmapped failure is still
 * shown rather than swallowed.
 */
export function webAnalyticsSaveError(err) {
  return (
    WEB_ANALYTICS_SAVE_ERRORS[err?.code] || {
      field: null,
      message: err?.message || "Could not save the web-analytics settings.",
    }
  );
}
