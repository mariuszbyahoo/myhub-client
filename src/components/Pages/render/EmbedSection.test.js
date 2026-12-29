import { render, screen } from "@testing-library/react";
import { EmbedSection } from "./sections";

describe("EmbedSection", () => {
  const url = "https://mariuszbyahoo.github.io/orderbook-replay/";

  test("renders a sandboxed, titled, lazy iframe", () => {
    render(<EmbedSection section={{ type: "embed", heading: "Demo", url, title: "Order Book Replay", height: 1000, caption: "Source on GitHub" }} />);
    const frame = screen.getByTitle("Order Book Replay");
    expect(frame.tagName).toBe("IFRAME");
    expect(frame.getAttribute("src")).toBe(url);
    expect(frame.getAttribute("sandbox")).toBe("allow-scripts allow-same-origin");
    expect(frame.getAttribute("loading")).toBe("lazy");
    expect(frame.getAttribute("referrerpolicy")).toBe("no-referrer");
    expect(frame.getAttribute("height")).toBe("1000");
    expect(screen.getByText("Demo")).toBeInTheDocument();
    expect(screen.getByText("Source on GitHub")).toBeInTheDocument();
  });

  test("clamps height", () => {
    render(<EmbedSection section={{ type: "embed", url, title: "T", height: 99999 }} />);
    expect(screen.getByTitle("T").getAttribute("height")).toBe("2000");
  });

  test.each(["http://example.com/", "javascript:alert(1)", "", "not a url", "https://u:p@example.com/"])(
    "refuses non-https or credentialed URL %p",
    (bad) => {
      const { container } = render(<EmbedSection section={{ type: "embed", url: bad, title: "T" }} />);
      expect(container.querySelector("iframe")).toBeNull();
      expect(screen.getByText(/no valid https URL/)).toBeInTheDocument();
    },
  );
});
