import {
  computeAccess,
  captionKey,
  currentState,
  accessConsequences,
} from "./access";

// The four valid states, in the new model's row shape (mirrors AccessState on the server). The invalid
// shape (gated + !inSub + no price) has no fixture because it can't be produced.
const FREE = { id: "f", isPublic: true, includedInSubscription: false, hasOneTimePrice: false };
const SUBSCRIBE = { id: "p1", isPublic: false, includedInSubscription: true, hasOneTimePrice: false };
const VOD = { id: "p2", isPublic: false, includedInSubscription: false, hasOneTimePrice: true };
const SUB_OR_VOD = { id: "p3", isPublic: false, includedInSubscription: true, hasOneTimePrice: true };

const anon = { isAdmin: false, hasSubscription: false, ownedIds: new Set() };
const sub = { isAdmin: false, hasSubscription: true, ownedIds: new Set() };
const admin = { isAdmin: true, hasSubscription: false, ownedIds: new Set() };

test("Free (isPublic): everyone has access, no one buys", () => {
  for (const viewer of [anon, sub, admin]) {
    expect(computeAccess(viewer, FREE)).toMatchObject({ hasAccess: true, canBuy: false });
  }
});

test("anonymous / non-subscriber: no access to gated; cart only when a price exists", () => {
  expect(computeAccess(anon, SUBSCRIBE)).toMatchObject({ hasAccess: false, canBuy: false }); // -> lock
  expect(computeAccess(anon, VOD)).toMatchObject({ hasAccess: false, canBuy: true }); // -> cart
  expect(computeAccess(anon, SUB_OR_VOD)).toMatchObject({ hasAccess: false, canBuy: true });
});

test("subscriber: included-in-subscription accessible; Vod-only is NOT (must buy)", () => {
  expect(computeAccess(sub, SUBSCRIBE)).toMatchObject({ hasAccess: true, canBuy: false });
  expect(computeAccess(sub, SUB_OR_VOD)).toMatchObject({ hasAccess: true, canBuy: false });
  expect(computeAccess(sub, VOD)).toMatchObject({ hasAccess: false, canBuy: true }); // not in subscription
});

test("admin: access to everything, never buys", () => {
  for (const v of [FREE, SUBSCRIBE, VOD, SUB_OR_VOD]) {
    expect(computeAccess(admin, v)).toMatchObject({ hasAccess: true, canBuy: false });
  }
});

test("owned entitlement grants access regardless of subscription; no cart", () => {
  const owner = { isAdmin: false, hasSubscription: false, ownedIds: new Set(["p2"]) };
  expect(computeAccess(owner, VOD)).toMatchObject({ hasAccess: true, canBuy: false });
});

// KAN-76: a video bought as part of a COLLECTION carries no per-video entitlement, so ownedIds can never
// know about it — the server says so with `owned` on the tile DTO. Without this the viewer sees a lock on
// content that plays.
test("server `owned` grants ownership even when ownedIds knows nothing (collection purchase)", () => {
  const viaCollection = { ...VOD, owned: true };
  expect(computeAccess(anon, viaCollection)).toMatchObject({ owns: true, hasAccess: true, canBuy: false });
  // subscription-only shape too — ownership is independent of the price/subscription flags
  expect(computeAccess(anon, { ...SUBSCRIBE, owned: true })).toMatchObject({ owns: true, hasAccess: true });
});

test("owned = false leaves a gated video locked/buyable (no free pass from the field existing)", () => {
  expect(computeAccess(anon, { ...VOD, owned: false })).toMatchObject({ owns: false, hasAccess: false, canBuy: true });
  expect(computeAccess(anon, { ...SUBSCRIBE, owned: false })).toMatchObject({ owns: false, hasAccess: false, canBuy: false });
});

test("the per-video ownedIds fallback still works for DTOs that carry no `owned`", () => {
  const owner = { isAdmin: false, hasSubscription: false, ownedIds: new Set(["p2"]) };
  expect(computeAccess(owner, VOD)).toMatchObject({ owns: true, hasAccess: true }); // no `owned` field at all
});

test("captionKey derives the label key from the flags (one key per state)", () => {
  expect(captionKey(FREE)).toBe("MhLabelFree");
  expect(captionKey(SUBSCRIBE)).toBe("MhLabelSubscribe");
  expect(captionKey(VOD)).toBe("MhLabelBuy");
  expect(captionKey(SUB_OR_VOD)).toBe("MhLabelSubscribeOrBuy");
});

test("captionKey says Purchased for owned content — never 'Buy' under a KUPIONE badge", () => {
  expect(captionKey({ ...VOD, owned: true })).toBe("MhOwnedBadge");
  expect(captionKey({ ...SUB_OR_VOD, owned: true })).toBe("MhOwnedBadge");
  // Free wins: a public video is free for everyone whether or not this viewer once bought it.
  expect(captionKey({ ...FREE, owned: true })).toBe("MhLabelFree");
});

test("currentState maps each row shape back to its state name", () => {
  expect(currentState(FREE)).toBe("Free");
  expect(currentState(SUBSCRIBE)).toBe("Subscribe");
  expect(currentState(VOD)).toBe("Vod");
  expect(currentState(SUB_OR_VOD)).toBe("SubscribeOrVod");
});

test("accessConsequences names WHO is affected by a transition (derived, not hardcoded)", () => {
  // Free -> Subscribe: the public loses access, subscribers gain it.
  expect(accessConsequences(FREE, "Subscribe")).toEqual(expect.arrayContaining(["freeToGated"]));
  // Subscribe -> Vod: leaves the subscription (subscribers lose access) and needs a price.
  expect(accessConsequences(SUBSCRIBE, "Vod")).toEqual(
    expect.arrayContaining(["leftSubscription", "priceRequired"])
  );
  // SubscribeOrVod -> Subscribe: price removed (buyers keep access), still in subscription.
  expect(accessConsequences(SUB_OR_VOD, "Subscribe")).toEqual(expect.arrayContaining(["priceRemoved"]));
  // Vod -> Free: gated content becomes free; existing price removed.
  expect(accessConsequences(VOD, "Free")).toEqual(
    expect.arrayContaining(["gatedToFree", "priceRemoved"])
  );
  // No-op transition -> no consequences.
  expect(accessConsequences(SUBSCRIBE, "Subscribe")).toEqual([]);
});

test("a promo film (isAboutPromo) is treated as public — plays for anonymous, no cart", () => {
  // A gated, buyable film that has been marked promo: server plays it for everyone, so the client must too.
  const promo = { id: "pr", isPublic: false, includedInSubscription: false, hasOneTimePrice: true, isAboutPromo: true };
  const anon = { isAdmin: false, hasSubscription: false, ownedIds: new Set() };
  expect(computeAccess(anon, promo)).toMatchObject({ hasAccess: true, canBuy: false }); // no lock, no cart
  expect(captionKey(promo)).toBe("MhLabelFree");
});
