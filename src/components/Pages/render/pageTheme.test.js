import { act, render, screen } from "@testing-library/react";
import { MemoryRouter, Routes, Route, useNavigate } from "react-router-dom";
import PageViewRoute from "./PageViewRoute";

jest.mock("../../Account/AuthContext", () => ({
  useAuth: () => ({ isAuthenticated: false, userEmail: "", userRole: "", login: () => {}, logout: () => {} }),
}));
jest.mock("../../ConsentContext/ConsentContext", () => ({ useConsent: () => ({ showConsentPopup: false, acceptCookies: () => {} }) }));
jest.mock("../../Admin/AdminPanel", () => () => null);
jest.mock("../../Footer", () => () => <footer>footer</footer>);
jest.mock("../../Announcements/AnnouncementsBell", () => () => null);
const MyHubShell = require("../../MyHub/MyHubShell").default;

const DOCS = {
  own: { slug: "own", layout: "landing", theme: { tokens: { "--c-gold": "#ff7a1f", "--c-surface-0": "URL(x)", "--evil": "red" } }, sections: [{ type: "sectionBand", title: "Own", anchorId: "top" }, { type: "richText", body: "[up](#top)" }] },
  plain: { slug: "plain", layout: "standard", theme: null, sections: [{ type: "sectionBand", title: "Plain" }] },
};
let docFetches;
beforeEach(() => {
  docFetches = [];
  global.fetch = jest.fn((url) => {
    const slug = String(url).match(/\/pages\/([^/]+)\/doc/)?.[1];
    if (slug) docFetches.push(slug);
    return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(slug ? DOCS[slug] : []) });
  });
});

const Go = () => { const navigate = useNavigate(); return <button type="button" onClick={() => navigate("/p/plain")}>go</button>; };
const open = async (at) => {
  await act(async () => {
    render(<MemoryRouter initialEntries={[at]}><MyHubShell><Go /><Routes><Route path="/p/:slug" element={<PageViewRoute />} /></Routes></MyHubShell></MemoryRouter>);
  });
};
const page = () => document.querySelector(".pt-page");

test("a page's theme sits on the page container only, and is gone on the next page", async () => {
  await open("/p/own");
  expect(page().style.getPropertyValue("--c-gold")).toBe("#ff7a1f");
  expect(page().style.getPropertyValue("--c-surface-0")).toBe("");
  expect(page().style.getPropertyValue("--evil")).toBe("");
  expect(page()).toHaveClass("pt-themed", "pt-landing");
  const carriers = [...document.querySelectorAll("[style]"), document.body].filter((e) => e.style.getPropertyValue("--c-gold"));
  expect(carriers).toEqual([page()]);

  await act(async () => { screen.getByText("go").click(); });
  expect(screen.getByText("Plain")).toBeInTheDocument();
  expect(page()).not.toHaveAttribute("style");
  expect(page()).not.toHaveClass("pt-themed");
});

test("landing hides the navigation, keeps logo and footer, and loads the page once", async () => {
  await open("/p/own");
  expect(screen.queryByRole("navigation")).toBeNull();
  expect(document.querySelector(".mh-landing-head a")).toHaveAttribute("href", "/library");
  expect(screen.getByText("footer")).toBeInTheDocument();
  expect(docFetches).toEqual(["own"]); // the change of chrome did not remount the page

  await act(async () => { screen.getByText("go").click(); });
  expect(screen.getAllByRole("navigation").length).toBeGreaterThan(0);
  expect(document.querySelector(".mh-landing-head")).toBeNull();
});

test("an address with #anchor scrolls once the sections are there", async () => {
  const scrolled = [];
  Element.prototype.scrollIntoView = function scroll() { scrolled.push(this.id); };
  await open("/p/own#top");
  expect(scrolled).toEqual(["top"]);
  // Links stay on this page although index.html has <base href="/">, and work more than once.
  const link = screen.getByRole("link", { name: "up" });
  expect(link).toHaveAttribute("href", "/p/own#top");
  await act(async () => { link.click(); });
  await act(async () => { link.click(); });
  expect(scrolled).toEqual(["top", "top", "top"]);
  expect(docFetches).toEqual(["own"]);
  delete Element.prototype.scrollIntoView;
});
