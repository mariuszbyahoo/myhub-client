import { MemoryRouter } from "react-router-dom";
import { act, render, screen, within } from "@testing-library/react";
import SectionRenderer from "./SectionRenderer";
import { blockClasses, columnsTemplate } from "./blockClasses";
import { registerAppRoutes } from "./DocLink";

jest.mock("../../Account/authSession", () => ({ authFetch: (...a) => global.fetch(...a) }));

const page = (sections) => <MemoryRouter><SectionRenderer sections={sections} slug="x" /></MemoryRouter>;
const draw = async (sections) => {
  let view;
  await act(async () => { view = render(page(sections)); });
  return view;
};
const rich = (body, extra = {}) => ({ type: "richText", heading: "", body, ...extra });
const films = (n) => ({ films: Array.from({ length: n }, (_, i) => ({ id: `f${i}`, name: `Film ${i}`, thumbnailUrl: "", isPublic: i % 2 === 0 })) });
const reply = (body, ok = true) => Promise.resolve({ ok, status: ok ? 200 : 500, json: () => Promise.resolve(body) });

beforeEach(() => { global.fetch = jest.fn(() => reply(films(0))); });

describe("appearance options and anchors (every section)", () => {
  test("classes come only from allowed values", () => {
    expect(blockClasses({ type: "richText" })).toBe("pt-block");
    expect(blockClasses({ anchorId: "a", appearance: { background: "accentCard", padding: "spacious", align: "center", width: "narrow" } }))
      .toBe("pt-block pt-anchor pt-bg-accent pt-pad-spacious pt-align-center pt-w-narrow");
    expect(blockClasses({ appearance: { background: "none", padding: "normal", width: "normal" } })).toBe("pt-block");
    expect(blockClasses({ appearance: { background: "red; x", padding: "<b>", align: "right", width: "full" } })).toBe("pt-block");
  });

  test("a section is wrapped, with its anchor as the id", async () => {
    const { container } = await draw([rich("Hello", { anchorId: "tour", appearance: { background: "card" } })]);
    const block = container.querySelector("#tour");
    expect(block).toHaveClass("pt-block", "pt-anchor", "pt-bg-card");
    expect(within(block).getByText("Hello")).toBeInTheDocument();
  });

  test("a document without appearance renders as before: one plain wrapper per section", async () => {
    const { container } = await draw([rich("a"), rich("b")]);
    expect(container.querySelectorAll(".pt-block")).toHaveLength(2);
    expect(container.querySelector("[class*='pt-bg-'],[class*='pt-pad-'],[class*='pt-w-'],[class*='pt-align-']")).toBeNull();
  });
});

