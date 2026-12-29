import { useCurrentLanguage } from "../../Helpers/language";
import all from "./contract/page-texts.json";

// The fixed words a section prints itself. The same file and the same rules as the API's PageTexts.cs.
const NBSP = "\u00a0";

export function pageTexts(language) {
  const polish = /^pl/i.test(language || "");
  const texts = all[polish ? "pl" : "en"];
  const count = (n, forms) => {
    const few = polish && n % 10 >= 2 && n % 10 <= 4 && !(n % 100 >= 12 && n % 100 <= 14);
    return `${n} ${forms[n === 1 ? 0 : few ? 1 : 2]}`;
  };
  return {
    ...texts,
    lessonCount: (n) => count(n, texts.lessons),
    partCount: (n) => count(n, texts.parts),
    duration: (minutes) => {
      const h = Math.floor(minutes / 60);
      const m = minutes % 60;
      return [h > 0 && `${h} ${texts.hours}`, (m > 0 || h === 0) && `${m} ${texts.minutes}`].filter(Boolean).join(" ");
    },
    minPeopleText: (n) => texts.minPeople.replace("{n}", String(n)),
  };
}

export function usePageTexts() {
  return pageTexts(useCurrentLanguage());
}

/** "997 zł", "1440,50 USD", "12 997 zł": Polish notation whatever the page language. */
export function formatPrice(value, currency) {
  const cents = Math.round((Number(value) || 0) * 100);
  let digits = String(Math.floor(cents / 100));
  if (digits.length > 4) digits = digits.replace(/\B(?=(\d{3})+$)/g, NBSP);
  if (cents % 100) digits += `,${String(cents % 100).padStart(2, "0")}`;
  return `${digits}${NBSP}${{ PLN: "zł", EUR: "€" }[currency] ?? currency}`;
}
