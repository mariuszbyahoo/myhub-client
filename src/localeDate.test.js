import { dateLocale, formatDateTime } from "./localeDate";

const AT = new Date(2026, 11, 19, 14, 5);

test("Polish", () => {
  expect(dateLocale("pl")).toBe("pl-PL");
  expect(formatDateTime(AT, "pl")).toMatch(/^19 grudnia 2026.*14:05$/);
});

test("English: the browser's own variant of it, else en-US", () => {
  expect(dateLocale("en", ["pl-PL", "en-GB"])).toBe("en-GB");
  expect(dateLocale("en", ["pl-PL"])).toBe("en-US");
  expect(dateLocale(undefined, [])).toBe("en-US");
  expect(formatDateTime(AT, "en")).toMatch(/^December 19, 2026.*02:05\sPM$/);
});

test("an unreadable date is empty, never 'Invalid Date'", () => {
  expect(formatDateTime(undefined, "pl")).toBe("");
  expect(formatDateTime("nope", "en")).toBe("");
});
