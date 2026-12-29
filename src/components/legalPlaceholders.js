// A fresh instance is seeded with TEMPLATE regulations and privacy policy (the API's DAL.Config project) whose seller
// details are blanks: "[Nazwa Serwisu]", "[xxx]", "pod adresem ___", "Serwisu ………….". Until the operator fills
// them in, the public pages show a neutral line instead. The admin editors load the document themselves.
//
// Only the template's own blanks count: a finished document may well use [brackets] or dotted form lines.
const BLANKS = [
  /\[\s*(?:xxx|nazwa serwisu|kod pocztowy)\s*\]/i,
  /(?:pod adresem|adres e-mail:|od dnia)\s*_{3,}/i,
  /Serwisu\s*…{3,}/i,
];

/** TRUE when the document still carries the template's blanks. Reads the text, so markup cannot hide one. */
export function hasUnfilledPlaceholders(html) {
  if (!html) return false;
  const text = new DOMParser().parseFromString(html, "text/html").body.textContent;
  return BLANKS.some((blank) => blank.test(text));
}
