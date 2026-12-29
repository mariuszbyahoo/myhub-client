// Dates in the language the visitor is reading, not the one their browser happens to be in.

/** BCP 47 locale for an app language. English keeps the browser's own variant (en-GB, en-AU) when it has one. */
export function dateLocale(language, browserLanguages = navigator.languages || []) {
  if (String(language || "").toLowerCase().startsWith("pl")) return "pl-PL";
  return browserLanguages.find((l) => /^en\b/i.test(l)) || "en-US";
}

/** Long date with the time, or "" when `value` is not a readable date. */
export function formatDateTime(value, language) {
  const date = new Date(value ?? NaN);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString(dateLocale(language), {
    year: "numeric",
    month: "long",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}
