import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import i18n from "../i18n";
import RegulationsComponent from "./Regulations/RegulationsComponent";
import PrivacyPolicyComponent from "./PrivacyPolicy/PrivacyPolicyComponent";
import { hasUnfilledPlaceholders } from "./legalPlaceholders";

jest.mock("./Account/AuthContext", () => ({ useAuth: () => ({ userRole: "", isAuthenticated: false }) }));

const PL = "Dane sprzedawcy uzupełniane przy wdrożeniu";
const EN = "Seller details will be completed at launch";
// Excerpts of what DALExtensions seeds on a fresh instance.
const REGULATIONS = "<h1>REGULAMIN SERWISU [Nazwa Serwisu]</h1><p>Operator Serwisu –[<b>xxx</b>] z siedzibą w [xxx] [kod pocztowy]</p>";
const PRIVACY = "<h3>Polityka prywatności i plików cookies</h3><h3>Serwisu ………….</h3><p>w Regulaminie zamieszczonym pod adresem ___ stosuje się</p>";

const serve = (htmlContent) => { global.fetch = jest.fn(async () => ({ ok: true, status: 200, json: async () => ({ htmlContent }) })); };
const show = (Page) => render(<MemoryRouter><Page /></MemoryRouter>);

describe.each([["regulations", RegulationsComponent, REGULATIONS], ["privacy policy", PrivacyPolicyComponent, PRIVACY]])("%s", (_n, Page, template) => {
  test.each([["pl", PL], ["en", EN]])("an unfilled template shows the neutral line (%s)", async (lng, line) => {
    await i18n.changeLanguage(lng);
    serve(template);
    const { container } = show(Page);
    expect(await screen.findByText(line)).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/\[|___|……/);
  });

  test("a completed document is shown as written", async () => {
    await i18n.changeLanguage("pl");
    serve("<h1>Regulamin sklepu</h1><p>Operator: Firma sp. z o.o. [zał. 1]. Imię i nazwisko: ........</p>");
    const { container } = show(Page);
    await waitFor(() => expect(container.textContent).toContain("Firma sp. z o.o. [zał. 1]"));
    expect(container.textContent).not.toContain(PL);
  });
});

test("detection reads text, not markup", () => {
  expect(hasUnfilledPlaceholders("[ <i>xxx</i> ]")).toBe(true);
  expect(hasUnfilledPlaceholders('<a href="/x?[xxx]">ok</a>')).toBe(false);
  expect(hasUnfilledPlaceholders("")).toBe(false);
  expect(hasUnfilledPlaceholders(undefined)).toBe(false);
});
