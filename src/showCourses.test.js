import { act, render, screen } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import App from "./App";

// branding.layout.showCourses, end to end through the real app: the nav entry, both course routes and the
// shell's catalogue request. Screens are stubbed; which one is mounted is the point.
jest.mock("./components/Collections/CollectionsCatalog", () => () => <div data-testid="catalogue" />);
jest.mock("./components/Collections/CollectionPage", () => () => <div data-testid="course" />);
jest.mock("./components/Library/LibraryHome", () => () => <div data-testid="library" />);

let originalFetch;
let answerConfig;

const json = (body, status = 200) => ({ ok: status < 400, status, json: () => Promise.resolve(body) });

beforeEach(() => {
  document.cookie = "CookieConsent=true; path=/";
  originalFetch = global.fetch;
  const config = new Promise((resolve) => {
    answerConfig = (layout) => resolve(json({ branding: { layout } }));
  });
  global.fetch = jest.fn((input) => {
    const url = String(input?.url ?? input);
    if (url.endsWith("/Settings/public")) return config;
    if (url.endsWith("/Collections")) return Promise.resolve(json([{ id: "c1", name: "Kurs" }]));
    return Promise.resolve(json(null, 404));
  });
});

afterEach(() => {
  global.fetch = originalFetch;
});

const Where = () => <output data-testid="path">{useLocation().pathname}</output>;
const open = async (path) => {
  await act(async () => {
    render(<MemoryRouter initialEntries={[path]}><App /><Where /></MemoryRouter>);
  });
};
const settle = (layout) => act(async () => { answerConfig(layout); });
const path = () => screen.getByTestId("path").textContent;
const catalogueRequests = () => global.fetch.mock.calls.filter(([i]) => String(i?.url ?? i).endsWith("/Collections"));
const courseLinks = () => [...document.querySelectorAll('a[href="/collections"]')];

describe.each([["/collections", "catalogue"], ["/collections/c1", "course"]])("%s", (route, screenId) => {
  test("off: redirects to the library", async () => {
    await open(route);
    await settle({ showCourses: false });
    expect(await screen.findByTestId("library")).toBeInTheDocument();
    expect(path()).toBe("/library");
    expect(screen.queryByTestId(screenId)).not.toBeInTheDocument();
  });

  test.each([[{ showCourses: true }], [{}]])("on (%j): opens", async (layout) => {
    await open(route);
    await settle(layout);
    expect(await screen.findByTestId(screenId)).toBeInTheDocument();
    expect(path()).toBe(route);
  });

  test("while the configuration loads: neither the screen nor a redirect", async () => {
    await open(route);
    expect(screen.queryByTestId(screenId)).not.toBeInTheDocument();
    expect(path()).toBe(route);
    expect(catalogueRequests()).toHaveLength(0);
  });
});

test("off: no nav entry and no catalogue request", async () => {
  await open("/library");
  await settle({ showCourses: false });
  expect(courseLinks()).toHaveLength(0);
  expect(catalogueRequests()).toHaveLength(0);
});

test("on: one catalogue request, and the nav entry appears", async () => {
  await open("/library");
  await settle({ showCourses: true });
  expect(courseLinks().length).toBeGreaterThan(0);
  expect(catalogueRequests()).toHaveLength(1);
});
