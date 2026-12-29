import en from "./en";
import pl from "./pl";

// The account module's strings live in their own i18next namespace, "account", so they can move between
// clients with the directory and never collide with an app's flat `translation` keys. Screens use
// `useTranslation(ACCOUNT_NS)`.
export const ACCOUNT_NS = "account";

export const accountResources = Object.freeze({ en, pl });

/**
 * Add the account bundles to an app's i18next instance. Called once by the app's own i18n setup (outside
 * this directory). Idempotent: a second call overwrites the same bundles with the same values.
 */
export function registerAccountTranslations(i18n) {
  for (const [lng, bundle] of Object.entries(accountResources)) {
    i18n.addResourceBundle(lng, ACCOUNT_NS, bundle, true, true);
  }
  return i18n;
}
