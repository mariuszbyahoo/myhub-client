import { render, screen } from "@testing-library/react";
import { resolveLink, isImageSrc, isUnsafe } from "../../../linkRules";
import { resolveCta } from "./CtaButton";
import SectionRenderer from "./SectionRenderer";

const UNSAFE = ["javascript:alert(1)", "JaVaScRiPt:alert(1)", " javascript:alert(1)", "java\nscript:alert(1)", "data:text/html,x", "vbscript:x"]; // eslint-disable-line no-script-url

test.each([...UNSAFE, "//evil.example", "/\\evil.example", "https://u:p@example.com/", "ftp://x.example", "#Bad Anchor", "", null])("%p is no link and no image", (url) => {
  expect(resolveLink(url)).toBeNull();
  expect(isImageSrc(url)).toBe(false);
});
test.each(UNSAFE)("%p is unsafe", (url) => expect(isUnsafe(url)).toBe(true));
test.each(["", null, "example.com", "/library", "mailto:a@example.com"])("%p is not unsafe", (url) => expect(isUnsafe(url)).toBe(false));

test("links", () => {
  expect(resolveLink("/p/x")).toEqual({ href: "/p/x", external: false });
  expect(resolveLink("#zapis")).toEqual({ href: "#zapis", external: false });
  expect(resolveLink("https://example.com/")).toEqual({ href: "https://example.com/", external: true });
});

// The table of CtaLinkResolverTests in the API.
test("a button resolves like the API's CtaLinkResolver", () => {
  expect(resolveCta({ mode: "Register" }, true).href).toBe("/account/register");
  expect(resolveCta({ mode: "Subscribe" }, true).href).toBe("/subscribe");
  expect(resolveCta({ mode: "Subscribe" }, false).href).toBe("/account/register");
  expect(resolveCta({ mode: "ScrollToSection", sectionAnchor: "zapis" }, true)).toEqual({ href: "#zapis", external: false });
  expect(resolveCta({ mode: "BookCall", target: "https://example.com/a" }, true)).toEqual({ href: "https://example.com/a", external: true });
  expect(resolveCta({ mode: "ExternalUrl", target: "/library" }, true)).toEqual({ href: "/library", external: false });
  expect(resolveCta({ mode: "ExternalUrl", target: UNSAFE[3] }, true)).toEqual({ href: "#", external: false });
});

test("older sections drop an unsafe address", () => {
  render(<SectionRenderer sections={[{ type: "footer", columns: [{ links: [{ label: "L", url: UNSAFE[0] }] }] }, { type: "logoStrip", logos: [{ imageUrl: "/a.png", url: UNSAFE[0] }] }]} />);
  expect(screen.getAllByRole("link").map((a) => a.getAttribute("href"))).toEqual(["#"]);
});
