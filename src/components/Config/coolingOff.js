// ─────────────────────────────────────────────────────────────────────────────────────────────────
// THE CLIENT-SIDE MIRROR OF THE COOLING-OFF CONFIGURATION (backend contract: GET /Settings/public,
// added by KAN-27 — PublicConfigModel).
//
// Everything here is PURE, so the rules that decide whether the app makes a 14-day withdrawal promise
// are unit-testable without rendering anything. The rules themselves live server-side (CoolingOffPolicy
// + Entitlement.AccessFromUtc); this module only mirrors them so the UI cannot promise something the
// server will not honour.
//
// The mode — NOT the URL the buyer landed on — decides what the purchase flow says. Before this,
// /success meant "no cooling-off" and /ordersuccess meant "cooling-off", which made the promise a
// property of whoever built the redirect URL rather than of the instance's configuration.
// ─────────────────────────────────────────────────────────────────────────────────────────────────

import { DEFAULT_BRANDING, normalizeBranding } from "./branding";

/** The three modes, as NAMES — the backend serialises the enum by name so the SPA never depends on ordinals. */
export const COOLING_OFF_MODE = {
  /** Access unlocks after the window; the buyer can withdraw inside it. */
  DelayedAccess: "DelayedAccess",
  /** Buyer waives the withdrawal right and gets access at once. */
  ImmediateWithWaiver: "ImmediateWithWaiver",
  /** No statutory cooling-off at all. The default for a fresh instance. */
  None: "None",
};

/**
 * The web-analytics slice of the SAME public config (backend contract: PublicConfigModel.WebAnalytics
 * -> WebAnalyticsPublicModel, added by KAN-62). It rides along here because it arrives in the same
 * anonymous body and must survive the same malformed-response handling; the beacon that consumes it
 * lives in components/Analytics/WebAnalyticsBeacon.js (KAN-65).
 *
 * Off in BOTH directions of failure, for the same reason as the cooling-off default reads None: an
 * instance that reads as Off loads no third-party script at all, which is always the safe answer,
 * whereas one that reads as enabled on a garbled body points a beacon at nothing.
 *
 * NOTE: `mode` and `enabled` are separate on purpose. `enabled` is computed SERVER-SIDE
 * (WebAnalyticsPolicy.IsEnabled = provider selected AND both of its values present) so the SPA never
 * re-derives that rule; `mode` says WHICH provider, which is what decides which tag to emit.
 */
export const DEFAULT_WEB_ANALYTICS = Object.freeze({
  mode: "None",
  host: null,
  websiteId: null,
  /** Tri-state: null means "fall back to the provider's own default" — see WebAnalyticsBeacon.js. */
  requiresConsent: null,
  enabled: false,
});

/**
 * The provider names, as they travel on the wire. WebAnalyticsMode carries a type-level
 * [JsonConverter(JsonStringEnumConverter)] server-side, so it is always "None"/"Umami" and never an
 * ordinal — comparing against a number here would be the KAN-43 bug verbatim (it matches nothing, so
 * an instance actually running Umami reads as Off).
 *
 * Module-private deliberately: KAN-63 ships an admin-side mirror of these names in
 * ./webAnalytics.js (WEB_ANALYTICS_MODE), and exporting a second public copy from here would leave
 * the repo with two importable spellings of one contract. See the note in normalizeWebAnalytics.
 */
const WEB_ANALYTICS_MODE_NAMES = ["None", "Umami"];

/** A wire string that carries a value, or null. Blank/whitespace is "absent", not a usable host. */
const trimmedOrNull = (value) => {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
};

/**
 * Coerce the `webAnalytics` slice into the shape the injector relies on. Same one-directional rule as
 * the cooling-off normalisation: every failure mode has to land on OFF.
 *
 * `enabled` is strict `=== true` rather than truthy — an older backend that predates KAN-62 sends no
 * `webAnalytics` at all, and a malformed body may send anything; both must read as "no beacon" rather
 * than as a script tag we cannot back.
 */
export function normalizeWebAnalytics(raw) {
  const mode = WEB_ANALYTICS_MODE_NAMES.includes(raw?.mode) ? raw.mode : DEFAULT_WEB_ANALYTICS.mode;
  return {
    mode,
    host: trimmedOrNull(raw?.host),
    websiteId: trimmedOrNull(raw?.websiteId),
    // Passed through as a TRI-STATE, not flattened to a boolean: null is "the provider decides", which
    // is a different statement from an operator explicitly choosing false.
    requiresConsent: typeof raw?.requiresConsent === "boolean" ? raw.requiresConsent : null,
    enabled: raw?.enabled === true,
  };
}

