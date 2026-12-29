import { apiFetch } from "./apiFetch";
import { authFetch } from "../Account/authSession";

beforeEach(() => {
  global.fetch = jest.fn(async () => ({ ok: true, status: 200 }));
});

const sentHeaders = () => global.fetch.mock.calls[0][1].headers;

describe.each([["apiFetch", apiFetch], ["authFetch", authFetch]])("%s", (_name, call) => {
  test.each(["POST", "PUT", "PATCH", "DELETE", "post"])("%s carries X-CSRF", async (method) => {
    await call("https://api.example/x", { method });
    expect(sentHeaders()["X-CSRF"]).toBe("1");
  });

  test.each([undefined, "GET", "HEAD", "get"])("%s does not", async (method) => {
    await call("https://api.example/x", method && { method });
    expect(sentHeaders()).not.toHaveProperty("X-CSRF");
  });

  test("a multipart upload carries it and leaves Content-Type to the browser", async () => {
    await call("https://api.example/x", { method: "POST", body: new FormData() });
    expect(sentHeaders()["X-CSRF"]).toBe("1");
    expect(sentHeaders()).not.toHaveProperty("Content-Type");
  });
});

describe("caller headers in any shape fetch accepts", () => {
  test.each([
    ["an array of pairs", [["content-type", "application/json"]]],
    ["a Headers instance", new Headers({ "content-type": "application/json" })],
    ["a plain object", { "content-type": "application/json" }],
  ])("%s keeps its name and value, with no numeric keys", async (_label, headers) => {
    await apiFetch("https://api.example/x", { method: "POST", headers });
    const sent = sentHeaders();
    expect(sent["content-type"]).toBe("application/json");
    expect(sent["X-CSRF"]).toBe("1");
    expect(Object.keys(sent).filter((k) => /^\d+$/.test(k))).toEqual([]);
  });

  test("a caller header overrides the defaults", async () => {
    await apiFetch("https://api.example/x", { headers: [["Accept-Language", "de"]] });
    expect(sentHeaders()["Accept-Language"]).toBe("de");
  });
});
