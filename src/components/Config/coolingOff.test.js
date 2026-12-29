import {
  canWithdrawAny,
  COOLING_OFF_MODE,
  coolingOffUi,
  DEFAULT_PUBLIC_CONFIG,
  DEFAULT_WEB_ANALYTICS,
  isStaleSnapshotCode,
  normalizePublicConfig,
  normalizeWebAnalytics,
  orderCancellationBodies,
  pendingUnlockDate,
  resolveSuccessView,
  WITHDRAWAL_CODES,
  withdrawableEntitlements,
} from "./coolingOff";
import { DEFAULT_BRANDING } from "./branding";

// KAN-29. The rule these guard is one-directional: the app may say LESS than the server enforces, but
// it must never promise a 14-day withdrawal window the server will not honour. Every fallback here
// therefore lands on None.

describe("public config normalisation", () => {
  test("passes a well-formed config through", () => {
    expect(
      normalizePublicConfig({
        coolingOffMode: "DelayedAccess",
        coolingOffDays: 30,
        withdrawalAllowed: true,
        waiverVersion: "v1",
      })
    ).toEqual({
      coolingOffMode: "DelayedAccess",
      coolingOffDays: 30,
      withdrawalAllowed: true,
      waiverVersion: "v1",
      // KAN-65: the slice is ALWAYS present, even when the body carried none, so no consumer has to
      // null-check config.webAnalytics before reading it.
      webAnalytics: DEFAULT_WEB_ANALYTICS,
      // KAN-117: likewise always present — an older backend that sends no branding renders as MyHub.
      branding: DEFAULT_BRANDING,
      // KAN-111: an older backend that sends no paymentsEnabled keeps the payments-on view.
      paymentsEnabled: true,
    });
  });

  test("an unknown or missing mode falls back to None, not to the EU behaviour", () => {
    expect(normalizePublicConfig({ coolingOffMode: "Whatever" }).coolingOffMode).toBe("None");
    expect(normalizePublicConfig({}).coolingOffMode).toBe("None");
    expect(normalizePublicConfig(null).coolingOffMode).toBe("None");
    expect(normalizePublicConfig(undefined).coolingOffMode).toBe("None");
  });

  test("a zero/negative window is clamped to the statutory default, mirroring the server", () => {
    expect(normalizePublicConfig({ coolingOffDays: 0 }).coolingOffDays).toBe(14);
    expect(normalizePublicConfig({ coolingOffDays: -3 }).coolingOffDays).toBe(14);
    expect(normalizePublicConfig({ coolingOffDays: "nonsense" }).coolingOffDays).toBe(14);
  });

  test("the shipped default is OFF", () => {
    expect(DEFAULT_PUBLIC_CONFIG.coolingOffMode).toBe(COOLING_OFF_MODE.None);
    expect(DEFAULT_PUBLIC_CONFIG.withdrawalAllowed).toBe(false);
  });
});

// KAN-111. The one fallback that lands on ENABLED: a deploy skew (backend older than KAN-132, no field
// on the wire) must keep the subscribe/buy gate byte-identical, so only an explicit false turns it off.
describe("paymentsEnabled normalisation", () => {
  test("a body with no paymentsEnabled at all (a backend older than KAN-132) reads as ENABLED", () => {
    expect(normalizePublicConfig({ coolingOffMode: "None" }).paymentsEnabled).toBe(true);
    expect(normalizePublicConfig({}).paymentsEnabled).toBe(true);
    expect(normalizePublicConfig(null).paymentsEnabled).toBe(true);
    expect(normalizePublicConfig(undefined).paymentsEnabled).toBe(true);
  });

  test("only an explicit false disables payments", () => {
    expect(normalizePublicConfig({ paymentsEnabled: false }).paymentsEnabled).toBe(false);
    expect(normalizePublicConfig({ paymentsEnabled: true }).paymentsEnabled).toBe(true);
    expect(normalizePublicConfig({ paymentsEnabled: null }).paymentsEnabled).toBe(true);
    expect(normalizePublicConfig({ paymentsEnabled: "false" }).paymentsEnabled).toBe(true);
  });

  test("the shipped default is ENABLED", () => {
    expect(DEFAULT_PUBLIC_CONFIG.paymentsEnabled).toBe(true);
  });
});

