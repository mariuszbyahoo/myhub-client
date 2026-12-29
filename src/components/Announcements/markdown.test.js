import { render, screen } from "@testing-library/react";
import { joinSoftWrapped, parseBlocks, renderMarkdown, safeHref } from "./markdown";

// The announcement body renderer. Admin-authored is NOT trusted input, so the security properties are
// tested first and hardest: nothing an author can type may become markup or an executable URL.

describe("raw HTML is never interpreted", () => {
  const renderBody = (md) => render(<div data-testid="body">{renderMarkdown(md)}</div>);

  test("a <script> tag renders as literal text, not as an element", () => {
    renderBody('Hello <script>window.pwned = 1</script> world');
    // The characters survive as text...
    expect(screen.getByTestId("body")).toHaveTextContent("<script>window.pwned = 1</script>");
    // ...but no script element was ever created.
    expect(document.querySelector("script")).toBeNull();
    expect(window.pwned).toBeUndefined();
  });

  test("an <img onerror> payload cannot create an element", () => {
    renderBody('<img src=x onerror="window.pwned = 1">');
    expect(screen.getByTestId("body").querySelector("img")).toBeNull();
    expect(window.pwned).toBeUndefined();
  });

  test("an <iframe> is inert text", () => {
    renderBody('<iframe src="https://evil.example"></iframe>');
    expect(document.querySelector("iframe")).toBeNull();
  });

  test("the renderer never emits an HTML string — nothing to sanitise, nothing to miss", () => {
    // Every node it returns is a React element or a plain string; if anyone ever swaps in
    // dangerouslySetInnerHTML, this assertion is the tripwire.
    const nodes = renderMarkdown("# Hi\n\n<b>not bold</b>");
    const props = JSON.stringify(nodes, (key, value) => (key === "_owner" ? undefined : value));
    expect(props).not.toContain("dangerouslySetInnerHTML");
  });
});

describe("safeHref — the one place a string could still execute", () => {
  test("http, https and mailto are allowed", () => {
    expect(safeHref("https://example.com/a-b?c=1")).toBe("https://example.com/a-b?c=1");
    expect(safeHref("http://example.com")).toBe("http://example.com");
    expect(safeHref("mailto:someone@example.com")).toBe("mailto:someone@example.com");
  });

  test("hyphens and query strings survive (a naive control-character check used to eat them)", () => {
    expect(safeHref("https://my-hub.example.com/some-page?a=1&b=2")).toBeTruthy();
  });

  test("javascript:, data: and vbscript: are refused", () => {
    expect(safeHref("javascript:alert(1)")).toBeNull();
    expect(safeHref("JaVaScRiPt:alert(1)")).toBeNull();
    expect(safeHref("data:text/html;base64,PHNjcmlwdD4=")).toBeNull();
    expect(safeHref("vbscript:msgbox(1)")).toBeNull();
  });

  test("a scheme split by a control character or space is refused, not normalised", () => {
    expect(safeHref("java\tscript:alert(1)")).toBeNull();
    expect(safeHref("java\nscript:alert(1)")).toBeNull();
    expect(safeHref("java script:alert(1)")).toBeNull();
  });

  test("in-app relative targets are allowed", () => {
    expect(safeHref("/library")).toBe("/library");
    expect(safeHref("#section")).toBe("#section");
  });

  test("blank / non-string -> null", () => {
    for (const bad of ["", "   ", null, undefined, 7]) expect(safeHref(bad)).toBeNull();
  });

  test("a refused link keeps its TEXT but is not an anchor — information is not lost", () => {
    render(<div data-testid="body">{renderMarkdown("[click me](javascript:alert(1))")}</div>);
    expect(screen.getByTestId("body")).toHaveTextContent("click me");
    expect(screen.queryByRole("link")).toBeNull();
  });

  test("an allowed link IS an anchor, and opens safely", () => {
    render(<div>{renderMarkdown("[docs](https://example.com/docs)")}</div>);
    const link = screen.getByRole("link", { name: "docs" });
    expect(link).toHaveAttribute("href", "https://example.com/docs");
    expect(link).toHaveAttribute("rel", expect.stringContaining("noopener"));
  });
});

