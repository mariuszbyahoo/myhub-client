import fs from "fs";
import path from "path";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import i18n from "../i18n";
import { formatDateTime } from "../localeDate";

// The admin users list: "Registered", "E-mail confirmed" and "Last sign-in" per user, in the viewer's local time,
// "unknown" for an empty value, and the registration column sorted by the server.

const UsersList = require("./UsersList").default;
const { __resetForTests } = require("./Account/authSession");

const CREATED = "2026-07-10T03:38:24Z";
const CONFIRMED = "2026-07-10T03:41:00Z";
const SIGNED_IN = "2026-12-24T16:05:09Z";

const user = (email, extra = {}) => ({
  id: email,
  userEmail: email,
  role: "nonsubscriber",
  isActive: true,
  createdAtUtc: null,
  emailConfirmedAtUtc: null,
  lastSignInAtUtc: null,
  ...extra,
});

const mockApi = ({ users = [], ok = true, status = 200 } = {}) => {
  global.fetch = jest.fn(() =>
    Promise.resolve({ ok, status, json: async () => ({ users, totalPages: 1, currentPage: 1, hasMore: false }) })
  );
};

const listCalls = () => global.fetch.mock.calls.map(([url]) => String(url)).filter((u) => u.includes("/users?"));

const renderList = async () => {
  await act(async () => {
    render(<UsersList />);
  });
};

const rowOf = (email) => screen.getByText(email).closest(".mh-user-row");

beforeEach(async () => {
  __resetForTests();
  await i18n.changeLanguage("en");
});

test("shows the three times of each user in the viewer's local time, to the minute", async () => {
  mockApi({ users: [user("a@example.com", { createdAtUtc: CREATED, emailConfirmedAtUtc: CONFIRMED, lastSignInAtUtc: SIGNED_IN })] });
  await renderList();

  expect(screen.getByText("Registered")).toBeInTheDocument();
  expect(screen.getByText("E-mail confirmed")).toBeInTheDocument();
  expect(screen.getByText("Last sign-in")).toBeInTheDocument();
  const row = within(rowOf("a@example.com"));
  expect(row.getByText(formatDateTime(CREATED, "en"))).toHaveClass("mh-user-col");
  expect(row.getByText(formatDateTime(CONFIRMED, "en"))).toBeInTheDocument();
  expect(row.getByText(formatDateTime(SIGNED_IN, "en"))).toBeInTheDocument();
  // The date and the time to the minute, no seconds.
  expect(formatDateTime(SIGNED_IN, "en")).toMatch(/2026/);
  expect(formatDateTime(SIGNED_IN, "en")).not.toMatch(/:09/);
});

test("an empty or unreadable value shows unknown", async () => {
  mockApi({ users: [user("old@example.com", { emailConfirmedAtUtc: "not a date" })] });
  await renderList();

  expect(within(rowOf("old@example.com")).getAllByText("unknown")).toHaveLength(3);
});

test("a refused list request shows the empty list and no dates", async () => {
  mockApi({ ok: false, status: 400 });
  await renderList();

  expect(screen.getByText("—")).toBeInTheDocument();
  expect(screen.queryByText("unknown")).not.toBeInTheDocument();
});

test("the first request asks for the default order, unchanged", async () => {
  mockApi({ users: [user("a@example.com")] });
  await renderList();

  expect(listCalls()).toHaveLength(1);
  expect(listCalls()[0]).toMatch(/\/users\?pageNumber=1&pageSize=10&search=&role=any$/);
});

