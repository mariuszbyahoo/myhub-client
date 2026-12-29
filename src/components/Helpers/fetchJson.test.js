import { fetchJson } from "./fetchJson";

// The incident fix: a hung request must REJECT (via timeout) so the UI can show an error instead of
// spinning forever; a non-2xx must also reject; a good response resolves the parsed JSON.
describe("fetchJson", () => {
  const realFetch = global.fetch;
  afterEach(() => { global.fetch = realFetch; jest.clearAllMocks(); });

  test("rejects on timeout when the origin hangs (aborts after timeoutMs)", async () => {
    // fetch that never resolves but honours the abort signal (as the browser does).
    global.fetch = jest.fn((url, { signal }) =>
      new Promise((_, reject) => {
        signal.addEventListener("abort", () => reject(Object.assign(new Error("aborted"), { name: "AbortError" })));
      })
    );
    const start = Date.now();
    await expect(fetchJson("https://x/blobs/films", { timeoutMs: 60 })).rejects.toBeTruthy();
    expect(Date.now() - start).toBeLessThan(2000); // it did NOT hang
  });

  test("rejects on a non-2xx status (e.g. 503 from the edge)", async () => {
    global.fetch = jest.fn(() => Promise.resolve({ ok: false, status: 503, json: () => Promise.resolve({}) }));
    await expect(fetchJson("https://x")).rejects.toThrow(/HTTP 503/);
  });

  test("resolves parsed JSON on a good response", async () => {
    global.fetch = jest.fn(() => Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ films: [1, 2] }) }));
    await expect(fetchJson("https://x")).resolves.toEqual({ films: [1, 2] });
  });
});