describe("the supported markdown subset", () => {
  test("headings, bullets, ordered lists, code fences and paragraphs are recognised", () => {
    const blocks = parseBlocks(
      "# Title\n\nsome text\n\n- one\n- two\n\n1. first\n2. second\n\n```\ncode here\n```"
    );
    expect(blocks.map((b) => b.type)).toEqual(["heading", "p", "ul", "ol", "code"]);
    expect(blocks[2].items).toEqual(["one", "two"]);
    expect(blocks[3].items).toEqual(["first", "second"]);
    expect(blocks[4].text).toBe("code here");
  });

  test("inline emphasis and code render as real elements", () => {
    const { container } = render(
      <div>{renderMarkdown("**bold** and *italic* and `code`")}</div>
    );
    expect(container.querySelector("strong")).toHaveTextContent("bold");
    expect(container.querySelector("em")).toHaveTextContent("italic");
    expect(container.querySelector("code")).toHaveTextContent("code");
  });

  test("emphasis markers inside a code span stay literal", () => {
    const { container } = render(<div>{renderMarkdown("`**not bold**`")}</div>);
    expect(container.querySelector("strong")).toBeNull();
    expect(container.querySelector("code")).toHaveTextContent("**not bold**");
  });

  test("body headings start below the dialog's own title (h3, not h1)", () => {
    const { container } = render(<div>{renderMarkdown("# Top")}</div>);
    expect(container.querySelector("h1")).toBeNull();
    expect(container.querySelector("h3")).toHaveTextContent("Top");
  });

  test("empty / null bodies render nothing at all", () => {
    expect(renderMarkdown("")).toEqual([]);
    expect(renderMarkdown(null)).toEqual([]);
    expect(renderMarkdown(undefined)).toEqual([]);
  });
});

