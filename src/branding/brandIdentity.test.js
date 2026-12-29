import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import brand from "./brand";
import { applyBrandingHead, resolveBrandIdentity } from "./brandIdentity";
import BrandingProvider, { CUSTOM_BRAND_CLASS } from "./BrandingProvider";
import { createBrandTheme } from "./muiTheme";
import { resolveBrandingTokens, THEME_PRESETS } from "./presets";
import { normalizeBranding } from "../components/Config/branding";
import { PublicConfigProvider } from "../components/Config/PublicConfigContext";
import { HeroSection, cssImage } from "../components/Pages/render/sections";
import { AccountScreen } from "../components/Account/accountRoutes";

const KIT = {
  siteName: "Studio Alfa",
  logoUrl: "/brand/logo.png",
  faviconUrl: "/brand/favicon-64.png",
  appleTouchIconUrl: "/brand/favicon-180.png",
  heroImageUrl: "/brand/hero.jpg",
  heroImageMobileUrl: "/brand/hero-m.jpg",
  tokenOverrides: { "--c-gold": "#a99b7e", "--font-display": "Sancreek, serif", "--font-body": '"Source Sans 3", sans-serif' },
};
const under = (branding, children) => (
  <PublicConfigProvider value={{ branding }}>
    <BrandingProvider><MemoryRouter>{children}</MemoryRouter></BrandingProvider>
  </PublicConfigProvider>
);

const HEAD = '<link rel="icon" href="/favicon.ico"><link rel="apple-touch-icon" href="/logo192.png"><title>MyHub</title>';
beforeEach(() => { document.head.innerHTML = HEAD; });
afterEach(() => { document.body.removeAttribute("style"); document.body.className = ""; });

describe("resolveBrandIdentity", () => {
  test("the slice wins, and its logo never falls back to MyHub's", () => {
    expect(resolveBrandIdentity(normalizeBranding(KIT))).toEqual({
      siteName: "Studio Alfa", logo: "/brand/logo.png", logoFallback: "", icon: "/brand/logo.png",
    });
  });

  test.each([undefined, null, {}, { siteName: "  ", logoUrl: "" }])("an empty slice (%p) is MyHub", (raw) => {
    expect(resolveBrandIdentity(normalizeBranding(raw))).toEqual({
      siteName: brand.siteName, logo: brand.logo, logoFallback: brand.logoFallback, icon: brand.icon,
    });
  });
});

describe("document head", () => {
  test("title and icons follow the slice", () => {
    render(under(KIT, null));
    expect(document.title).toBe("Studio Alfa");
    expect(document.querySelector('link[rel="icon"]').getAttribute("href")).toBe("/brand/favicon-64.png");
    expect(document.querySelector('link[rel="apple-touch-icon"]').getAttribute("href")).toBe("/brand/favicon-180.png");
    expect(document.body).toHaveClass(CUSTOM_BRAND_CLASS);
  });

  test("a default instance's head and body class are untouched", () => {
    render(under(undefined, null));
    expect(document.head.innerHTML).toBe(HEAD);
    expect(document.body).not.toHaveClass(CUSTOM_BRAND_CLASS);
  });

  test("a missing link element is created", () => {
    document.head.innerHTML = "";
    applyBrandingHead(document, normalizeBranding(KIT));
    expect(document.querySelectorAll("link")).toHaveLength(2);
  });
});

test("the account screens carry the instance's logo and name", () => {
  render(under(KIT, <AccountScreen><p>screen</p></AccountScreen>));
  const logo = screen.getByAltText("Studio Alfa");
  expect(logo).toHaveAttribute("src", "/brand/logo.png");
});

describe("fonts in the MUI theme", () => {
  test("overridden stacks reach body and h1-h5, not h6", () => {
    const { typography } = createBrandTheme(resolveBrandingTokens(normalizeBranding(KIT)));
    expect(typography.fontFamily).toBe('"Source Sans 3", sans-serif');
    expect(typography.h5.fontFamily).toBe("Sancreek, serif");
    expect(typography.h6.fontFamily).toBe('"Source Sans 3", sans-serif');
  });

  test("without an override MUI keeps its own typography", () => {
    expect(createBrandTheme(THEME_PRESETS.Editorial).typography.fontFamily).toMatch(/^"?Roboto/);
  });
});

describe("hero picture", () => {
  const hero = (branding, section) => {
    const { container } = render(under(branding, <HeroSection section={{ heading: "H", ...section }} />));
    return container.querySelector(".pt-hero");
  };

  test("the branding hero fills in, with its phone crop", () => {
    const el = hero(KIT, {});
    expect(el).toHaveClass("pt-hero-bg", "pt-hero-brand");
    expect(el.style.getPropertyValue("--pt-hero-img")).toBe("url('/brand/hero.jpg')");
    expect(el.style.getPropertyValue("--pt-hero-img-mobile")).toBe("url('/brand/hero-m.jpg')");
  });

  test("the page's own picture wins and brings no foreign phone crop", () => {
    const el = hero(KIT, { backgroundImageKey: "https://cdn.example/bg.jpg" });
    expect(el.style.getPropertyValue("--pt-hero-img")).toBe("url('https://cdn.example/bg.jpg')");
    expect(el).not.toHaveClass("pt-hero-brand");
    expect(el.style.getPropertyValue("--pt-hero-img-mobile")).toBe("");
  });

  test("no picture anywhere: the plain hero", () => {
    expect(hero(undefined, {})).not.toHaveClass("pt-hero-bg");
  });

  test.each(["//evil.example/x", "javascript:x", "/x') ; background:red", "x.jpg", null])("cssImage refuses %p", (u) => {
    expect(cssImage(u)).toBeNull();
  });
});