/**
 * The fallback config. None on purpose, and in BOTH directions of failure (still loading, fetch
 * failed, malformed body): a purchase flow that stays silent about withdrawal rights is always
 * honest, whereas one that promises 14 days the server will not honour is not. Matches the backend
 * default (MyHubSettingsModel.CoolingOffMode = None).
 */
export const DEFAULT_PUBLIC_CONFIG = Object.freeze({
  coolingOffMode: COOLING_OFF_MODE.None,
  coolingOffDays: 14,
  withdrawalAllowed: false,
  waiverVersion: null,
  webAnalytics: DEFAULT_WEB_ANALYTICS,
  branding: DEFAULT_BRANDING,
  // The ONE field that falls back to ON — see normalizePaymentsEnabled for why.
  paymentsEnabled: true,
});

/**
 * KAN-111. Does this instance take payments at all (backend contract: PublicConfigModel.PaymentsEnabled,
 * added by KAN-132 — a bool, deliberately not the PaymentMode name, so Standalone vs Connect stays
 * private)? When false there is nothing to subscribe to or buy, and every subscribe/buy CTA is dead UI.
 *
 * Unlike every other fallback in this file, this one lands on ENABLED: only an explicit `false`
 * switches payments off. A backend older than KAN-132 (a deploy skew) sends no field at all, and it
 * must keep rendering the subscribe/buy gate exactly as before rather than telling a paying instance's
 * visitors that there is nothing to buy.
 */
export function normalizePaymentsEnabled(raw) {
  return raw?.paymentsEnabled !== false;
}

/** Admin-panel choices. Labels are deliberately plain English, like every other admin section. */
export const COOLING_OFF_MODE_OPTIONS = [
  {
    value: COOLING_OFF_MODE.None,
    label: "Off — no cooling-off period",
    hint:
      "Off. Buyers get immediate access and no withdrawal period is offered. Turn this on if you sell " +
      "to consumers in the EU.",
  },
  {
    value: COOLING_OFF_MODE.DelayedAccess,
    label: "On — delay access until the window closes",
    hint:
      "The purchase is recorded immediately but access unlocks only after the window below, so a buyer " +
      "can withdraw without ever having consumed the content.",
  },
  {
    value: COOLING_OFF_MODE.ImmediateWithWaiver,
    label: "On — immediate access against a waiver",
    hint:
      "The buyer must tick a consent box waiving the withdrawal right before checkout; access then " +
      "unlocks at once and the consent is recorded as evidence.",
  },
];

/**
 * Coerce whatever /Settings/public returned into the shape the UI relies on. An unknown or missing
 * mode falls back to None rather than being trusted — same reasoning as DEFAULT_PUBLIC_CONFIG.
 */
export function normalizePublicConfig(raw) {
  const mode = Object.values(COOLING_OFF_MODE).includes(raw?.coolingOffMode)
    ? raw.coolingOffMode
    : COOLING_OFF_MODE.None;
  const days = Number(raw?.coolingOffDays);
  return {
    coolingOffMode: mode,
    // Mirrors CoolingOffPolicy.NormalizeDays: a zero/negative window is nonsense, not "disabled".
    coolingOffDays: Number.isFinite(days) && days > 0 ? days : DEFAULT_PUBLIC_CONFIG.coolingOffDays,
    /**
     * OFFER-TIME ONLY (KAN-41/KAN-42): "does this instance offer a withdrawal window to NEW buyers".
     * It answers a question about the purchase flow and the admin panel, and nothing else. It is NOT a
     * per-purchase permission — see canWithdrawAny() below for the only correct source of that.
     */
    withdrawalAllowed:
      typeof raw?.withdrawalAllowed === "boolean"
        ? raw.withdrawalAllowed
        : mode !== COOLING_OFF_MODE.None,
    waiverVersion: typeof raw?.waiverVersion === "string" ? raw.waiverVersion : null,
    /** KAN-65. Always present, so a consumer never has to null-check `config.webAnalytics` itself. */
    webAnalytics: normalizeWebAnalytics(raw?.webAnalytics),
    /** KAN-117. Always present; an absent or garbled slice is today's MyHub appearance. See ./branding.js. */
    branding: normalizeBranding(raw?.branding),
    /** KAN-111. Always present; absent (older backend) reads as enabled. See normalizePaymentsEnabled. */
    paymentsEnabled: normalizePaymentsEnabled(raw),
  };
}