// KAN-65. Same one-directional rule as the cooling-off half, pointed at a different risk: the app may
// count LESS than the operator configured, but it must never load a third-party script on an instance
// whose settings do not unambiguously ask for one. Every fallback here therefore lands on OFF.
describe("web-analytics normalisation", () => {
  test("passes a well-formed Umami slice through unchanged", () => {
    expect(
      normalizeWebAnalytics({
        mode: "Umami",
        host: "stats.example.com",
        websiteId: "0b1f2c3d-4e5f-6a7b-8c9d-0e1f2a3b4c5d",
        requiresConsent: false,
        enabled: true,
      })
    ).toEqual({
      mode: "Umami",
      host: "stats.example.com",
      websiteId: "0b1f2c3d-4e5f-6a7b-8c9d-0e1f2a3b4c5d",
      requiresConsent: false,
      enabled: true,
    });
  });

  test("an unknown or missing mode falls back to None", () => {
    expect(normalizeWebAnalytics({ mode: "Plausible" }).mode).toBe("None");
    expect(normalizeWebAnalytics({}).mode).toBe("None");
    expect(normalizeWebAnalytics(null).mode).toBe("None");
    expect(normalizeWebAnalytics(undefined).mode).toBe("None");
  });

  // The KAN-43 regression guard, carried over to this enum: MVC serialises enums as ORDINALS unless the
  // type carries [JsonConverter]. A numeric mode must match nothing and read as Off — never as Umami.
  test("an ORDINAL mode is not trusted as a provider", () => {
    expect(normalizeWebAnalytics({ mode: 1, enabled: true }).mode).toBe("None");
    expect(normalizeWebAnalytics({ mode: 0 }).mode).toBe("None");
  });

  test("`enabled` is strict — only a real true enables anything", () => {
    expect(normalizeWebAnalytics({ enabled: "true" }).enabled).toBe(false);
    expect(normalizeWebAnalytics({ enabled: 1 }).enabled).toBe(false);
    expect(normalizeWebAnalytics({}).enabled).toBe(false);
    expect(normalizeWebAnalytics(undefined).enabled).toBe(false);
  });

  test("blank host/websiteId normalise to null rather than to an empty string", () => {
    const normalized = normalizeWebAnalytics({ mode: "Umami", host: "   ", websiteId: "" });
    expect(normalized.host).toBeNull();
    expect(normalized.websiteId).toBeNull();
    expect(normalizeWebAnalytics({ host: "  stats.example.com  " }).host).toBe("stats.example.com");
  });

  test("requiresConsent stays a TRI-STATE: null is not the same statement as false", () => {
    expect(normalizeWebAnalytics({ requiresConsent: true }).requiresConsent).toBe(true);
    expect(normalizeWebAnalytics({ requiresConsent: false }).requiresConsent).toBe(false);
    expect(normalizeWebAnalytics({}).requiresConsent).toBeNull();
    expect(normalizeWebAnalytics({ requiresConsent: "yes" }).requiresConsent).toBeNull();
  });

  test("a body with no webAnalytics slice at all (a backend older than KAN-62) reads as OFF", () => {
    expect(normalizePublicConfig({ coolingOffMode: "None" }).webAnalytics).toEqual(
      DEFAULT_WEB_ANALYTICS
    );
  });

  test("the shipped default is OFF", () => {
    expect(DEFAULT_PUBLIC_CONFIG.webAnalytics.enabled).toBe(false);
    expect(DEFAULT_PUBLIC_CONFIG.webAnalytics.mode).toBe("None");
  });
});

