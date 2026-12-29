import { render, screen, waitFor, act, fireEvent } from "@testing-library/react";
import { MemoryRouter, Routes, Route, useLocation, useNavigate } from "react-router-dom";
import PageViewRoute from "./PageViewRoute";

// BUG-3 regression: navigating /p/:slug <-> /p/:category/:slug must NOT ping-pong GET /pages/*/doc.
// PageViewRoute keys PageView by slug so it remounts (no stale state.doc), and the guarded redirect effect
// skips a doc whose slug doesn't match the current param.

const DOCS = {
  test: { slug: "test", title: "T", sections: [], renderMode: "InAppCsr", navCategory: null },
  "cat-test": { slug: "cat-test", title: "C", sections: [], renderMode: "InAppCsr", navCategory: "Test Group" },
};

let docFetches;
let originalFetch;

function installFetchMock() {
  docFetches = [];
  originalFetch = global.fetch;
  global.fetch = jest.fn((url) => {
    const u = String(url);
    const m = u.match(/\/pages\/([^/]+)\/doc/);
    if (m) {
      docFetches.push(u);
      const doc = DOCS[decodeURIComponent(m[1])];
      return doc
        ? Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(doc) })
        : Promise.resolve({ ok: false, status: 404, json: () => Promise.resolve(null) });
    }
    return Promise.resolve({ ok: false, status: 404, json: () => Promise.resolve(null) });
  });
}

afterEach(() => {
  global.fetch = originalFetch;
  jest.clearAllMocks();
});

function Harness() {
  const location = useLocation();
  const navigate = useNavigate();
  return (
    <>
      <div data-testid="path">{location.pathname}</div>
      <button type="button" onClick={() => navigate("/p/Test%20Group/cat-test")}>go</button>
      <Routes>
        <Route path="/p/:slug" element={<PageViewRoute />} />
        <Route path="/p/:category/:slug" element={<PageViewRoute />} />
      </Routes>
    </>
  );
}

const docCalls = () => docFetches.filter((u) => /\/pages\/[^/]+\/doc/.test(u));

test("navigating a flat -> categorized in-app page remounts and does not storm /pages/*/doc", async () => {
  installFetchMock();
  render(
    <MemoryRouter initialEntries={["/p/test"]}>
      <Harness />
    </MemoryRouter>
  );

  // Flat page loaded, sitting at its canonical path.
  await waitFor(() => expect(docFetches.some((u) => /\/pages\/test\/doc/.test(u))).toBe(true));
  await waitFor(() => expect(screen.getByTestId("path").textContent).toBe("/p/test"));

  // Navigate to the categorized page.
  fireEvent.click(screen.getByText("go"));

  // (a) the new page's doc is fetched
  await waitFor(() => expect(docFetches.some((u) => /\/pages\/cat-test\/doc/.test(u))).toBe(true));
  // (b) it settles at the canonical categorized path and does NOT bounce back to /p/test
  await waitFor(() => expect(screen.getByTestId("path").textContent).toBe("/p/Test%20Group/cat-test"));

  // Let any stray (buggy) redirect effect have a chance to fire, then assert the path held.
  await act(async () => { await new Promise((r) => setTimeout(r, 60)); });
  expect(screen.getByTestId("path").textContent).toBe("/p/Test%20Group/cat-test");

  // (c) one fetch per page — not the old ~20-request ping-pong.
  expect(docCalls().length).toBeLessThanOrEqual(2);
});