// ───────────────────────────────────────────────────────────────────────────────────────────────────
// KAN-93. A body hard-wrapped at ~80 columns in the source used to render with a <br> in the middle of
// every sentence, and a wrapped bullet's continuation line fell OUT of its <li> and became a stray
// paragraph below the list. The prod release-note modal is the most zoomed-into visual in the product,
// so it read as a broken layout rather than as a release note.
//
// The body below is lifted from that prod announcement, wrapped exactly as it was authored.
// ───────────────────────────────────────────────────────────────────────────────────────────────────
describe("hard-wrapped source renders as flowing prose (KAN-93)", () => {
  const WRAPPED_BODY = [
    "- **No cooling-off** — the default, and the right answer if you do not sell into the EU. Buyers get",
    "access immediately and there is no refund window.",
    "- **14-day cooling-off** — required if you sell to EU consumers. Buyers get a refund window and",
    "access is delayed until they waive it.",
    "",
    "There is a small live indicator that will tie up the encoder and",
    "quietly stall everything queued behind it.",
  ].join("\n");

  const renderBody = (md) => render(<div data-testid="body">{renderMarkdown(md)}</div>);

  test("a paragraph wrapped mid-sentence is ONE flowing paragraph, with no <br> between the halves", () => {
    const { container } = renderBody("There is a small live indicator that will\ntie up the encoder.");
    expect(container.querySelectorAll("p")).toHaveLength(1);
    expect(container.querySelectorAll("br")).toHaveLength(0);
    // The wrapped halves are joined by a SPACE, not run together and not broken apart.
    expect(container.querySelector("p").textContent).toBe(
      "There is a small live indicator that will tie up the encoder."
    );
  });

  test("a wrapped bullet stays one <li>, continuation text inside it — the regression this guards", () => {
    const { container } = renderBody(WRAPPED_BODY);
    // One list, two bullets. Before the fix this was two <ul>s of one <li> each, with the
    // continuation lines orphaned into <p>s between them.
    expect(container.querySelectorAll("ul")).toHaveLength(1);
    const items = container.querySelectorAll("li");
    expect(items).toHaveLength(2);
    expect(items[0].textContent).toBe(
      "No cooling-off — the default, and the right answer if you do not sell into the EU. " +
        "Buyers get access immediately and there is no refund window."
    );
    expect(items[1].textContent).toBe(
      "14-day cooling-off — required if you sell to EU consumers. Buyers get a refund window and " +
        "access is delayed until they waive it."
    );
    // The continuation must be INSIDE the bullet, not a sibling paragraph after the list.
    expect(items[0].querySelector("strong")).toHaveTextContent("No cooling-off");
    expect(container.querySelectorAll("br")).toHaveLength(0);
  });

  test("the whole wrapped body yields one list and one trailing paragraph — nothing orphaned", () => {
    const blocks = parseBlocks(WRAPPED_BODY);
    expect(blocks.map((b) => b.type)).toEqual(["ul", "p"]);
    expect(blocks[0].items).toHaveLength(2);
    expect(blocks[1].text).toBe(
      "There is a small live indicator that will tie up the encoder and quietly stall everything queued behind it."
    );
  });

  test("an indented continuation line joins without keeping its indentation", () => {
    const { container } = renderBody("- first bullet that\n    wraps under itself");
    expect(container.querySelectorAll("li")).toHaveLength(1);
    expect(container.querySelector("li").textContent).toBe("first bullet that wraps under itself");
  });

  test("a wrapped ORDERED list item behaves the same way", () => {
    const { container } = renderBody("1. step one which is long and\nwraps here\n2. step two");
    expect(container.querySelectorAll("ol")).toHaveLength(1);
    const items = container.querySelectorAll("li");
    expect(items).toHaveLength(2);
    expect(items[0].textContent).toBe("step one which is long and wraps here");
    expect(items[1].textContent).toBe("step two");
  });

  test("a blank line still starts a new paragraph", () => {
    const { container } = renderBody("first para\nwrapped\n\nsecond para");
    const paras = container.querySelectorAll("p");
    expect(paras).toHaveLength(2);
    expect(paras[0].textContent).toBe("first para wrapped");
    expect(paras[1].textContent).toBe("second para");
  });

  test("a deliberate hard break (two trailing spaces) still renders as a break", () => {
    const { container } = renderBody("line one  \nline two");
    expect(container.querySelectorAll("p")).toHaveLength(1);
    expect(container.querySelectorAll("br")).toHaveLength(1);
    // The marker itself is not left behind as trailing whitespace.
    expect(container.querySelector("p").textContent).toBe("line oneline two");
  });

  test("a trailing backslash is the other standard hard break, and works too", () => {
    const { container } = renderBody("line one\\\nline two");
    expect(container.querySelectorAll("br")).toHaveLength(1);
    expect(container.querySelector("p").textContent).toBe("line oneline two");
  });

  test("a deliberate break inside a bullet stays inside that bullet", () => {
    const { container } = renderBody("- top of the bullet  \n  bottom of the bullet");
    expect(container.querySelectorAll("li")).toHaveLength(1);
    expect(container.querySelector("li").querySelectorAll("br")).toHaveLength(1);
  });

  test("a heading, a fence or the next bullet is never swallowed as a continuation", () => {
    const blocks = parseBlocks("- a bullet\n# Not a continuation");
    expect(blocks.map((b) => b.type)).toEqual(["ul", "heading"]);
    expect(blocks[0].items).toEqual(["a bullet"]);

    const fenced = parseBlocks("- a bullet\n```\ncode\n```");
    expect(fenced.map((b) => b.type)).toEqual(["ul", "code"]);
    expect(fenced[1].text).toBe("code");

    // A bullet list followed directly by an ordered list stays two distinct lists.
    const mixed = parseBlocks("- a bullet\n1. an ordered item");
    expect(mixed.map((b) => b.type)).toEqual(["ul", "ol"]);
  });

  test("fenced code is exempt — its line breaks are content and are kept verbatim", () => {
    const { container } = renderBody("```\nconst a = 1;\nconst b = 2;\n```");
    expect(container.querySelector("pre code").textContent).toBe("const a = 1;\nconst b = 2;");
  });

  test("raw HTML in a wrapped body is still inert (KAN-56 regression guard)", () => {
    renderBody("- a bullet whose continuation is\n<script>window.pwned = 1</script>");
    expect(document.querySelector("script")).toBeNull();
    expect(window.pwned).toBeUndefined();
    expect(screen.getByTestId("body")).toHaveTextContent("<script>window.pwned = 1</script>");
  });

  test("joinSoftWrapped: soft newlines become spaces, deliberate ones survive as \\n", () => {
    expect(joinSoftWrapped(["alpha", "beta"])).toBe("alpha beta");
    expect(joinSoftWrapped(["alpha  ", "beta"])).toBe("alpha\nbeta");
    expect(joinSoftWrapped(["alpha\\", "beta"])).toBe("alpha\nbeta");
    // A break marker on the final line has nothing to separate and adds no empty line.
    expect(joinSoftWrapped(["alpha  "])).toBe("alpha");
    expect(joinSoftWrapped([])).toBe("");
  });
});