describe("what each mode is allowed to say", () => {
  test("None promises nothing: no copy, no unlock date, no waiver, no EU-law link", () => {
    const ui = coolingOffUi({ coolingOffMode: "None" });
    expect(ui.showCoolingOffCopy).toBe(false);
    expect(ui.showUnlockDate).toBe(false);
    expect(ui.showEuLawLink).toBe(false);
    expect(ui.requiresWaiver).toBe(false);
  });

  test("DelayedAccess shows the unlock date", () => {
    const ui = coolingOffUi({ coolingOffMode: "DelayedAccess" });
    expect(ui.showUnlockDate).toBe(true);
    expect(ui.showEuLawLink).toBe(true);
    expect(ui.requiresWaiver).toBe(false);
  });

  test("ImmediateWithWaiver requires the consent box and delays nothing", () => {
    const ui = coolingOffUi({ coolingOffMode: "ImmediateWithWaiver" });
    expect(ui.requiresWaiver).toBe(true);
    expect(ui.showUnlockDate).toBe(false);
  });

  test("KAN-77: only DelayedAccess OFFERS the waiver as a choice", () => {
    // The two flags are disjoint, and that is the whole design: ImmediateWithWaiver demands the
    // waiver, DelayedAccess offers it, None never mentions it. A mode must never do both — the buy
    // flow branches on them in order, so an overlap would silently hide one dialog behind the other.
    expect(coolingOffUi({ coolingOffMode: "DelayedAccess" }).offersWaiverChoice).toBe(true);
    expect(coolingOffUi({ coolingOffMode: "ImmediateWithWaiver" }).offersWaiverChoice).toBe(false);
    expect(coolingOffUi({ coolingOffMode: "None" }).offersWaiverChoice).toBe(false);
    for (const mode of Object.values(COOLING_OFF_MODE)) {
      const ui = coolingOffUi({ coolingOffMode: mode });
      expect(ui.offersWaiverChoice && ui.requiresWaiver).toBe(false);
    }
  });

  test("KAN-77: the choice dialog can name the window, in days, for every mode", () => {
    // The copy interpolates it, so it has to be a usable number even where nothing renders it.
    expect(coolingOffUi({ coolingOffMode: "DelayedAccess", coolingOffDays: 30 }).coolingOffDays).toBe(30);
    expect(coolingOffUi({ coolingOffMode: "DelayedAccess", coolingOffDays: 0 }).coolingOffDays).toBe(14);
  });

  test("KAN-42: the mode exposes NO withdraw-permission flag at all — that answer is per-row", () => {
    // The regression guard for this whole ticket. `showWithdrawUi` used to exist and used to be
    // derived from the mode; anything reintroducing it would let an instance-level toggle hide a
    // refund from a buyer who is still genuinely inside their window.
    for (const mode of Object.values(COOLING_OFF_MODE)) {
      expect(coolingOffUi({ coolingOffMode: mode })).not.toHaveProperty("showWithdrawUi");
    }
  });

  test("only DelayedAccess takes the backend's deferred checkout flow", () => {
    expect(coolingOffUi({ coolingOffMode: "DelayedAccess" }).declinesCoolingOffByDefault).toBe(false);
    expect(coolingOffUi({ coolingOffMode: "None" }).declinesCoolingOffByDefault).toBe(true);
    expect(coolingOffUi({ coolingOffMode: "ImmediateWithWaiver" }).declinesCoolingOffByDefault).toBe(true);
  });
});

describe("the per-row withdrawal permission (KAN-42)", () => {
  test("only the server's canWithdraw counts, and only when it is literally true", () => {
    expect(canWithdrawAny([{ id: "e1", canWithdraw: true }])).toBe(true);
    expect(canWithdrawAny([{ id: "e1", canWithdraw: false }])).toBe(false);
    // A backend that does not send the field, or a malformed/truthy-ish value, must read as "no":
    // we may say less than the server enforces, never more.
    expect(canWithdrawAny([{ id: "e1" }])).toBe(false);
    expect(canWithdrawAny([{ id: "e1", canWithdraw: "true" }])).toBe(false);
    expect(canWithdrawAny([{ id: "e1", canWithdraw: 1 }])).toBe(false);
    expect(canWithdrawAny([])).toBe(false);
    expect(canWithdrawAny(null)).toBe(false);
    expect(canWithdrawAny(undefined)).toBe(false);
  });

  test("one withdrawable row among several is enough, and it is the row that is picked out", () => {
    const rows = [
      { id: "old", canWithdraw: false },
      { id: "fresh", canWithdraw: true },
    ];
    expect(canWithdrawAny(rows)).toBe(true);
    expect(withdrawableEntitlements(rows).map((e) => e.id)).toEqual(["fresh"]);
  });

  test("the permission is NOT recomputed from dates — a still-open-looking row the server refuses is refused", () => {
    // The whole point of taking the server's answer: no client-side date arithmetic gets a vote.
    const future = new Date(Date.now() + 14 * 24 * 3600 * 1000).toISOString();
    expect(canWithdrawAny([{ accessFromUtc: future, withdrawnAtUtc: null, canWithdraw: false }])).toBe(false);
  });

  test("both 409 codes mean 'your snapshot is stale — refetch'", () => {
    expect(isStaleSnapshotCode(WITHDRAWAL_CODES.WindowClosed)).toBe(true);
    expect(isStaleSnapshotCode(WITHDRAWAL_CODES.AlreadyWithdrawn)).toBe(true);
    expect(isStaleSnapshotCode("something_else")).toBe(false);
    expect(isStaleSnapshotCode(null)).toBe(false);
  });
});