/**
 * The ONE place that turns a mode into "what may the purchase flow say and offer". Every cooling-off
 * affordance in the app reads a flag from here, so none of them can drift apart.
 *
 * DELIBERATELY ABSENT (KAN-42): a `showWithdrawUi` flag. There used to be one, derived from the mode.
 * Whether a buyer may withdraw from something they ALREADY OWN is a property of that purchase, not of
 * the instance's current configuration, and only the server can answer it — see canWithdrawAny().
 * Nothing that this function returns may gate a withdraw affordance.
 */
export function coolingOffUi(config) {
  const { coolingOffMode: mode, coolingOffDays, waiverVersion } = normalizePublicConfig(config);
  const isNone = mode === COOLING_OFF_MODE.None;
  return {
    mode,
    coolingOffDays,
    waiverVersion,
    /** ANY cooling-off copy at all — the master suppressor for mode None. */
    showCoolingOffCopy: !isNone,
    /** The waiver consent checkbox, and it must be ticked before checkout. */
    requiresWaiver: mode === COOLING_OFF_MODE.ImmediateWithWaiver,
    /**
     * KAN-77. DelayedAccess only: the buyer is OFFERED the waiver rather than required to give it, so
     * the buy flow asks which they want — keep the window (access unlocks after `coolingOffDays`), or
     * waive the withdrawal right for access now. The backend already honours `waiverAccepted` per
     * purchase in every mode (KAN-71), so this is genuinely a per-purchase choice and not a promise
     * the server would ignore.
     *
     * Deliberately DISJOINT from requiresWaiver, not a superset of it. On ImmediateWithWaiver the
     * waiver stays mandatory: "immediate access while keeping the withdrawal right" is the abuse that
     * mode exists to prevent, and "delay access instead" is simply DelayedAccess. There is no third
     * thing to offer there, so no choice is presented.
     */
    offersWaiverChoice: mode === COOLING_OFF_MODE.DelayedAccess,
    /** "you will gain access on <date>" — only a mode that actually delays access may say this. */
    showUnlockDate: mode === COOLING_OFF_MODE.DelayedAccess,
    /**
     * The EU consumer-law citation. Suppressed in None: it was previously shown to EVERY buyer
     * regardless of where they live, on an instance that may offer no withdrawal right at all.
     */
    showEuLawLink: !isNone,
    /**
     * What the subscription checkout must send as `hasDeclinedCoolingOffPeriod`. The backend picks the
     * Stripe flow (immediate subscription vs deferred order) from this flag alone, so it has to follow
     * the mode: only DelayedAccess wants the deferred flow.
     */
    declinesCoolingOffByDefault: mode !== COOLING_OFF_MODE.DelayedAccess,
  };
}

// ─────────────────────────────────────────────────────────────────────────────────────────────────
// THE PER-PURCHASE WITHDRAWAL PERMISSION (backend contract: GET /Entitlements/mine -> EntitlementInfo,
// added by KAN-41).
//
// `canWithdraw` is computed server-side from CoolingOffPolicy.CanWithdraw(AccessFromUtc,
// WithdrawnAtUtc, UtcNow) — the SAME predicate WithdrawalService uses to decide the real request. true
// means the API would honour a withdrawal for THAT row right now, so hint and enforcement cannot drift.
//
// This is the ONLY thing allowed to gate a withdraw affordance for owned content. Not the instance
// mode, not `withdrawalAllowed`, and above all not dates recomputed in JS — an instance switched from
// DelayedAccess to None reports withdrawalAllowed:false while buyers still inside their window can
// genuinely withdraw, and hiding the button there hides a right that exists.
// ─────────────────────────────────────────────────────────────────────────────────────────────────

/** The wire codes (WithdrawalCodes) a refused withdrawal comes back with, as 409s. */
export const WITHDRAWAL_CODES = Object.freeze({
  WindowClosed: "cooling_off_window_closed",
  AlreadyWithdrawn: "entitlement_already_withdrawn",
});

/**
 * Both 409s mean the same thing to the SPA: the `canWithdraw` snapshot we rendered from has gone
 * stale. The answer is to refetch, never to keep trusting local state.
 */
export function isStaleSnapshotCode(code) {
  return code === WITHDRAWAL_CODES.WindowClosed || code === WITHDRAWAL_CODES.AlreadyWithdrawn;
}

/**
 * The rows the server says are withdrawable right now. Strict `=== true`: an older backend that does
 * not send the field at all, or a malformed body, must read as "no" rather than as a button we cannot
 * back — the same one-directional rule as DEFAULT_PUBLIC_CONFIG.
 */
