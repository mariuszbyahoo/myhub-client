import { useEffect, useState } from "react";
import i18n from "i18next";

// ─────────────────────────────────────────────────────────────────────────────────────────────────
// THE SPA'S CURRENT LANGUAGE, as one readable value — for the code that has to SEND it somewhere
// rather than translate with it.
//
// `useTranslation()` already covers "render this string in the current language" and ~35 components use
// it for exactly that. What it does not give you is a plain "pl"/"en" you can put in a query string, and
// the alternative the codebase reaches for — `(i18n.language || "pl").slice(0, 2)` inline, as in
// MyHubShell — is a READ, not a SUBSCRIPTION: a component that only does that keeps the language it
// happened to boot with. KAN-95 needs both halves (the value AND the re-render), because flipping PL|EN
// has to re-fetch announcements that were resolved server-side into the old language.
//
// NOT A SECOND SOURCE OF TRUTH. The i18next singleton remains the only one; this reads it and
// subscribes to its `languageChanged` event. There is deliberately no state of our own to fall out of
// step with the switcher in MyHubShell; remembering the choice is src/branding/languageChoice.js's job.
// ─────────────────────────────────────────────────────────────────────────────────────────────────

/**
 * The languages this SPA publishes, in the order the PL|EN switcher shows them.
 *
 * Mirrors the `resources` keys in src/i18n.js — languageResources.test.js fails if the two drift, which
 * is the cheap version of asking the server for its SupportedLanguages on every screen. (The server's
 * own list lives in MyHubSettingsModel.SupportedLanguages and is not exposed on /Settings/public, so a
 * config-driven list here would mean a new authenticated round trip on the admin panel for a set that
 * cannot change without shipping translation resources anyway.)
 */
export const SUPPORTED_LANGUAGES = Object.freeze(["pl", "en"]);

/**
 * What every read falls back to. The same literal as i18n.js's `lng`/`fallbackLng` AND as the API's
 * LanguagePolicy.FallbackLanguage, so client and server agree on which language an unlabelled value is.
 */
export const DEFAULT_LANGUAGE = "en";

/** English names for the language codes — the admin panel is English-only, like every section in it. */
export const LANGUAGE_LABELS = Object.freeze({ pl: "Polish", en: "English" });

/**
 * A wire/settings language code -> a bare lowercase ISO 639-1 code, or "" when there is not one.
 *
 * REGION IS DROPPED: i18next hands back whatever it was set to, and a browser or a future detector can
 * make that "en-GB". The API's `?lang=` takes ISO 639-1 (LanguagePolicy.Iso6391 is `^[a-z]{2}$`) and
 * would fall back to the instance default for anything longer — silently serving English to a reader
 * who asked for Polish. Truncating here is the same thing MyHubShell's `.slice(0, 2)` does for the
 * switcher's highlight.
 */
export function normalizeLanguage(code) {
  const normalized = typeof code === "string" ? code.trim().toLowerCase().slice(0, 2) : "";
  return /^[a-z]{2}$/.test(normalized) ? normalized : "";
}

/** `code` when this SPA actually has that language, otherwise `fallback`. Never returns "". */
export function resolveLanguage(code, fallback = DEFAULT_LANGUAGE) {
  const normalized = normalizeLanguage(code);
  return SUPPORTED_LANGUAGES.includes(normalized) ? normalized : fallback;
}

/** The language label for a code, falling back to the code itself for one we have no name for. */
export const languageLabel = (code) => LANGUAGE_LABELS[normalizeLanguage(code)] || String(code ?? "");

/**
 * The current SPA language, re-rendering the caller when the reader flips the switcher.
 *
 * The extra `setLanguage` inside the effect is not redundant: `import "./i18n"` runs for its side
 * effects at App level, so a component mounted by a test (or by an island build) can render once before
 * `init()` has assigned `i18n.language`. Re-reading after subscribing closes that window without
 * needing an `initialized` listener as well.
 */
export function useCurrentLanguage() {
  const [language, setLanguage] = useState(() => resolveLanguage(i18n.language));

  useEffect(() => {
    const onChanged = (next) => setLanguage(resolveLanguage(next));
    i18n.on("languageChanged", onChanged);
    setLanguage(resolveLanguage(i18n.language));
    return () => i18n.off("languageChanged", onChanged);
  }, []);

  return language;
}