describe("columns", () => {
  const columns = (patch = {}, ...cols) => ({ type: "columns", ratio: "3:2", gap: "large", verticalAlign: "center", mobile: "stackReversed", columns: cols.map((blocks) => ({ blocks })), ...patch });

  test("ratio becomes the grid template, and gap, alignment and mobile order become classes", async () => {
    const { container } = await draw([columns({}, [rich("left")], [rich("right")])]);
    const section = container.querySelector(".pt-columns");
    expect(section).toHaveClass("pt-gap-large", "pt-valign-center", "pt-mobile-reversed");
    expect(container.querySelector(".pt-columns-grid").style.getPropertyValue("--pt-cols")).toBe("minmax(0,3fr) minmax(0,2fr)");
    expect(container.querySelectorAll(".pt-col")).toHaveLength(2);
  });

  test.each([["1:1", "minmax(0,1fr) minmax(0,1fr)"], ["2:3", "minmax(0,2fr) minmax(0,3fr)"], ["1:1:1", "minmax(0,1fr) minmax(0,1fr) minmax(0,1fr)"], ["9:9", "minmax(0,1fr)"], [undefined, "minmax(0,1fr)"]])(
    "ratio %p -> %p", (ratio, template) => expect(columnsTemplate(ratio)).toBe(template));

  test("unknown gap, alignment and mobile values fall back to the defaults", async () => {
    const { container } = await draw([columns({ gap: "huge", verticalAlign: "x", mobile: "sideways" }, [rich("a")], [rich("b")])]);
    expect(container.querySelector(".pt-columns")).toHaveClass("pt-gap-normal", "pt-valign-top", "pt-mobile-stack");
  });

  test("each column holds its blocks in order, each in its own wrapper with its own options", async () => {
    const { container } = await draw([columns({}, [rich("one"), rich("two", { appearance: { background: "card" } })], [rich("three", { anchorId: "c" })])]);
    const [c1, c2] = container.querySelectorAll(".pt-col");
    expect(within(c1).getAllByText(/one|two/).map((n) => n.textContent)).toEqual(["one", "two"]);
    expect(c1.querySelectorAll(".pt-bg-card")).toHaveLength(1);
    expect(c2.querySelector("#c")).not.toBeNull();
  });

  test("a hero in a column is still the page's one h1; a block in a column is not a second layout level", async () => {
    await draw([columns({}, [{ type: "hero", heading: "Title", subheading: "Sub", cta: null }], [rich("x")])]);
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
  });

  test("an empty or malformed column does not crash", async () => {
    const { container } = await draw([{ type: "columns", ratio: "1:1", columns: [{ blocks: [] }, {}, null] }]);
    expect(container.querySelectorAll(".pt-col")).toHaveLength(3);
  });

  test("an unknown block type inside a column is skipped, the rest still renders", async () => {
    const warn = jest.spyOn(console, "warn").mockImplementation(() => {});
    await draw([columns({}, [{ type: "fromTheFuture" }, rich("still here")], [])]);
    expect(screen.getByText("still here")).toBeInTheDocument();
    warn.mockRestore();
  });
});

describe("libraryPreview", () => {
  test("asks for the newest N films and shows each with its Free or Members badge, linking to the library", async () => {
    global.fetch = jest.fn(() => reply(films(4)));
    await draw([{ type: "libraryPreview", heading: "Library", count: 4 }]);
    expect(global.fetch.mock.calls[0][0]).toContain("/Blobs/films?search=&pageNumber=1&pageSize=4&sort=newest");
    expect(screen.getByRole("heading", { name: "Library" })).toBeInTheDocument();
    const links = screen.getAllByRole("link");
    expect(links).toHaveLength(4);
    links.forEach((a) => expect(a).toHaveAttribute("href", "/library"));
    expect(screen.getAllByText("Free")).toHaveLength(2);
    expect(screen.getAllByText("Members")).toHaveLength(2);
    expect(screen.getByText("Film 3")).toBeInTheDocument();
  });

  test.each([[undefined, 6], [0, 3], [2, 3], [3, 3], [9, 9], [10, 9], ["7", 7]])("count %p asks for %p", async (count, asked) => {
    await draw([{ type: "libraryPreview", count }]);
    expect(global.fetch.mock.calls[0][0]).toContain(`pageSize=${asked}`);
  });

  test("never draws more than it asked for, even if the server sends more", async () => {
    global.fetch = jest.fn(() => reply(films(20)));
    await draw([{ type: "libraryPreview", count: 3 }]);
    expect(screen.getAllByRole("link")).toHaveLength(3);
  });

  test.each([["no films", () => reply(films(0))], ["a server error", () => reply({}, false)], ["a network error", () => Promise.reject(new Error("down"))]])(
    "%s -> the empty state, not a broken panel", async (_, fetcher) => {
      global.fetch = jest.fn(fetcher);
      await draw([{ type: "libraryPreview", count: 6 }]);
      expect(screen.getByText("The library is empty for now.")).toBeInTheDocument();
      expect(screen.queryAllByRole("link")).toHaveLength(0);
    });

  test("film names are text, not markup", async () => {
    global.fetch = jest.fn(() => reply({ films: [{ id: "1", name: "<img src=x onerror=alert(1)>", isPublic: true }] }));
    const { container } = await draw([{ type: "libraryPreview" }]);
    expect(screen.getByText("<img src=x onerror=alert(1)>")).toBeInTheDocument();
    expect(container.querySelector("img[onerror]")).toBeNull();
  });
});