export function withdrawableEntitlements(entitlements) {
  return (Array.isArray(entitlements) ? entitlements : []).filter((e) => e?.canWithdraw === true);
}

/** May this buyer withdraw from ANY of the rows they own? */
export function canWithdrawAny(entitlements) {
  return withdrawableEntitlements(entitlements).length > 0;
}

/**
 * WHICH request(s) POST /Users/OrderCancellation has to be sent as, in the order they must go out.
 *
 * The endpoint serves TWO different withdrawals off one route, and the presence of a body is what
 * picks between them (backend contract: OrderCancellationRequestDto):
 *   • no body       -> cancel the buyer's PENDING SUBSCRIPTION ORDER,
 *   • {entitlementId} -> withdraw from THAT one-time content purchase.
 *
 * KAN-72 was exactly this distinction being dropped: the success screen posted bodyless for a
 * one-time purchase, so the server took the subscription path, found no pending order, and answered
 * 409 no_pending_order — the refund was never even attempted.
 *
 * Returned as an ARRAY because one call withdraws one row: a buyer holding several withdrawable
 * purchases needs one request each. `null` is the bodyless subscription call and is only ever
 * returned alone.
 *
 * The empty array is a real answer, not an oversight: it means the buyer HAS something withdrawable
 * but no row carries an id we could name it by. Falling back to the bodyless call there would ask
 * the server to cancel a subscription order instead — a different purchase, and real money — so the
 * only safe request is none.
 */
export function orderCancellationBodies(entitlements) {
  const withdrawable = withdrawableEntitlements(entitlements);
  if (withdrawable.length === 0) return [null];
  return withdrawable
    .map((e) => e?.id)
    .filter((id) => typeof id === "string" && id.length > 0)
    .map((entitlementId) => ({ entitlementId }));
}

const parseUtc = (value) => {
  if (!value) return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
};

/**
 * The buyer's OWN pending unlock, if any — read from their entitlement / subscription data rather
 * than inferred from the current global mode.
 *
 * This is the point the implementation note on KAN-29 insists on: the mode is instance configuration,
 * but what a given buyer was promised is a property of what they bought. Someone who purchased while
 * DelayedAccess was on must keep seeing their unlock date after the creator switches the instance to
 * None — flipping a toggle must not silently rewrite history for people who already paid.
 *
 * Returns the SOONEST future unlock: for a freshly completed purchase it is normally the only one,
 * and when it is not, the next thing to happen for the buyer is the useful thing to show.
 */
export function pendingUnlockDate({ entitlements, subscription, now = Date.now() } = {}) {
  const candidates = [];

  const subStart = parseUtc(subscription?.startDateUTC);
  if (subStart && subStart.getTime() > now) candidates.push(subStart);

  for (const e of Array.isArray(entitlements) ? entitlements : []) {
    if (e?.withdrawnAtUtc) continue; // withdrawn: nothing left to unlock
    const from = parseUtc(e?.accessFromUtc);
    if (from && from.getTime() > now) candidates.push(from);
  }

  if (candidates.length === 0) return null;
  return candidates.reduce((soonest, d) => (d.getTime() < soonest.getTime() ? d : soonest));
}

/**
 * Which view the post-purchase screen shows. Kept pure and separate from the fetching so the
 * "did we promise a 14-day window?" decision is testable directly.
 *
 * `pendingUnlock` (the buyer's own data) outranks the mode: it is the record of what THIS purchase
 * was, not what the instance happens to be configured as right now.
 *
 * `canWithdraw` (the server's per-row answer) also forces the cooling-off view, so a row the API would
 * refund can never be shown a screen with nowhere to withdraw from. In DelayedAccess the two travel
 * together; keeping them independent means the affordance survives even if they ever do not.
 *
 * `settled` means the webhook has visibly landed (subscription active, or an entitlement exists).
 * Until it does we keep the processing spinner, but only up to `maxAttempts` — a one-time content
 * purchase never makes the buyer a subscriber, and the old unbounded IsASubscriber poll would have
 * spun forever on one.
 */
export const SUCCESS_POLL_MAX_ATTEMPTS = 10;

export function resolveSuccessView({ paid, settled, pendingUnlock, canWithdraw = false, attempts = 0, maxAttempts = SUCCESS_POLL_MAX_ATTEMPTS }) {
  if (!paid) return "failed";
  if (pendingUnlock || canWithdraw) return "cooling";
  if (settled) return "success";
  if (attempts < maxAttempts) return "processing";
  // Paid, but nothing has materialised in time. The payment DID succeed, so say so — and say nothing
  // about a withdrawal window, because we have no evidence this purchase has one.
  return "success";
}
