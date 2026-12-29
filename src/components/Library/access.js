// The ONE place the client derives access — mirrors the server's ContentAccessResolver / AccessService
// exactly (the server still gates playback; this is a display concern). Reads the model flags: isPublic,
// includedInSubscription, hasOneTimePrice, oneTimePrice{amount,currency}, owned — all delivered by the
// films join.
//
// On `owned` vs playback: the server documents it as "the entitlement EXISTS", NOT "playback is allowed" —
// a DelayedAccess purchase still inside its cooling-off window is owned = true while the playback gate
// still refuses. Feeding it into hasAccess therefore shows a playable tile slightly before the server will
// serve it. That is not a NEW divergence: /Entitlements/mine is unfiltered the same way, so a direct
// delayed purchase already behaved like this — collection-owned videos simply stop being the odd one out.

// Public playback = the Free flag OR /about promo membership. A promo film is publicly playable on the
// server (ContentAccessResolver's promo term, before the identity guard), so the client mirrors that here
// — no cart, plays for anonymous — closing the direct-link /films/{id} divergence. isAboutPromo comes from
// the film-detail DTO (VideoMetadataDto) and GET /About/promos membership.
export function isPublicVideo(video) {
  return video?.isPublic === true || video?.isAboutPromo === true;
}

// Caption key from the flags — a function from flags to an i18n KEY (caller does t(captionKey(v))), so a
// future state (e.g. free-but-login-required) slots in with one branch and no caller change.
export function captionKey(video) {
  if (isPublicVideo(video)) return "MhLabelFree";
  // Already bought (server `owned`) — say so instead of "Buy"/"Subscribe". Without this branch an owned
  // VOD tile contradicts itself: the KUPIONE badge on the poster over a "Kup" caption underneath.
  if (isOwned(video)) return "MhOwnedBadge";
  const inSubscription = video?.includedInSubscription !== false; // default true
  const oneTime = !!video?.hasOneTimePrice;
  if (inSubscription && oneTime) return "MhLabelSubscribeOrBuy";
  if (oneTime) return "MhLabelBuy";
  return "MhLabelSubscribe"; // subscription-only
}

// Ownership, authoritative source first. `owned` is stamped per tile by the server (FilmTileDto.Owned):
// TRUE when the viewer holds a non-withdrawn entitlement covering this video DIRECTLY **or through a
// collection they bought**. The client cannot derive the collection case — /Entitlements/mine keys a
// collection purchase by the COLLECTION id, so the per-video `ownedIds` set below misses every video
// bought as part of a course. That miss is the bug: a lock badge and no "Purchased" on content that plays.
//
// ownedIds stays as the fallback for surfaces whose DTO carries no `owned` (e.g. the collection-page video
// rows), so this is additive — nothing that was owned before stops being owned.
export function isOwned(video, ownedIds) {
  if (video?.owned === true) return true;
  return !!ownedIds && ownedIds.has(String(video?.id));
}

// Pure, unit-testable. `viewer` = { isAdmin, hasSubscription, ownedIds:Set<string> }.
//   hasAccess = public || admin || (subscription && includedInSubscription) || owns
//   canBuy    = gated && no access && a one-time price exists  (no price => a lock, never a cart)
export function computeAccess(viewer, video) {
  const free = isPublicVideo(video);
  const owns = isOwned(video, viewer?.ownedIds);
  const inSubscription = video?.includedInSubscription !== false;
  const hasAccess = free || !!viewer?.isAdmin || (!!viewer?.hasSubscription && inSubscription) || owns;
  const canBuy = !free && !hasAccess && !!video?.hasOneTimePrice;
  return { isFree: free, owns, hasAccess, canBuy };
}

// ── Admin editor: the four states, and the DERIVED consequences of a transition ──────────────────────
// Each valid state -> its row shape (mirrors AccessState/AccessService). No fifth (invalid) state exists.
export function stateFlags(state) {
  switch (state) {
    case "Free": return { isPublic: true, includedInSubscription: false, needsPrice: false };
    case "Subscribe": return { isPublic: false, includedInSubscription: true, needsPrice: false };
    case "Vod": return { isPublic: false, includedInSubscription: false, needsPrice: true };
    case "SubscribeOrVod": return { isPublic: false, includedInSubscription: true, needsPrice: true };
    default: return null;
  }
}

export function currentState(video) {
  if (isPublicVideo(video)) return "Free";
  const inSub = video?.includedInSubscription !== false;
  const price = !!video?.hasOneTimePrice;
  if (inSub && price) return "SubscribeOrVod";
  if (price) return "Vod";
  return "Subscribe";
}

// Consequences of current -> target, DERIVED from the flag deltas (not hardcoded per pair). Returns codes
// the editor maps to i18n messages, so the confirm dialog names WHO is affected.
export function accessConsequences(video, target) {
  const cur = stateFlags(currentState(video));
  const tgt = stateFlags(target);
  if (!cur || !tgt) return [];
  const hadPrice = !!video?.hasOneTimePrice;
  const out = [];
  if (cur.isPublic && !tgt.isPublic) out.push("freeToGated"); // the public loses access
  if (!cur.isPublic && tgt.isPublic) out.push("gatedToFree"); // paid/gated content becomes free
  if (!cur.isPublic && !tgt.isPublic && cur.includedInSubscription && !tgt.includedInSubscription) out.push("leftSubscription"); // subscribers lose access
  if (!cur.isPublic && !tgt.isPublic && !cur.includedInSubscription && tgt.includedInSubscription) out.push("joinedSubscription"); // subscribers gain access
  if (hadPrice && !tgt.needsPrice) out.push("priceRemoved"); // price deactivated; buyers keep access
  if (tgt.needsPrice && !hadPrice) out.push("priceRequired"); // needs a one-time price
  return out;
}
