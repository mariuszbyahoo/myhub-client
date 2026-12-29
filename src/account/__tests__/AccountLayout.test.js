import { render, screen, fireEvent } from "@testing-library/react";
import i18next from "i18next";
import { I18nextProvider, initReactI18next } from "react-i18next";
import AccountLayout, { AccountBrandProvider } from "../AccountLayout";
import { registerAccountTranslations } from "../i18n";

async function makeI18n() {
  const i18n = i18next.createInstance();
  await i18n.use(initReactI18next).init({ lng: "en", fallbackLng: "en", resources: { en: { translation: {} } } });
  registerAccountTranslations(i18n);
  return i18n;
}

describe("AccountLayout", () => {
  test("renders the brand logo, the content and a working language switch", async () => {
    const i18n = await makeI18n();
    render(
      <I18nextProvider i18n={i18n}>
        <AccountBrandProvider brand={{ siteName: "Acme", logo: "/logo.svg", homeHref: "/library" }}>
          <AccountLayout>
            <p>child content</p>
          </AccountLayout>
        </AccountBrandProvider>
      </I18nextProvider>
    );
    expect(screen.getByAltText("Acme")).toHaveAttribute("src", "/logo.svg");
    expect(screen.getByRole("link", { name: "Acme" })).toHaveAttribute("href", "/library");
    expect(screen.getByText("child content")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "EN" })).toHaveAttribute("aria-pressed", "true");

    fireEvent.click(screen.getByRole("button", { name: "PL" }));
    expect(i18n.language).toBe("pl");
    expect(await screen.findByRole("group", { name: "Język" })).toBeInTheDocument();
  });

  test("falls back to the site name when there is no logo", async () => {
    const i18n = await makeI18n();
    render(
      <I18nextProvider i18n={i18n}>
        <AccountBrandProvider brand={{ siteName: "Acme" }}>
          <AccountLayout>x</AccountLayout>
        </AccountBrandProvider>
      </I18nextProvider>
    );
    expect(screen.getByText("Acme")).toBeInTheDocument();
  });
});
