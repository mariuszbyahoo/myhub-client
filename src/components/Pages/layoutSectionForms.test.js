import { useState } from "react";
import { MemoryRouter } from "react-router-dom";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import "../../i18n";
import PagesAdmin, { COLUMN_BLOCK_TYPES, SECTION_TYPES, makeDefaultSection, makeItem } from "./PagesAdmin";
import {
  addBlock, blockTotal, columnCount, moveBlockToColumn, moveBlockWithin, removeBlock, updateBlock, withAppearance, withRatio,
} from "./layoutSectionForms";
import apiTypes from "./render/contract/section-types.json";

jest.mock("../Account/authSession", () => ({ authFetch: (...a) => global.fetch(...a) }));
jest.setTimeout(30000); // the editor tests render the whole page form; a loaded CI machine needs more than 5 s

const rich = (body) => ({ type: "richText", heading: "", body });
const cols = (...blocks) => ({ ...makeDefaultSection("columns"), columns: blocks.map((b) => ({ blocks: b })) });

describe("column operations", () => {
  test("a ratio fixes the number of columns", () => {
    expect(["1:1", "3:2", "2:3"].map(columnCount)).toEqual([2, 2, 2]);
    expect(columnCount("1:1:1")).toBe(3);
  });

  test("two to three columns adds an empty one; three to two keeps every block", () => {
    const three = withRatio(cols([rich("a")], [rich("b")]), "1:1:1");
    expect(three.ratio).toBe("1:1:1");
    expect(three.columns.map((c) => c.blocks.length)).toEqual([1, 1, 0]);
    const filled = cols([rich("a")], [rich("b")], [rich("c"), rich("d")]);
    const two = withRatio({ ...filled, ratio: "1:1:1" }, "3:2");
    expect(two.columns).toHaveLength(2);
    expect(two.columns[1].blocks.map((b) => b.body)).toEqual(["b", "c", "d"]);
  });

  test("a block moves within its column and between columns, to the end of the target", () => {
    const s = cols([rich("a"), rich("b"), rich("c")], [rich("x")]);
    expect(moveBlockWithin(s, 0, 0, 1).columns[0].blocks.map((b) => b.body)).toEqual(["b", "a", "c"]);
    expect(moveBlockWithin(s, 0, 0, -1)).toBe(s);
    const moved = moveBlockToColumn(s, 0, 1, 1);
    expect(moved.columns.map((c) => c.blocks.map((b) => b.body))).toEqual([["a", "c"], ["x", "b"]]);
    expect(moveBlockToColumn(s, 0, 1, 0)).toBe(s);
    expect(moveBlockToColumn(s, 0, 9, 1)).toBe(s);
    expect(blockTotal(moved)).toBe(4);
  });

  test("add, update and remove a block touch only that column", () => {
    let s = cols([], [rich("x")]);
    s = addBlock(s, 0, rich("new"));
    s = updateBlock(s, 0, 0, rich("changed"));
    expect(s.columns.map((c) => c.blocks.map((b) => b.body))).toEqual([["changed"], ["x"]]);
    expect(removeBlock(s, 1, 0).columns[1].blocks).toEqual([]);
  });

  test("appearance is written only when something is chosen, and removed when nothing is", () => {
    const s = withAppearance(rich("a"), "background", "card");
    expect(s.appearance).toEqual({ background: "card" });
    expect(withAppearance(s, "width", "wide").appearance).toEqual({ background: "card", width: "wide" });
    expect("appearance" in withAppearance(s, "background", "")).toBe(false);
  });
});