test("the registered column sorts on the server: newest first, oldest first, then the default order", async () => {
  mockApi({ users: [user("a@example.com", { createdAtUtc: CREATED })] });
  await renderList();
  const sort = () => screen.getByRole("button", { name: /Sort by registration date/ });

  await act(async () => fireEvent.click(sort()));
  expect(listCalls().at(-1)).toMatch(/&sort=registered_desc$/);
  expect(sort()).toHaveAttribute("aria-label", "Sort by registration date: newest first");

  await act(async () => fireEvent.click(sort()));
  expect(listCalls().at(-1)).toMatch(/&sort=registered_asc$/);
  expect(sort()).toHaveAttribute("aria-label", "Sort by registration date: oldest first");

  await act(async () => fireEvent.click(sort()));
  expect(listCalls().at(-1)).not.toMatch(/sort=/);
  expect(listCalls()).toHaveLength(4);
});

test("changing the sort goes back to the first page", async () => {
  mockApi({ users: [user("a@example.com")] });
  global.fetch.mockImplementation(() =>
    Promise.resolve({ ok: true, status: 200, json: async () => ({ users: [user("a@example.com")], totalPages: 3 }) })
  );
  await renderList();
  await act(async () => fireEvent.click(screen.getByText("Next page")));
  expect(listCalls().at(-1)).toMatch(/pageNumber=2/);

  await act(async () => fireEvent.click(screen.getByRole("button", { name: /Sort by registration date/ })));

  expect(listCalls().at(-1)).toMatch(/pageNumber=1&.*&sort=registered_desc$/);
});

test("the texts are translated to Polish", async () => {
  await i18n.changeLanguage("pl");
  mockApi({ users: [user("a@example.com", { createdAtUtc: CREATED })] });
  await renderList();

  expect(screen.getByText("Rejestracja konta")).toBeInTheDocument();
  expect(screen.getByText("E-mail potwierdzony")).toBeInTheDocument();
  expect(screen.getByText("Ostatnie logowanie")).toBeInTheDocument();
  expect(within(rowOf("a@example.com")).getByText(formatDateTime(CREATED, "pl"))).toBeInTheDocument();
  expect(within(rowOf("a@example.com")).getAllByText("nieznane")).toHaveLength(2);
});