describe("image", () => {
  test("alt and caption are rendered", async () => {
    const { container } = await draw([{ type: "image", imageUrl: "/brand/a.png", alt: "A cat", caption: "My cat" }]);
    expect(screen.getByAltText("A cat")).toHaveAttribute("src", "/brand/a.png");
    expect(container.querySelector("figcaption")).toHaveTextContent("My cat");
  });

  test.each(["javascript:alert(1)", "", null, "data:text/html,x"])("%p draws nothing", async (imageUrl) => {
    const { container } = await draw([{ type: "image", imageUrl, alt: "x" }]);
    expect(container.querySelector("img")).toBeNull();
  });
});

describe("hero", () => {
  const hero = (patch) => ({ type: "hero", heading: "Title", subheading: "Sub", cta: { label: "Go", mode: "ExternalUrl", target: "/library" }, ...patch });

  test("eyebrow, subtitle as body text, primary button and a secondary link", async () => {
    const { container } = await draw([hero({ eyebrow: "Live showcase", secondaryCta: { label: "Tour", mode: "ScrollToSection", sectionAnchor: "tour" } })]);
    expect(container.querySelector(".pt-eyebrow")).toHaveTextContent("Live showcase");
    expect(screen.getByText("Sub").tagName).toBe("P");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Title");
    expect(screen.queryAllByRole("heading", { level: 2 })).toHaveLength(0);
    expect(screen.getByRole("link", { name: "Go" })).toHaveClass("pt-btn");
    const secondary = screen.getByRole("link", { name: "Tour" });
    expect(secondary).not.toHaveClass("pt-btn");
    expect(secondary.getAttribute("href")).toMatch(/#tour$/); // the router makes it "/page#tour"
  });

  test("title style: solid by default, outline when chosen, and the old second-line rule while unset", async () => {
    let view = await draw([hero({})]);
    expect(view.container.querySelector(".pt-title-outline")).toBeNull();
    view.unmount();
    view = await draw([hero({ titleStyle: "outline" })]);
    expect(view.container.querySelector("h1")).toHaveClass("pt-title-outline");
    view.unmount();
    view = await draw([hero({ titleSecondLine: "Second" })]);
    expect(view.container.querySelector(".pt-title-outline")).toHaveTextContent("Title");
    view.unmount();
    view = await draw([hero({ titleSecondLine: "Second", titleStyle: "solid" })]);
    expect(view.container.querySelector(".pt-title-outline")).toBeNull();
  });

  test("media draws an image with alt text; a bad URL draws none", async () => {
    let view = await draw([hero({ media: { imageUrl: "/brand/a.png", alt: "Shot" } })]);
    expect(screen.getByAltText("Shot")).toBeInTheDocument();
    view.unmount();
    view = await draw([hero({ media: { imageUrl: "javascript:alert(1)", alt: "x" } })]);
    expect(view.container.querySelector(".pt-hero-media")).toBeNull();
  });
});

describe("featureGrid", () => {
  const grid = (...items) => [{ type: "featureGrid", heading: "Three", items }];

  test("a card with a link is exactly one <a> holding badge, title, body, note and the label", async () => {
    await draw(grid({ badge: "1", title: "Watch", body: "Body", note: "A note", link: { url: "/library", label: "Open the library" } }));
    const link = screen.getByRole("link");
    expect(link).toHaveAttribute("href", "/library");
    expect(link).toHaveClass("pt-feature-link");
    expect(within(link).getByRole("heading", { level: 3, name: "Watch" })).toBeInTheDocument();
    expect(within(link).getByText("A note")).toHaveClass("pt-feature-note");
    expect(within(link).getByText("1")).toHaveAttribute("aria-hidden", "true");
    expect(link).toHaveTextContent("Open the library");
    expect(link.querySelectorAll("a")).toHaveLength(0);
  });

  test("a card without a link (or with an unsafe one) is not a link", async () => {
    await draw(grid({ title: "A", body: "x" }, { title: "B", body: "y", link: { url: "javascript:alert(1)", label: "Bad" } }, { title: "C", link: { url: "/library", label: "" } }));
    expect(screen.queryAllByRole("link")).toHaveLength(0);
    expect(screen.getAllByRole("heading", { level: 3 })).toHaveLength(3);
  });

  test("an external link opens in a new tab safely", async () => {
    await draw(grid({ title: "A", link: { url: "https://example.com/x", label: "Go" } }));
    const a = screen.getByRole("link");
    expect(a).toHaveAttribute("target", "_blank");
    expect(a.getAttribute("rel")).toContain("noopener");
  });

  test("the note is plain text", async () => {
    const { container } = await draw(grid({ title: "A", note: "<b>bold</b> **x**" }));
    expect(container.querySelector(".pt-feature-note b")).toBeNull();
    expect(screen.getByText("<b>bold</b> **x**")).toBeInTheDocument();
  });
});

describe("ctaBanner", () => {
  const banner = (patch) => ({ type: "ctaBanner", heading: "Want one?", subheading: "Support", cta: { label: "Get it", mode: "ExternalUrl", target: "https://example.com/" }, ...patch });

  test.each([[undefined, "pt-cta-band"], ["band", "pt-cta-band"], ["card", "pt-cta-card"], ["plain", "pt-cta-plain"], ["sparkly", "pt-cta-band"]])(
    "variant %p -> %p", async (variant, cls) => {
      const { container } = await draw([banner({ variant })]);
      expect(container.querySelector(".pt-cta")).toHaveClass(cls);
    });

  test("layout inline adds its class; the default is stacked", async () => {
    let view = await draw([banner({ layout: "inline" })]);
    expect(view.container.querySelector(".pt-cta")).toHaveClass("pt-cta-inline");
    view.unmount();
    view = await draw([banner({})]);
    expect(view.container.querySelector(".pt-cta")).not.toHaveClass("pt-cta-inline");
  });

  test("supporting text and a secondary link are drawn; the heading is an h2", async () => {
    await draw([banner({ secondaryCta: { label: "Or read more", mode: "ExternalUrl", target: "/library" } })]);
    expect(screen.getByRole("heading", { level: 2, name: "Want one?" })).toBeInTheDocument();
    expect(screen.getByText("Support")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Get it" })).toHaveClass("pt-btn");
    expect(screen.getByRole("link", { name: "Or read more" })).not.toHaveClass("pt-btn");
  });
});

describe("links to pages only the server has (a marketing slug at /{slug})", () => {
  afterEach(() => registerAppRoutes(null));

  test("with the app's routes known, an unknown site path is a plain link, a known one stays routed", async () => {
    registerAppRoutes([{ path: "/library", element: null }, { path: "/p/:slug", element: null }]);
    await draw([{ type: "featureGrid", items: [
      { title: "Server", link: { url: "/server-only-slug", label: "Showcase" } },
      { title: "App", link: { url: "/library", label: "Library" } },
      { title: "Page", link: { url: "/p/about?x=1#y", label: "Page" } },
    ] }]);
    const marker = (name) => screen.getByRole("link", { name: new RegExp(name) });
    // A routed <Link> and a plain <a> have the same href; the plain one is told apart by a click that the router does not intercept.
    for (const name of ["Server", "App", "Page"]) expect(marker(name)).toHaveAttribute("href");
    const click = (el) => { const e = new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 }); el.dispatchEvent(e); return e.defaultPrevented; };
    expect(click(marker("Server"))).toBe(false);   // the browser follows it: the server answers
    expect(click(marker("App"))).toBe(true);       // the router handled it
    expect(click(marker("Page"))).toBe(true);
  });
});
