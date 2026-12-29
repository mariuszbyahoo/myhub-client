import { act } from "@testing-library/react";
import i18n from "../i18n";
import { apiFetch } from "../components/Helpers/apiFetch";
import { authFetch } from "../components/Account/authSession";
import { applyInstanceLanguage, cultureOf, LANGUAGE_KEY, rememberLanguageChoices, storedLanguage } from "./languageChoice";

const switchTo = (language) => act(async () => { await i18n.changeLanguage(language); });

let written;
beforeEach(async () => {
  await switchTo("en");
  localStorage.clear();
  written = [];
  jest.spyOn(document, "cookie", "set").mockImplementation((value) => { written.push(value); });
});
afterEach(() => { jest.restoreAllMocks(); delete global.fetch; });

test.each([["pl", "pl-PL"], ["pl-PL", "pl-PL"], ["en", "en-US"], ["en-GB", "en-US"], ["de", "en-US"], [undefined, "en-US"]])(
  "cultureOf(%p) is %p", (language, culture) => expect(cultureOf(language)).toBe(culture)
);

test.each([["pl", "pl-PL"], ["en", "en-US"]])("switching to %s survives a reload and tells the server-rendered pages", async (language, culture) => {
  await switchTo(language === "pl" ? "en" : "pl");
  written.length = 0;
  await switchTo(language);

  expect(storedLanguage()).toBe(language);
  expect(written).toEqual([`.AspNetCore.Culture=c=${culture}|uic=${culture}; Path=/; Max-Age=31536000; SameSite=Lax; Secure`]);
  expect(written[0]).not.toMatch(/domain/i);
});

test("the instance's own language is not a choice, the visitor's next switch is", async () => {
  await act(async () => { await applyInstanceLanguage("pl"); });
  expect(i18n.language).toBe("pl");
  expect(storedLanguage()).toBeNull();
  expect(written).toEqual([]);

  await switchTo("pl");
  expect(storedLanguage()).toBe("pl");
});

test("a stored choice renews the cookie at start; an unknown one is ignored", () => {
  const on = jest.spyOn(i18n, "on").mockImplementation(() => {});
  localStorage.setItem(LANGUAGE_KEY, "xx");
  rememberLanguageChoices();
  expect(written).toEqual([]);
  localStorage.setItem(LANGUAGE_KEY, "pl");
  rememberLanguageChoices();
  expect(written).toHaveLength(1);
  expect(on).toHaveBeenCalledTimes(2);
});

test("blocked storage: switching still works and the cookie is still written", async () => {
  jest.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("blocked"); });
  jest.spyOn(Storage.prototype, "getItem").mockImplementation(() => { throw new Error("blocked"); });
  await switchTo("pl");
  expect(i18n.language).toBe("pl");
  expect(storedLanguage()).toBeNull();
  expect(written).toHaveLength(1);
});

test.each([["apiFetch", apiFetch], ["authFetch", authFetch]])("%s sends the current language and keeps the caller's headers", async (_, call) => {
  global.fetch = jest.fn(async () => ({ ok: true, status: 200 }));
  await switchTo("pl");
  await call("https://api.example/x", { method: "POST", headers: { "Content-Type": "application/json" } });
  await switchTo("en");
  await call("https://api.example/x");

  const [first, second] = global.fetch.mock.calls.map(([, options]) => options);
  expect(first.method).toBe("POST");
  expect(first.headers).toEqual({ "Accept-Language": "pl-PL", "X-CSRF": "1", "Content-Type": "application/json" });
  expect(second.headers).toEqual({ "Accept-Language": "en-US" });
});
