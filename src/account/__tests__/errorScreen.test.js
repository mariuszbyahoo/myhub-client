import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import i18next from "i18next";
import { I18nextProvider, initReactI18next } from "react-i18next";
import en from "../i18n/en";
import pl from "../i18n/pl";
import { registerAccountTranslations } from "../i18n";
import ErrorScreen, { ERROR_PAGE_STATUSES, errorPageKey, errorPath } from "../screens/ErrorScreen";
import { hasAccountChrome } from "../routes";

const renderAt = async (url, lng = "en") => {
  const i18n = i18next.createInstance();
  await i18n.use(initReactI18next).init({ lng, fallbackLng: "en", resources: {} });
  registerAccountTranslations(i18n);
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={[url]}>
        <ErrorScreen />
      </MemoryRouter>
    </I18nextProvider>
  );
};

test.each(ERROR_PAGE_STATUSES)("status %s has its own copy in both languages", async (status) => {
  const { unmount } = await renderAt(`/error?status=${status}`);
  expect(screen.getByRole("heading")).toHaveTextContent(en.errorPage[status].title);
  expect(screen.getByRole("link")).toHaveAttribute("href", "/library");
  unmount();
  await renderAt(`/error?status=${status}`, "pl");
  expect(screen.getByRole("heading")).toHaveTextContent(pl.errorPage[status].title);
});

test("5xx share one message; anything else is generic", () => {
  expect(errorPageKey("500")).toBe("errorPage.server");
  expect(errorPageKey("503")).toBe("errorPage.server");
  for (const raw of [null, "", "418", "5000", "constructor", "title"]) expect(errorPageKey(raw)).toBe("errorPage.generic");
});

test("the raw status is never rendered", async () => {
  const { container } = await renderAt("/error?status=call-555-0100");
  expect(container).not.toHaveTextContent("555");
  expect(screen.getByRole("heading")).toHaveTextContent(en.errorPage.generic.title);
});

test("errorPath and the minimal chrome", () => {
  expect(errorPath("stripe_integration")).toBe("/error?status=stripe_integration");
  expect(errorPath(null)).toBe("/error");
  expect(hasAccountChrome("/error")).toBe(true);
  expect(hasAccountChrome("/account/login")).toBe(true);
  expect(hasAccountChrome("/errors")).toBe(false);
});
