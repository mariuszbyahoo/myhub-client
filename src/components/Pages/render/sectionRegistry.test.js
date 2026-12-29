import { render } from "@testing-library/react";
import { SECTION_TYPES } from "../PagesAdmin";
import { sectionRegistry } from "./sectionRegistry";
import SectionRenderer from "./SectionRenderer";

// ── Anti-drift contract: the CSR registry must cover every section type the engine can emit ─────────────
// SECTION_TYPES is already asserted (in PagesAdmin.helpers.test.js) to match the backend [JsonDerivedType]
// discriminator names, so covering SECTION_TYPES here transitively guarantees every backend type has a
// React component — any page can be InAppCsr and render fully.
describe("SectionRenderer registry parity", () => {
  test("every engine/editor section type has a component in the registry", () => {
    const missing = SECTION_TYPES.map((s) => s.type).filter((t) => !sectionRegistry[t]);
    expect(missing).toEqual([]);
  });

  test("registry has no components for unknown types (no drift the other way)", () => {
    const known = new Set(SECTION_TYPES.map((s) => s.type));
    const extra = Object.keys(sectionRegistry).filter((t) => !known.has(t));
    expect(extra).toEqual([]);
  });

  test("each registry entry is a function component", () => {
    for (const type of Object.keys(sectionRegistry)) {
      expect(typeof sectionRegistry[type]).toBe("function");
    }
  });
});

describe("SectionRenderer robustness", () => {
  test("an unknown section type renders nothing and warns (never crashes)", () => {
    const warn = jest.spyOn(console, "warn").mockImplementation(() => {});
    const { container } = render(<SectionRenderer sections={[{ type: "definitelyNotAType" }]} />);
    expect(container.firstChild).toBeNull();
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  test("non-array sections renders nothing", () => {
    const { container } = render(<SectionRenderer sections={undefined} />);
    expect(container.firstChild).toBeNull();
  });
});