describe("defaults", () => {
  test("columns holds no columns type itself and the new types are known to the API", () => {
    expect(COLUMN_BLOCK_TYPES.some((t) => t.type === "columns")).toBe(false);
    expect(COLUMN_BLOCK_TYPES).toHaveLength(SECTION_TYPES.length - 1);
    for (const t of ["columns", "libraryPreview", "image"]) expect(apiTypes).toContain(t);
  });

  test("defaults match the API's field names, and the fixtures' keys are all there", () => {
    const keys = (o) => Object.keys(o);
    for (const [type, fixture] of [["hero", "heroRich"], ["featureGrid", "featureGridRich"], ["ctaBanner", "ctaBannerCard"],
      ["columns", "columns"], ["image", "image"], ["libraryPreview", "libraryPreview"]]) {
      let f;
      try { f = require(`./render/contract/fixtures/${fixture}.json`).section; } catch { continue; }
      const own = keys(f).filter((k) => k !== "appearance" && k !== "anchorId" && !(k in makeDefaultSection(type)));
      expect([type, own]).toEqual([type, []]);
    }
    const grid = require("./render/contract/fixtures/featureGridRich.json").section;
    expect(keys(grid.items[0]).filter((k) => !(k in makeItem.featureItem()))).toEqual([]);
    expect(makeDefaultSection("libraryPreview")).toEqual({ type: "libraryPreview", heading: "", count: 6 });
    expect(makeDefaultSection("columns")).toMatchObject({ ratio: "1:1", gap: "normal", verticalAlign: "top", mobile: "stack" });
    expect(makeDefaultSection("columns").columns).toEqual([{ blocks: [] }, { blocks: [] }]);
  });
});

const reply = (status, body) => Promise.resolve({ ok: status < 300, status, json: () => Promise.resolve(body), text: () => Promise.resolve(body) });

async function openEditor(sections, { calls = [] } = {}) {
  global.fetch = jest.fn((url, o = {}) => {
    calls.push([o.method || "GET", url, o.body]);
    if (url.endsWith("/admin/pages")) return reply(200, [{ slug: "x", title: "X" }]);
    if (url.endsWith("/promo-films")) return reply(200, []);
    if (url.includes("/Blobs/films")) return reply(200, { films: [] });
    if (o.method === "PUT") return reply(204, "");
    if (url.endsWith("/draft")) return reply(200, { title: "X", sections });
    return reply(204, "");
  });
  await act(async () => { render(<MemoryRouter><PagesAdmin /></MemoryRouter>); });
  await act(async () => { fireEvent.click(screen.getByText("Open")); });
  return calls;
}

const saved = async (calls) => {
  await act(async () => { fireEvent.click(screen.getByText("Save draft")); });
  return JSON.parse(calls.filter(([m]) => m === "PUT").pop()[2]);
};

