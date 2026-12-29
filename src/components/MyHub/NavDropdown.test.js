import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Link, Routes, Route } from "react-router-dom";
import NavDropdown from "./NavDropdown";
import { buildNavItems, categoryLabel } from "./MyHubShell";

const items = [{ id: "a", to: "/p/s/a", label: "A" }, { id: "b", to: "/p/s/b", label: "B" }];
const show = (variant = "bar", at = "/") => render(
  <MemoryRouter initialEntries={[at]}>
    <NavDropdown id="menu" label="Szkolenia" items={items} variant={variant} renderItem={(i) => <Link key={i.id} to={i.to}>{i.label}</Link>} />
    <button type="button">elsewhere</button>
    <Routes><Route path="*" element={null} /></Routes>
  </MemoryRouter>
);
const head = () => screen.getByRole("button", { name: "Szkolenia" });
const isOpen = () => {
  const open = screen.queryAllByRole("link").length === 2; // a hidden menu has no links for anybody
  expect(head()).toHaveAttribute("aria-expanded", String(open));
  return open;
};

describe.each(["bar", "bottom"])("NavDropdown (%s)", (variant) => {
  test("click opens and closes; the head names its menu", () => {
    show(variant);
    expect(isOpen()).toBe(false);
    expect(document.getElementById(head().getAttribute("aria-controls"))).not.toBeNull();
    fireEvent.click(head());
    expect(isOpen()).toBe(true);
    fireEvent.click(head());
    expect(isOpen()).toBe(false);
  });

  test("Escape closes and gives the focus back", () => {
    show(variant);
    fireEvent.click(head());
    const link = screen.getByRole("link", { name: "B" });
    link.focus();
    fireEvent.keyDown(link, { key: "Escape" });
    expect(isOpen()).toBe(false);
    expect(head()).toHaveFocus();
  });

  test("opening a page, pressing elsewhere and tabbing out close it", () => {
    show(variant);
    fireEvent.click(head());
    fireEvent.click(screen.getByRole("link", { name: "A" }));
    expect(isOpen()).toBe(false);
    expect(head()).toHaveClass("active");
    fireEvent.click(head());
    fireEvent.pointerDown(screen.getByText("elsewhere"));
    expect(isOpen()).toBe(false);
    fireEvent.click(head());
    act(() => { head().focus(); });
    act(() => { screen.getByText("elsewhere").focus(); });
    expect(isOpen()).toBe(false);
  });

  test("hover opens it; a click then keeps it open after the mouse leaves", () => {
    show(variant);
    const root = head().parentElement;
    fireEvent.pointerEnter(root);
    expect(isOpen()).toBe(true);
    fireEvent.pointerLeave(root);
    expect(isOpen()).toBe(false);
    fireEvent.pointerEnter(root);
    fireEvent.click(head());
    fireEvent.pointerLeave(root);
    expect(isOpen()).toBe(true);
  });
});

test("it does not open by itself on one of its pages", () => {
  show("bar", "/p/s/a");
  expect(isOpen()).toBe(false);
  expect(head()).toHaveClass("active");
});

test("pages sharing a category are one entry, in server order, with a readable label", () => {
  const nav = [{ slug: "x", title: "X" }, { slug: "online", title: "Kursy online", navCategory: "szkolenia" }, { slug: "y", title: "Y" }, { slug: "stacjonarne", title: "Szkolenia stacjonarne", navCategory: "szkolenia" }];
  const dynamic = buildNavItems(nav, { isAuthenticated: false, isAdmin: false }).mainItems.filter((i) => /^(page|cat)-/.test(i.id));
  expect(dynamic.map((i) => i.label ?? i.labelText)).toEqual(["X", "Szkolenia", "Y"]);
  expect(dynamic[1].items.map((i) => [i.labelText, i.to])).toEqual([["Kursy online", "/p/szkolenia/online"], ["Szkolenia stacjonarne", "/p/szkolenia/stacjonarne"]]);
  expect(categoryLabel("first-aid_basics")).toBe("First aid basics");
});
