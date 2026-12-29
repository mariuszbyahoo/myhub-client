import i18n from "i18next";
import { cultureOf } from "../../branding/languageChoice";

const SAFE_METHODS = ["GET", "HEAD", "OPTIONS"];

// fetch() accepts headers as a plain object, an array of [name, value] pairs or a Headers instance. Spreading the
// latter two into an object would make header names of "0", "1", ... (the API then fails the CORS preflight).
const headersAsObject = (headers) => {
  if (!headers) return {};
  if (typeof Headers !== "undefined" && headers instanceof Headers) return Object.fromEntries(headers.entries());
  if (Array.isArray(headers)) return Object.fromEntries(headers);
  return headers;
};

/**
 * fetch() options with what every API call carries: the app's language, so API texts and e-mails come back in
 * it, and X-CSRF on every state-changing method. The API answers 403 csrf_failed without it.
 */
export const withApiHeaders = (options = {}) => ({
  ...options,
  headers: {
    "Accept-Language": cultureOf(i18n.language),
    ...(SAFE_METHODS.includes((options.method ?? "GET").toUpperCase()) ? {} : { "X-CSRF": "1" }),
    ...headersAsObject(options.headers),
  },
});

/**
 * fetch() for API calls that need no session handling. Everything else goes through authFetch
 * (Account/authSession.js), which adds the same headers itself.
 */
export const apiFetch = (url, options) => fetch(url, withApiHeaders(options));