describe("the page editor", () => {
  test("adds a columns section, switches the ratio, adds blocks and moves one to the other column", async () => {
    const calls = await openEditor([]);
    fireEvent.change(screen.getAllByRole("combobox").find((s) => s.value === "hero"), { target: { value: "columns" } });
    fireEvent.click(screen.getByText("+ Add section"));

    fireEvent.change(screen.getByLabelText("Add a block to column 1"), { target: { value: "hero" } });
    fireEvent.change(screen.getByLabelText("Add a block to column 2"), { target: { value: "libraryPreview" } });
    fireEvent.change(screen.getByLabelText("Column widths"), { target: { value: "3:2" } });
    let doc = await saved(calls);
    expect(doc).toHaveLength(1);
    expect(doc[0]).toMatchObject({ type: "columns", ratio: "3:2" });
    expect(doc[0].columns.map((c) => c.blocks.map((b) => b.type))).toEqual([["hero"], ["libraryPreview"]]);

    const col1 = screen.getByRole("group", { name: "Column 1" });
    fireEvent.click(within(col1).getByLabelText("Move to the next column"));
    doc = await saved(calls);
    expect(doc[0].columns.map((c) => c.blocks.map((b) => b.type))).toEqual([[], ["libraryPreview", "hero"]]);

    fireEvent.change(screen.getByLabelText("Column widths"), { target: { value: "1:1:1" } });
    expect((await saved(calls))[0].columns).toHaveLength(3);
  });

  test("a column offers every type but columns, and shows each block's own form", async () => {
    await openEditor([cols([{ ...makeDefaultSection("image"), alt: "A cat" }], [])]);
    const add = screen.getByLabelText("Add a block to column 2");
    const offered = within(add).getAllByRole("option").map((o) => o.value).filter(Boolean);
    expect(offered).toEqual(COLUMN_BLOCK_TYPES.map((t) => t.type));
    expect(offered).not.toContain("columns");
    expect(screen.getByDisplayValue("A cat")).toBeInTheDocument();
  });

  test("appearance options are on every section and written under `appearance`", async () => {
    const calls = await openEditor([rich("hello")]);
    fireEvent.change(screen.getByLabelText("Background"), { target: { value: "accentCard" } });
    fireEvent.change(screen.getByLabelText("Text alignment"), { target: { value: "center" } });
    expect((await saved(calls))[0].appearance).toEqual({ background: "accentCard", align: "center" });
    fireEvent.change(screen.getByLabelText("Background"), { target: { value: "" } });
    fireEvent.change(screen.getByLabelText("Text alignment"), { target: { value: "" } });
    expect("appearance" in (await saved(calls))[0]).toBe(false);
  });

  test("hero, feature card and banner fields are written with the API's names", async () => {
    const hero = { ...makeDefaultSection("hero"), heading: "H" };
    const grid = { ...makeDefaultSection("featureGrid"), items: [{ ...makeItem.featureItem(), title: "T" }] };
    const banner = { ...makeDefaultSection("ctaBanner"), heading: "B" };
    const calls = await openEditor([hero, grid, banner]);

    fireEvent.change(screen.getByLabelText(/^Eyebrow \(optional\)/), { target: { value: "Live showcase" } });
    fireEvent.change(screen.getByLabelText("Title style"), { target: { value: "outline" } });
    fireEvent.click(screen.getAllByLabelText("Has secondary link")[0]);
    fireEvent.click(screen.getByLabelText("Has picture beside the text"));

    fireEvent.change(screen.getAllByLabelText(/^Badge \(optional\)/).pop(), { target: { value: "1" } }); // the hero has a badge too
    fireEvent.change(screen.getByLabelText(/^Note \(optional\)/), { target: { value: "A note" } });
    fireEvent.click(screen.getByLabelText("The whole card is a link"));
    fireEvent.change(screen.getByLabelText("Link URL"), { target: { value: "/library" } });
    fireEvent.change(screen.getByLabelText("Link label"), { target: { value: "Open" } });

    fireEvent.change(screen.getByLabelText("Banner style"), { target: { value: "card" } });
    fireEvent.change(screen.getByLabelText("Banner layout"), { target: { value: "inline" } });

    const [h, g, b] = await saved(calls);
    expect(h).toMatchObject({ eyebrow: "Live showcase", titleStyle: "outline", media: { imageUrl: "", alt: "" } });
    expect(h.secondaryCta).toMatchObject({ mode: "BookCall" });
    expect(g.items[0]).toMatchObject({ badge: "1", note: "A note", link: { url: "/library", label: "Open" } });
    expect(b).toMatchObject({ variant: "card", layout: "inline" });
  });

  test("an emptied badge goes back to null, not an empty string", async () => {
    const calls = await openEditor([{ ...makeDefaultSection("featureGrid"), items: [{ ...makeItem.featureItem(), title: "T", badge: "1" }] }]);
    fireEvent.change(screen.getByLabelText(/^Badge \(optional\)/), { target: { value: "" } });
    expect((await saved(calls))[0].items[0].badge).toBeNull();
  });

  test("the live preview shows the unsaved editor state, drawn by the public renderer, and can be hidden", async () => {
    await openEditor([{ ...rich("Hello **world**"), heading: "Unsaved heading" }]);
    expect(screen.queryByRole("region", { name: "Page preview" })).toBeNull();
    fireEvent.click(screen.getByLabelText("Show live preview"));
    const preview = screen.getByRole("region", { name: "Page preview" });
    expect(within(preview).getByText("Unsaved heading")).toBeInTheDocument();
    fireEvent.change(screen.getAllByLabelText("Heading")[0], { target: { value: "Edited heading" } });
    expect(within(preview).getByText("Edited heading")).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText("Show live preview"));
    expect(screen.queryByRole("region", { name: "Page preview" })).toBeNull();
  });

  test("the labels follow the language", async () => {
    const i18n = require("../../i18n").default;
    await act(async () => { await i18n.changeLanguage("pl"); });
    try {
      await openEditor([cols([], [])]);
      expect(screen.getByLabelText("Szerokości kolumn")).toBeInTheDocument();
      expect(screen.getByRole("group", { name: "Kolumna 1" })).toBeInTheDocument();
      expect(screen.getAllByText("Wygląd").length).toBeGreaterThan(0);
    } finally {
      await act(async () => { await i18n.changeLanguage("en"); });
    }
  });
});
