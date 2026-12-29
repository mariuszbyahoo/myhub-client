import { render, screen } from "@testing-library/react";
import i18n from "../i18n";
import { PublicConfigProvider } from "./Config/PublicConfigContext";
import { normalizeBranding } from "./Config/branding";
import { BrandingProvider } from "../branding/BrandingProvider";
import Footer from "./Footer";

const CTA = { text: "Zbudowane na MyHub", url: "https://myhub.com.pl" };
const show = (branding) =>
  render(
    <PublicConfigProvider value={{ branding }}>
      <BrandingProvider><Footer /></BrandingProvider>
    </PublicConfigProvider>
  );

beforeEach(() => i18n.changeLanguage("pl"));

test.each([["pl", "Polityka PrywatnościRegulamin"], ["en", "Privacy policyRegulations"]])(
  "no footer setting (%s): the legal links and nothing else", async (language, text) => {
    await i18n.changeLanguage(language);
    const { container } = show(undefined);
    expect(container.querySelector("footer").textContent).toBe(text);
    expect(container.querySelector('a[href^="mailto:"]')).toBeNull();
  }
);

test("a configured CTA is shown beside them", () => {
  const { container } = show({ footer: { cta: CTA } });
  const link = screen.getByRole("link", { name: CTA.text });
  expect(link).toHaveAttribute("href", "https://myhub.com.pl/");
  expect(link).toHaveAttribute("target", "_blank");
  expect(link.getAttribute("rel")).toContain("noopener");
  expect(container.querySelector('a[href^="mailto:"]')).toBeNull();
  expect(screen.getByRole("link", { name: "Regulamin" })).toBeInTheDocument();
});

test("cta null: no CTA at all, the legal links stay", () => {
  const { container } = show({ footer: { cta: null } });
  expect(container.querySelector("footer").textContent).toBe("Polityka PrywatnościRegulamin");
});

test.each([["javascript:alert(1)"], ["data:text/html,x"], ["/x"], [""]])("a CTA to %p is dropped, not rendered", (url) => {
  expect(normalizeBranding({ footer: { cta: { text: "x", url } } }).footer).toEqual({ cta: null });
});

test("normalisation: absent or unusable means no CTA", () => {
  expect(normalizeBranding({}).footer).toBeNull();
  expect(normalizeBranding({ footer: "x" }).footer).toBeNull();
  expect(normalizeBranding({ footer: { cta: { text: " ", url: CTA.url } } }).footer).toEqual({ cta: null });
});
