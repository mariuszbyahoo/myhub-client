import { useAuth } from "../Account/AuthContext";
import StatusPill from "./StatusPill";
import {
  MODERATION_BADGE_LABEL,
  moderationBadgeState,
  useModerationStatus,
} from "./moderationStatus";

// ─────────────────────────────────────────────────────────────────────────────────────────────────
// "AI Comment Mod." — the compact sibling of the Stripe status pill (KAN-34).
//
// Same component and visual language as that pill (StatusPill / .mh-adm-pill, --c-success /
// --c-error / --c-warning tokens), so it reads as a second row of the same indicator rather than a
// new invention. It is a SECOND surface over the same endpoint the Moderation tab already shows, so
// it borrows both the read and the state->colour mapping from moderationStatus.js — the two can not
// contradict each other because neither owns the rules.
//
// Colour keys off `reason`, NOT off `configured`: a key the provider rejects reports configured:true
// and must still read red, and "provider unreachable" must NOT read red (the credential is fine and
// red would send the admin hunting for it). See moderationPillState.
//
// Admin-only twice over, matching AdminPanel: the surfaces that host it are admin-gated routes, and
// this refuses to render — or even to call the endpoint — for a non-admin. Neither is the security
// boundary; GET /api/admin/moderation/status is Admin-policy gated server-side.
//
// Nothing about the key itself is rendered here — no value, no prefix, no suffix, no length. The
// endpoint does not return them, and this shows only the derived state.
// ─────────────────────────────────────────────────────────────────────────────────────────────────
const ModerationStatusBadgeInner = () => {
  const { status } = useModerationStatus();
  const badge = moderationBadgeState(status);

  // Nothing read yet: render nothing rather than flash a colour we would have to correct. The badge
  // makes a claim about the instance's configuration, and a wrong one for 200ms is worse than none.
  if (!badge) return null;

  return (
    <StatusPill tone={badge.tone} title={badge.title}>
      {MODERATION_BADGE_LABEL}
    </StatusPill>
  );
};

const ModerationStatusBadge = () => {
  const { userRole } = useAuth();
  const isAdmin = userRole === "admin" || userRole === "ADMIN";
  // Gate OUTSIDE the hook-bearing component so a non-admin never issues the request either.
  if (!isAdmin) return null;
  return <ModerationStatusBadgeInner />;
};

export default ModerationStatusBadge;
