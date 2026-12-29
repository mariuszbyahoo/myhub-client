import { useCallback, useEffect, useState } from "react";
import adminApi from "./adminApi";

// ─────────────────────────────────────────────────────────────────────────────────────────────────
// ONE source of truth for "is AI comment moderation working?" — the read AND the state->colour rules.
//
// Two admin surfaces now show this: the pill inside Admin -> Moderation (KAN-39) and the compact
// "AI Comment Mod." badge next to the Stripe status (KAN-34). They must never contradict each other,
// so neither owns the mapping: both derive their tone from moderationPillState() here, and both read
// through useModerationStatus() rather than hand-rolling a second fetch.
//
// Extracted from ModerationSection, which re-exports the two public names it used to define so its
// existing importers (and tests) keep working.
// ─────────────────────────────────────────────────────────────────────────────────────────────────

// Server reason code -> admin-readable cause. Keys mirror ModerationStatus on the backend
// (null | no-key | key-rejected | unreachable).
export const MODERATION_REASONS = {
  "no-key": "no API key configured",
  "key-rejected": "the provider rejected the API key",
  unreachable: "the provider is unreachable",
};

// The pill's THREE-way mapping, pure so the colour rules are testable without a DOM.
//
// The subtlety worth spelling out, because a `configured`-only badge gets it wrong: a key that the
// provider REJECTS still reports configured:true. So configured is not the signal — `status` and
// `reason` are. And `unreachable` is deliberately NOT red: the credential is presumed fine and the
// admin has nothing to fix, so red would only send them looking for a key that is already there.
export function moderationPillState(s) {
  if (!s) return null;
  if (s.status === "active") {
    return { tone: "ok", label: "Comment moderation: active", hint: null };
  }
  if (s.reason === "unreachable") {
    return {
      tone: "warn",
      label: "Comment moderation: paused — the provider is unreachable",
      hint: "Your key is fine — OpenAI could not be reached just now. Nothing to change; comments publish unscreened until it recovers.",
    };
  }
  if (s.reason === "key-rejected") {
    return {
      tone: "danger",
      label: "Comment moderation: inactive — the provider rejected the API key",
      hint: "A key is present, but the provider rejected it. Save a valid key below to restore screening.",
    };
  }
  if (s.reason === "no-key") {
    return {
      tone: "danger",
      label: "Comment moderation: inactive — no API key configured",
      hint: "Comments publish without AI moderation until a key is set.",
    };
  }
  // Anything else (including "unknown" — our own API did not answer) keeps the pre-existing generic
  // negative rendering rather than inventing a state.
  return {
    tone: "danger",
    label: `Comment moderation: inactive${MODERATION_REASONS[s.reason] ? ` — ${MODERATION_REASONS[s.reason]}` : ""}`,
    hint: "Comments are still accepted, but nothing is being screened — the seam fails open.",
  };
}

// The badge's label, pinned by the owner (2026-08-05) to exactly this string. Deliberately NOT run
// through i18next like the neighbouring Stripe pill: a translated label would stop being "exactly
// AI Comment Mod." in every locale but English, which is what was specified.
export const MODERATION_BADGE_LABEL = "AI Comment Mod.";

// Tooltips for the compact badge. Separate strings from the Moderation tab's hints on purpose — that
// copy says "below", which means nothing on a surface that isn't the moderation form; here the admin
// has to be told WHERE to go. The tone is never re-derived, only borrowed, so the two surfaces cannot
// disagree about the colour.
const BADGE_TITLES = {
  ok: "AI moderation is active — comments are screened before they publish.",
  "no-key": "No LLM key configured. Comments are published without AI moderation until a key is configured (Admin → Moderation).",
  "key-rejected": "The provider rejected the configured key. Comments are published without AI moderation until a valid key is configured (Admin → Moderation).",
  unreachable: "Your key is fine — the provider could not be reached just now. Comments publish unscreened until it recovers; nothing to change.",
  unknown: "Moderation status could not be read. Comments are still accepted, but nothing is being screened — the seam fails open.",
};

/**
 * Compact-badge view of the same verdict: { tone, title }, or null while nothing has been read yet
 * (callers render nothing rather than flashing a guessed colour).
 */
export function moderationBadgeState(s) {
  const pill = moderationPillState(s);
  if (!pill) return null;
  const key = pill.tone === "ok" ? "ok" : BADGE_TITLES[s.reason] ? s.reason : "unknown";
  return { tone: pill.tone, title: BADGE_TITLES[key] };
}

/**
 * Reads the live, server-probed moderation status. Returns { status, reload }.
 *
 * `status` is null until the first read lands — never a placeholder verdict, because the whole point
 * of the endpoint is that the badge cannot claim "active" unless the server actually probed the
 * provider. `reload` re-reads on demand (the key form calls it after every successful write, so what
 * renders is a fresh probe rather than what the UI assumed the write did).
 */
export function useModerationStatus() {
  const [status, setStatus] = useState(null);

  const reload = useCallback(async () => {
    try {
      const s = await adminApi.getModerationStatus();
      setStatus(s);
    } catch (err) {
      // Can't reach our own API -> say so, rather than implying either state.
      setStatus({ status: "unknown", reason: err.message, model: null });
    }
  }, []);

  useEffect(() => { reload(); }, [reload]);

  return { status, reload };
}