// KAN-72. One route, two withdrawals, and the BODY is what tells them apart. A bodyless call means
// "cancel my pending subscription order"; sending it for a one-time content purchase is what produced
// the 409 no_pending_order on dev.
describe("which cancellation request a withdrawal is", () => {
  const row = (id) => ({ id, targetType: 0, canWithdraw: true });

  test("a one-time purchase is named by its entitlementId", () => {
    expect(orderCancellationBodies([row("e1")])).toEqual([{ entitlementId: "e1" }]);
  });

  test("only the withdrawable rows are asked for, in the order the server listed them", () => {
    const rows = [{ id: "old", canWithdraw: false }, row("a"), { id: "gone", canWithdraw: false }, row("b")];
    expect(orderCancellationBodies(rows)).toEqual([{ entitlementId: "a" }, { entitlementId: "b" }]);
  });

  test("REGRESSION GUARD: with nothing withdrawable it is the bodyless subscription cancellation", () => {
    // The path that was already correct and must stay correct — a subscription cancellation carries
    // no entitlementId, and exactly one request goes out.
    expect(orderCancellationBodies([])).toEqual([null]);
    expect(orderCancellationBodies([{ id: "e1", canWithdraw: false }])).toEqual([null]);
    // ...including on the malformed/absent bodies that withdrawableEntitlements already reads as "no".
    expect(orderCancellationBodies(null)).toEqual([null]);
    expect(orderCancellationBodies(undefined)).toEqual([null]);
    expect(orderCancellationBodies([{ id: "e1", canWithdraw: "true" }])).toEqual([null]);
  });

  test("a withdrawable row with no usable id yields NO request at all, never the bodyless one", () => {
    // Falling back to bodyless here would silently retarget a content refund at a subscription order.
    expect(orderCancellationBodies([{ canWithdraw: true }])).toEqual([]);
    expect(orderCancellationBodies([{ id: "", canWithdraw: true }])).toEqual([]);
    expect(orderCancellationBodies([{ id: null, canWithdraw: true }])).toEqual([]);
    // ...and a nameless row does not take its named siblings down with it.
    expect(orderCancellationBodies([{ canWithdraw: true }, row("b")])).toEqual([{ entitlementId: "b" }]);
  });
});

describe("the buyer's own pending unlock", () => {
  const now = Date.parse("2026-08-05T12:00:00Z");
  const future = "2026-08-19T12:00:00Z";
  const past = "2026-07-01T12:00:00Z";

  test("nothing pending -> null", () => {
    expect(pendingUnlockDate({ entitlements: [], subscription: null, now })).toBeNull();
    expect(pendingUnlockDate({})).toBeNull();
  });

  test("a future entitlement unlock is found", () => {
    const d = pendingUnlockDate({ entitlements: [{ accessFromUtc: future }], now });
    expect(d.toISOString()).toBe(new Date(future).toISOString());
  });

  test("an already-unlocked or withdrawn entitlement is not pending", () => {
    expect(pendingUnlockDate({ entitlements: [{ accessFromUtc: past }], now })).toBeNull();
    expect(
      pendingUnlockDate({ entitlements: [{ accessFromUtc: future, withdrawnAtUtc: past }], now })
    ).toBeNull();
  });

  test("a deferred subscription window counts too", () => {
    const d = pendingUnlockDate({ subscription: { startDateUTC: future }, now });
    expect(d.toISOString()).toBe(new Date(future).toISOString());
  });

  test("garbage dates are ignored rather than rendered", () => {
    expect(pendingUnlockDate({ entitlements: [{ accessFromUtc: "not-a-date" }], now })).toBeNull();
    expect(pendingUnlockDate({ subscription: { startDateUTC: null }, now })).toBeNull();
  });

  test("with several pending, the soonest wins", () => {
    const d = pendingUnlockDate({
      entitlements: [{ accessFromUtc: "2026-09-01T00:00:00Z" }, { accessFromUtc: future }],
      now,
    });
    expect(d.toISOString()).toBe(new Date(future).toISOString());
  });
});

describe("which post-purchase view is shown", () => {
  const unlock = new Date("2026-08-19T12:00:00Z");

  test("unpaid -> failed", () => {
    expect(resolveSuccessView({ paid: false, settled: false, pendingUnlock: null })).toBe("failed");
  });

  test("paid + settled + nothing pending -> plain success (no 14-day copy)", () => {
    expect(resolveSuccessView({ paid: true, settled: true, pendingUnlock: null })).toBe("success");
  });

  test("a pending unlock outranks the mode — history is not rewritten by the toggle", () => {
    expect(resolveSuccessView({ paid: true, settled: true, pendingUnlock: unlock })).toBe("cooling");
  });

  test("a withdrawable row forces the cooling view, so the affordance always has somewhere to render", () => {
    expect(
      resolveSuccessView({ paid: true, settled: true, pendingUnlock: null, canWithdraw: true })
    ).toBe("cooling");
  });

  test("paid but the webhook has not landed yet -> keep polling", () => {
    expect(resolveSuccessView({ paid: true, settled: false, pendingUnlock: null, attempts: 0 })).toBe("processing");
  });

  test("polling is BOUNDED — a one-time purchase never makes the buyer a subscriber", () => {
    expect(
      resolveSuccessView({ paid: true, settled: false, pendingUnlock: null, attempts: 10, maxAttempts: 10 })
    ).toBe("success");
  });
});
