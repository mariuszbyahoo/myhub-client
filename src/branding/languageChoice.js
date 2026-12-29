import i18next from "i18next";

// THE LANGUAGE THE VISITOR PICKED, remembered across reloads. Only a choice is stored: the language an instance starts
// in (startLanguage.js) is not one, so a later change of that setting still reaches visitors who never switched.
//
// The culture cookie tells the server-rendered pages on this host. It is host-only, so calls to the API host carry
// the language in Accept-Language instead (Helpers/apiFetch.js).

export const LANGUAGE_KEY = "myhub.language";
const CULTURE_COOKIE = ".AspNetCore.Culture";
const ONE_YEAR_SECONDS = 31536000;
/** Language -> the API's culture name (its Resources folder). */
const CULTURES = Object.freeze({ en: "en-US", pl: "pl-PL" });

const codeOf = (language) => String(language || "").trim().slice(0, 2).toLowerCase();

/** "pl", "pl-PL" -> "pl-PL"; anything the API has no texts for -> "en-US". */
export const cultureOf = (language) => CULTURES[codeOf(language)] || CULTURES.en;

/** The visitor's earlier choice, or null. */
export function storedLanguage() {
  try {
    const code = codeOf(window.localStorage.getItem(LANGUAGE_KEY));
    return CULTURES[code] ? code : null;
  } catch {
    return null; // storage blocked: the choice lasts until the reload
  }
}

function remember(language) {
  const code = codeOf(language);
  if (!CULTURES[code]) return;
  try {
    window.localStorage.setItem(LANGUAGE_KEY, code);
  } catch { /* storage blocked */ }
  writeCultureCookie(code);
}

function writeCultureCookie(language) {
  const culture = cultureOf(language);
  document.cookie = `${CULTURE_COOKIE}=c=${culture}|uic=${culture}; Path=/; Max-Age=${ONE_YEAR_SECONDS}; SameSite=Lax; Secure`;
}

let instanceDefault = null;

/** Switch to the instance's own start language without recording it as the visitor's choice. */
export function applyInstanceLanguage(language) {
  instanceDefault = language;
  return i18next.changeLanguage(language);
}

/** Called once, after i18n.init: from here on every other language change is the visitor's. */
export function rememberLanguageChoices() {
  const stored = storedLanguage();
  if (stored) writeCultureCookie(stored); // renews the year, and restores a cookie that was cleared
  i18next.on("languageChanged", (language) => {
    const isDefault = language === instanceDefault;
    instanceDefault = null;
    if (!isDefault) remember(language);
  });
}
