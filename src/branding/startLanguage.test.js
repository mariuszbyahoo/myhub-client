import { act, render, waitFor } from "@testing-library/react";
import i18n from "../i18n";
import { PublicConfigProvider } from "../components/Config/PublicConfigContext";
import { LANGUAGE_KEY } from "./languageChoice";
import StartLanguage, { bootLanguage, knownLanguage } from "./startLanguage";

const mount = (defaultLanguage) =>
  render(<PublicConfigProvider value={{ branding: { defaultLanguage } }}><StartLanguage /></PublicConfigProvider>);

beforeEach(async () => {
  await act(async () => { await i18n.changeLanguage("en"); });
  localStorage.clear(); // a visitor who has not chosen yet
});
afterEach(() => { document.documentElement.lang = ""; delete global.fetch; });

test.each([["pl", "pl"], ["PL", "pl"], ["pl-PL", "pl"], ["en", "en"], ["de", null], ["", null], [null, null], [undefined, null]])(
  "knownLanguage(%p) is %p", (value, expected) => expect(knownLanguage(value)).toBe(expected)
);

test("the boot language comes from <html lang>, English otherwise", () => {
  expect(bootLanguage({ documentElement: { lang: "pl" } })).toBe("pl");
  expect(bootLanguage({ documentElement: { lang: "en" } })).toBe("en");
  expect(bootLanguage({ documentElement: { lang: "" } })).toBe("en");
});

test('"pl" starts the app in Polish, and is not recorded as the visitor\'s choice', async () => {
  mount("pl");
  await waitFor(() => expect(i18n.language).toBe("pl"));
  expect(localStorage.getItem(LANGUAGE_KEY)).toBeNull();
});

test("an earlier choice beats the served shell and the instance's language", async () => {
  localStorage.setItem(LANGUAGE_KEY, "en");
  expect(bootLanguage({ documentElement: { lang: "pl" } })).toBe("en");
  mount("pl");
  await act(async () => {});
  expect(i18n.language).toBe("en");
});

test.each([undefined, null, "", "xx"])("%p leaves English", async (value) => {
  mount(value);
  await act(async () => {});
  expect(i18n.language).toBe("en");
});

test("the visitor's switch is not undone, before or after the config arrives", async () => {
  let answer;
  global.fetch = jest.fn(() => new Promise((resolve) => { answer = resolve; }));
  render(<PublicConfigProvider><StartLanguage /></PublicConfigProvider>);
  await act(async () => { await i18n.changeLanguage("pl"); });
  await act(async () => { await i18n.changeLanguage("en"); });
  await act(async () => { answer({ ok: true, status: 200, json: async () => ({ branding: { defaultLanguage: "pl" } }) }); });
  expect(i18n.language).toBe("en");
});
