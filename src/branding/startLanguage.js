import { useEffect, useRef } from "react";
import i18n from "i18next";
import { usePublicConfig } from "../components/Config/PublicConfigContext";
import { applyInstanceLanguage, storedLanguage } from "./languageChoice";

// THE LANGUAGE THE SPA STARTS IN: the visitor's earlier choice (languageChoice.js), else the instance's own. That one has
// two sources with the same value: <html lang>, which nginx writes into the shell at
// request time (so the first paint is already right), and branding.defaultLanguage from GET /Settings/public.
// Absent or unknown = English, as before. The visitor's own switch always wins.

export const APP_LANGUAGES = Object.freeze(["en", "pl"]);
export const FALLBACK_LANGUAGE = "en";

/** `value` as a language the app ships strings for, or null. */
export function knownLanguage(value) {
  const code = String(value || "").trim().toLowerCase().slice(0, 2);
  return APP_LANGUAGES.includes(code) ? code : null;
}

/** The language i18n boots with. */
export const bootLanguage = (doc = document) =>
  storedLanguage() || knownLanguage(doc.documentElement.lang) || FALLBACK_LANGUAGE;

/** Mounted once at app root, inside PublicConfigProvider. Renders nothing. */
export const StartLanguage = () => {
  const { config, ready } = usePublicConfig();
  const wanted = knownLanguage(config?.branding?.defaultLanguage);
  const settled = useRef(storedLanguage() !== null);

  // A switch made while the config was still loading is the visitor's choice; do not undo it.
  useEffect(() => {
    const onChange = () => { settled.current = true; };
    i18n.on("languageChanged", onChange);
    return () => i18n.off("languageChanged", onChange);
  }, []);

  useEffect(() => {
    if (!ready || settled.current) return;
    settled.current = true;
    if (wanted && knownLanguage(i18n.language) !== wanted) applyInstanceLanguage(wanted);
  }, [ready, wanted]);

  return null;
};

export default StartLanguage;
