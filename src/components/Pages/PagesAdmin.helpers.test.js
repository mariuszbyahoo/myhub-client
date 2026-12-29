import { makeDefaultSection, makeItem, refusal, SECTION_TYPES, CTA_MODES } from "./PagesAdmin";
import { sectionRegistry } from "./render/sectionRegistry";
import apiTypes from "./render/contract/section-types.json";

// The Section[] payload the editor emits must match the backend's polymorphic contract: a "type"
// discriminator per section and the exact CtaMode member names. These lock that wire shape.
describe("Section Engine editor payload shape", () => {
  it("every addable type has a default shaped like its backend model", () => {
    const hero = makeDefaultSection("hero");
    expect(hero).toMatchObject({ type: "hero", heading: "", subheading: "", backgroundImageKey: "", cta: null });

    const rich = makeDefaultSection("richText");
    expect(rich).toMatchObject({ type: "richText", heading: "", body: "" });

    const banner = makeDefaultSection("ctaBanner");
    expect(banner.type).toBe("ctaBanner");
    expect(banner.cta).toMatchObject({ label: "", mode: "BookCall", target: "", sectionAnchor: "" });
  });

  it("SECTION_TYPES are exactly the API's types (contract/section-types.json, checked against the model there)", () => {
    expect(SECTION_TYPES.map((t) => t.type)).toEqual(apiTypes);
    expect(Object.keys(sectionRegistry).sort()).toEqual([...apiTypes].sort());
    expect(apiTypes.filter((t) => makeDefaultSection(t)?.type !== t)).toEqual([]);
  });

  // The contract fixtures are documents the API accepts: a key the editor would write that no fixture-checked model
  // knows, or the other way round, is a renamed field.
  it("new types' defaults use the API's field names", () => {
    const keys = (o) => Object.keys(o).sort();
    for (const t of ["callout", "courseOffer", "instructor", "curriculum", "cardGrid", "sectionBand", "separator"]) {
      const fixture = require(`./render/contract/fixtures/${t}.json`).section;
      expect([t, keys(fixture).filter((k) => !(k in makeDefaultSection(t)))]).toEqual([t, []]);
    }
    const form = { ...require("./render/contract/fixtures/inquiryForm.json").section, ...require("./render/contract/fixtures/inquiryFormExternal.json").section };
    expect(keys(makeDefaultSection("inquiryForm"))).toEqual(keys(form));
    expect(keys(makeItem.lesson())).toEqual(["durationMinutes", "isPreview", "title"]);
    expect(keys(makeItem.priceTier())).toEqual(["currency", "label", "minPeople", "price", "suffix"]);
  });

  it("a refusal shows what the API said", async () => {
    const res = (status, body) => ({ status, text: () => Promise.resolve(body) });
    expect(await refusal(res(400, "Section 1 (callout): heading is required."), "Save failed")).toBe("Save failed (400): Section 1 (callout): heading is required.");
    expect(await refusal(res(400, '{"title":"Bad","errors":{"a":["A is wrong."]}}'), "Save failed")).toBe("Save failed (400): A is wrong.");
    expect(await refusal(res(502, "<html>"), "Save failed")).toBe("Save failed (502).");
  });

  it("embed default matches the backend EmbedSection model", () => {
    expect(makeDefaultSection("embed")).toEqual({ type: "embed", heading: "", url: "", title: "", height: 900, caption: "" });
  });

  it("tiles default matches the backend TilesSection model", () => {
    expect(makeDefaultSection("tiles")).toEqual({ type: "tiles", heading: "", items: [] });
    expect(makeItem.tileItem()).toEqual({ title: "", priceLabel: "", ctaLabel: "", url: "", imageUrl: "" });
  });

  it("videoShowcase default is an ordered film-id list", () => {
    expect(makeDefaultSection("videoShowcase")).toMatchObject({ type: "videoShowcase", heading: "", filmIds: [] });
  });

  it("every L3c type has a default with its collection field", () => {
    expect(makeDefaultSection("featureGrid")).toMatchObject({ type: "featureGrid", items: [] });
    expect(makeDefaultSection("pricing")).toMatchObject({ type: "pricing", tiers: [] });
    expect(makeDefaultSection("testimonials")).toMatchObject({ type: "testimonials", items: [] });
    expect(makeDefaultSection("faq")).toMatchObject({ type: "faq", items: [] });
    expect(makeDefaultSection("footer")).toMatchObject({ type: "footer", columns: [], copyright: "" });
    expect(makeDefaultSection("logoStrip")).toMatchObject({ type: "logoStrip", logos: [] });
    expect(makeDefaultSection("gallery")).toMatchObject({ type: "gallery", images: [] });
  });

  it("CTA_MODES are the exact C# enum member names", () => {
    expect(CTA_MODES).toEqual(["Subscribe", "Register", "BookCall", "ExternalUrl", "ScrollToSection"]);
  });

  it("unknown type yields null (forward-compatible)", () => {
    expect(makeDefaultSection("nope")).toBeNull();
  });
});
