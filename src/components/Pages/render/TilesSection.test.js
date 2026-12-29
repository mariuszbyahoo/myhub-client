import { render, screen } from "@testing-library/react";
import SectionRenderer from "./SectionRenderer";
import { resolveLink } from "../../../linkRules";

const tiles = (...items) => [{ type: "tiles", heading: "Kursy", items }];
const tile = (patch) => ({ title: "Course", priceLabel: "997 zł", ctaLabel: "Zobacz kurs", url: "https://example.com/a", ...patch });

describe("TilesSection", () => {
  test("renders title, price and an external link in a new tab", () => {
    render(<SectionRenderer sections={tiles(tile())} />);
    expect(screen.getByRole("heading", { name: "Kursy" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Course" })).toBeInTheDocument();
    expect(screen.getByText("997 zł")).toBeInTheDocument();
    const link = screen.getByRole("link", { name: "Zobacz kurs" });
    expect(link).toHaveAttribute("href", "https://example.com/a");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link.getAttribute("rel")).toContain("noopener");
  });

  test.each(["", null, undefined])("an empty priceLabel (%p) renders no price line", (priceLabel) => {
    const { container } = render(<SectionRenderer sections={tiles(tile({ priceLabel }))} />);
    expect(container.querySelector(".pt-tile-price")).toBeNull();
    expect(screen.getByRole("link")).toBeInTheDocument();
  });

  test.each(["javascript:alert(1)", "JaVaScRiPt:alert(1)", "java\nscript:alert(1)", "data:text/html,x", "vbscript:x", "ftp://example.com/", "//example.com/x", "/\\example.com", "https://u:p@example.com/", "", null])(
    "%p is never a link",
    (url) => {
      expect(resolveLink(url)).toBeNull();
      render(<SectionRenderer sections={tiles(tile({ url }))} />);
      expect(screen.queryByRole("link")).toBeNull();
      expect(screen.getByText("Course")).toBeInTheDocument();
    }
  );

  test("a page on this site opens in the same tab", () => {
    render(<SectionRenderer sections={tiles(tile({ url: "/p/course" }))} />);
    expect(screen.getByRole("link")).toHaveAttribute("href", "/p/course");
    expect(screen.getByRole("link")).not.toHaveAttribute("target");
  });

  test("the picture is optional, and only https or a path on this site", () => {
    const { container } = render(
      <SectionRenderer sections={tiles(tile(), tile({ imageUrl: "/brand/courses/a.jpg" }), tile({ imageUrl: "data:image/svg+xml,x" }), tile({ imageUrl: "//evil.example/a.jpg" }))} />
    );
    expect([...container.querySelectorAll("img")].map((i) => i.getAttribute("src"))).toEqual(["/brand/courses/a.jpg"]);
  });
});
