import { useState } from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import PageThemeEditor from "./PageThemeEditor";
import PagesAdmin, { SECTION_TYPES, makeDefaultSection } from "./PagesAdmin";

jest.mock("../Account/authSession", () => ({ authFetch: (...a) => global.fetch(...a) }));

test("preset, override and reset; nothing chosen is null", () => {
  let theme;
  const Host = () => { const [t, setT] = useState(null); theme = t; return <PageThemeEditor theme={t} onChange={setT} />; };
  render(<Host />);
  fireEvent.change(screen.getByLabelText("Theme preset"), { target: { value: "Editorial" } });
  expect(theme).toEqual({ preset: "Editorial" });
  fireEvent.change(screen.getByLabelText("--c-gold"), { target: { value: "#ff7a1f" } });
  expect(theme).toEqual({ preset: "Editorial", tokens: { "--c-gold": "#ff7a1f" } });
  fireEvent.click(screen.getByLabelText("All colours and fonts"));
  fireEvent.change(screen.getByLabelText(/Heading font/), { target: { value: "Unbounded, sans-serif" } });
  expect(theme.tokens["--font-display"]).toBe("Unbounded, sans-serif");
  fireEvent.change(screen.getByLabelText(/Heading font/), { target: { value: "" } });
  fireEvent.click(screen.getByLabelText("Reset --c-gold to preset"));
  fireEvent.change(screen.getByLabelText("Theme preset"), { target: { value: "" } });
  expect(theme).toBeNull();
});

const reply = (status, body) => Promise.resolve({ ok: status < 300, status, json: () => Promise.resolve(body), text: () => Promise.resolve(body) });
const openEditor = async (sections) => {
  const calls = [];
  global.fetch = jest.fn((url, o = {}) => {
    calls.push([o.method || "GET", o.body]);
    if (url.endsWith("/admin/pages")) return reply(200, [{ slug: "x", title: "X" }]);
    if (url.endsWith("/inquiries")) return reply(200, [{ id: "1", sectionId: "inquiry", createdUtc: "2026-12-19T08:00:00Z", values: { fullName: "Jan" } }]);
    if (url.endsWith("/promo-films")) return reply(200, []);
    if (o.method === "PUT") return reply(400, "Section 0 (hero): badge can be at most 40 characters.");
    if (url.endsWith("/draft")) return reply(200, { title: "X", layout: "landing", theme: { preset: "Minimal" }, sections });
    return reply(204, "");
  });
  await act(async () => { render(<PagesAdmin />); });
  await act(async () => { fireEvent.click(screen.getByText("Open")); });
  return calls;
};

test("every section type has a form, and a page with an internal form lists its inquiries", async () => {
  await openEditor(SECTION_TYPES.map(({ type }) => makeDefaultSection(type)));
  expect(screen.getAllByText("Anchor id (optional, for #links)")).toHaveLength(SECTION_TYPES.length);
  expect(screen.queryByText(/Unsupported section type/)).toBeNull();
  expect(screen.getByText("fullName: Jan")).toBeInTheDocument();
});

test("meta carries theme and layout, and a refusal is shown in the API's words", async () => {
  const calls = await openEditor([]);
  await act(async () => { fireEvent.click(screen.getByText("Save draft")); });
  expect(screen.getByText("Save failed (400): Section 0 (hero): badge can be at most 40 characters.")).toBeInTheDocument();
  await act(async () => { fireEvent.click(screen.getByText("Save page meta")); });
  expect(JSON.parse(calls.find(([m]) => m === "PATCH")[1])).toMatchObject({ layout: "landing", theme: { preset: "Minimal" } });
});
