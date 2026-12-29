import fs from "fs";
import path from "path";
import i18n from "../../../i18n";
import { act, render } from "@testing-library/react";
import SectionRenderer from "./SectionRenderer";
import { resolvePageTheme } from "./pageTheme";
import { formatPrice, pageTexts } from "./pageTexts";
import { THEME_PRESETS } from "../../../branding/presets";

// The client's half of the page engine's contract. contract/ is a byte-identical copy of the API repository's
// DTOs/Contract; there PageContractTests.cs renders the same fixtures with Razor and expects the same text and links.
const HERE = path.join(__dirname, "contract");
const API = path.join(__dirname, "../../../../../CreativeCookies.VideoHosting/MyHub.VideoHosting.DTOs/Contract");
const read = (file) => JSON.parse(fs.readFileSync(path.join(HERE, file), "utf8"));
const files = (dir, at = "") => fs.readdirSync(path.join(dir, at), { withFileTypes: true })
  .flatMap((f) => (f.isDirectory() ? files(dir, path.join(at, f.name)) : path.join(at, f.name))).sort();

const decode = (html) => { const t = document.createElement("textarea"); t.innerHTML = html; return t.value; };
const visibleText = (html) => decode(html.replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim();
const links = (container) => [...container.querySelectorAll("a")]
  .map((a) => [visibleText(a.innerHTML), a.getAttribute("href"), a.getAttribute("target")].filter(Boolean));

describe("section fixtures", () => {
  test.each(files(path.join(HERE, "fixtures")).filter((f) => f.endsWith(".json")))("%s shows its text and links", (file) => {
    const fixture = read(`fixtures/${file}`);
    const { container } = render(<SectionRenderer sections={[fixture.section]} slug="contract" />);
    expect(visibleText(container.innerHTML)).toBe(fixture.text);
    expect(links(container)).toEqual(fixture.links);
    expect(container.querySelector("script")).toBeNull();
    const { anchorId } = fixture.section;
    if (anchorId) expect(container.querySelectorAll(`[id="${anchorId}"]`)).toHaveLength(1);
  });
});

test("the theme presets are the API's", () => expect(THEME_PRESETS).toEqual(read("theme-presets.json")));

test.each(read("theme-cases.json").map((c) => [c.name, c]))("page theme: %s", (_, c) => {
  expect(resolvePageTheme(c.theme)).toEqual(c.variables);
});

// The two repositories have no common pipeline, so this runs where both are checked out side by side.
(fs.existsSync(API) ? test : test.skip)("contract/ is the API's, byte for byte", () => {
  expect(files(HERE)).toEqual(files(API));
  expect(files(HERE).filter((f) => !fs.readFileSync(path.join(HERE, f)).equals(fs.readFileSync(path.join(API, f))))).toEqual([]);
});

test("fixed texts follow a language that changes after the page is drawn", async () => {
  const { section } = read("fixtures/curriculum.json");
  const { container } = render(<SectionRenderer sections={[section]} />);
  await act(async () => { await i18n.changeLanguage("pl"); });
  expect(visibleText(container.innerHTML)).toContain("2 części • 2 lekcje");
  await act(async () => { await i18n.changeLanguage("en"); });
});

// The same cases as PageTextsTests in the API.
test("prices and counts", () => {
  const price = (v, c) => formatPrice(v, c).replace(/\u00a0/g, " ");
  expect([price(0, "PLN"), price(997, "PLN"), price(1440.5, "USD"), price(12997, "EUR"), price(1000000, "PLN"), price(0.05, "PLN")])
    .toEqual(["0 zł", "997 zł", "1440,50 USD", "12 997 €", "1 000 000 zł", "0,05 zł"]);
  expect([1, 3, 5, 12, 14, 22, 0].map(pageTexts("pl").lessonCount))
    .toEqual(["1 lekcja", "3 lekcje", "5 lekcji", "12 lekcji", "14 lekcji", "22 lekcje", "0 lekcji"]);
  expect(pageTexts("de").lessonCount(22)).toBe("22 lessons");
  expect(pageTexts("pl").duration(65)).toBe("1 godz. 5 min");
  expect(pageTexts("en").duration(120)).toBe("2 h");
});