test("on a narrow screen the two secondary columns are hidden and the registered one stays", async () => {
  mockApi({ users: [user("a@example.com", { createdAtUtc: CREATED })] });
  await renderList();

  const row = within(rowOf("a@example.com"));
  expect(row.getByText(formatDateTime(CREATED, "en"))).not.toHaveClass("mh-user-col-secondary");
  expect(row.getAllByText("unknown").every((cell) => cell.classList.contains("mh-user-col-secondary"))).toBe(true);
  // CRA's jsdom applies no CSS: read the rule that hides them.
  const css = fs.readFileSync(path.join(__dirname, "../branding/myhub.css"), "utf8");
  expect(css).toMatch(/@media \(max-width: 600px\) \{\s*\.mh-user-col-secondary \{ display: none; \}/);
});

// ---------------- search and role filter: pressing search starts again on page 1 ----------------

const pagedApi = () => {
  global.fetch = jest.fn(() =>
    Promise.resolve({ ok: true, status: 200, json: async () => ({ users: [user("a@example.com")], totalPages: 3 }) })
  );
};
const searchBox = () => screen.getByRole("textbox", { name: "Search" });
const searchButton = () => screen.getByRole("button", { name: "Search" });
const goToPage2 = async () => {
  await act(async () => fireEvent.click(screen.getByText("Next page")));
  expect(listCalls().at(-1)).toMatch(/pageNumber=2/);
};

test("a new search text, on page 2, asks for page 1 of the new search", async () => {
  pagedApi();
  await renderList();
  await goToPage2();

  fireEvent.change(searchBox(), { target: { value: "anna" } });
  await act(async () => fireEvent.click(searchButton()));

  expect(listCalls().at(-1)).toMatch(/\/users\?pageNumber=1&pageSize=10&search=anna&role=any$/);
  expect(screen.getByText(/Page 1 of/)).toBeInTheDocument();
});

test("a new role filter, on page 2, asks for page 1 of that role", async () => {
  pagedApi();
  await renderList();
  await goToPage2();

  fireEvent.change(screen.getByRole("combobox", { name: "role" }), { target: { value: "Admin" } });
  await act(async () => fireEvent.click(searchButton()));

  expect(listCalls().at(-1)).toMatch(/pageNumber=1&pageSize=10&search=&role=Admin$/);
});

test("typing without pressing search sends nothing, and paging keeps the search that was applied", async () => {
  pagedApi();
  await renderList();
  const before = listCalls().length;

  fireEvent.change(searchBox(), { target: { value: "not yet" } });
  fireEvent.change(screen.getByRole("combobox", { name: "role" }), { target: { value: "Subscriber" } });
  expect(listCalls()).toHaveLength(before);

  await goToPage2();
  expect(listCalls().at(-1)).toMatch(/search=&role=any$/);
});

test("pressing search with nothing changed, on page 1, asks for page 1 once more", async () => {
  pagedApi();
  await renderList();
  const before = listCalls().length;

  await act(async () => fireEvent.click(searchButton()));

  expect(listCalls()).toHaveLength(before + 1);
  expect(listCalls().at(-1)).toMatch(/pageNumber=1&pageSize=10&search=&role=any$/);
});

test("a search text with + and & reaches the server as typed", async () => {
  pagedApi();
  await renderList();

  fireEvent.change(searchBox(), { target: { value: "jan+test&x@example.com" } });
  await act(async () => fireEvent.click(searchButton()));

  const url = new URL(listCalls().at(-1));
  expect(url.searchParams.get("search")).toBe("jan+test&x@example.com");
  expect(url.searchParams.get("role")).toBe("any");
  expect(url.searchParams.get("pageNumber")).toBe("1");
});

// ---------------- roles: one badge each ----------------

const badgesOf = (email) => Array.from(rowOf(email).querySelectorAll(".mh-user-badge"));

test("a user with several roles shows each role as its own badge", async () => {
  mockApi({ users: [user("both@example.com", { role: "admin,subscriber" })] });
  await renderList();

  const badges = badgesOf("both@example.com");
  expect(badges.map((b) => b.textContent)).toEqual(["admin", "subscriber"]);
  expect(badges[0]).toHaveClass("admin");
  expect(badges[1]).toHaveClass("sub");
  expect(screen.queryByText("admin,subscriber")).not.toBeInTheDocument();
});

test("a user without a role shows no badge and the rest of the row", async () => {
  mockApi({ users: [user("bare@example.com", { role: "" }), user("null@example.com", { role: null })] });
  await renderList();

  expect(badgesOf("bare@example.com")).toHaveLength(0);
  expect(badgesOf("null@example.com")).toHaveLength(0);
  expect(within(rowOf("bare@example.com")).getAllByText("unknown")).toHaveLength(3);
});

test("blanks and empty parts of the role list make no badge", async () => {
  mockApi({ users: [user("odd@example.com", { role: " admin, ,nonsubscriber ," })] });
  await renderList();

  const badges = badgesOf("odd@example.com");
  expect(badges.map((b) => b.textContent)).toEqual(["admin", "nonsubscriber"]);
  expect(badges[1]).toHaveClass("none");
});

test("one role is one badge, and the badges wrap instead of being cut", async () => {
  mockApi({ users: [user("one@example.com", { role: "subscriber" })] });
  await renderList();

  const badges = badgesOf("one@example.com");
  expect(badges).toHaveLength(1);
  expect(badges[0]).toHaveClass("sub");
  expect(badges[0].parentElement).toHaveClass("mh-user-badges");
  // CRA's jsdom applies no CSS: read the rules.
  const css = fs.readFileSync(path.join(__dirname, "../branding/myhub.css"), "utf8");
  expect(css).toMatch(/\.mh-user-list \.mh-user-badges, \.mh-user-badge-slot \{[^}]*flex-wrap: wrap;/);
  expect(css).not.toMatch(/\.mh-user-list \.mh-user-badge,/);
});
