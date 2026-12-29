import accountApi, { AccountApiError, parseProblem } from "../accountApi";

const API_HOST = "api.example.test";

function jsonResponse(status, body, headers = {}) {
  const text = body === undefined ? "" : JSON.stringify(body);
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (name) => headers[name] ?? headers[name.toLowerCase()] ?? null },
    text: async () => text,
  };
}

describe("accountApi", () => {
  const originalAddress = process.env.REACT_APP_API_ADDRESS;

  beforeEach(() => {
    process.env.REACT_APP_API_ADDRESS = API_HOST;
    global.fetch = jest.fn(async () => jsonResponse(200, { ok: true }));
  });

  afterEach(() => {
    process.env.REACT_APP_API_ADDRESS = originalAddress;
    delete global.fetch;
  });

  const calls = [
    ["get", () => accountApi.get("/account/session")],
    ["post", () => accountApi.post("/account/login", { email: "a@b.c", password: "x" })],
    ["post without body", () => accountApi.post("/account/logout")],
    ["put", () => accountApi.put("/account/manage/profile", { phoneNumber: "1" })],
    ["delete", () => accountApi.delete("/account/manage/thing")],
    ["request", () => accountApi.request("PATCH", "/account/x", { body: { a: 1 } })],
  ];

  test.each(calls)("%s sends credentials, X-CSRF and JSON to the API origin", async (_name, call) => {
    await call();
    expect(global.fetch).toHaveBeenCalledTimes(1);
    const [url, init] = global.fetch.mock.calls[0];
    expect(url.startsWith(`https://${API_HOST}/account/`)).toBe(true);
    expect(init.credentials).toBe("include");
    expect(init.headers["X-CSRF"]).toBe("1");
    expect(init.headers["Content-Type"]).toBe("application/json");
    expect(init.headers.Authorization).toBeUndefined();
    if (init.method !== "GET") expect(() => JSON.parse(init.body)).not.toThrow();
  });

  test("a body-less POST still sends a JSON body", async () => {
    await accountApi.post("/account/logout");
    expect(global.fetch.mock.calls[0][1].body).toBe("{}");
  });

  test("GET sends no body", async () => {
    await accountApi.get("/account/session");
    expect(global.fetch.mock.calls[0][1].body).toBeUndefined();
  });

  test("resolves the parsed JSON body; 204 resolves null", async () => {
    await expect(accountApi.get("/account/session")).resolves.toEqual({ ok: true });
    global.fetch.mockResolvedValueOnce(jsonResponse(204));
    await expect(accountApi.post("/account/logout")).resolves.toBeNull();
  });

  test("ProblemDetails becomes AccountApiError {status, code, errors}", async () => {
    global.fetch.mockResolvedValueOnce(
      jsonResponse(400, {
        type: "about:blank",
        title: "Validation failed",
        status: 400,
        traceId: "00-abc",
        code: "validation_failed",
        errors: { password: ["PasswordTooShort", "PasswordRequiresDigit"] },
      })
    );
    const err = await accountApi.post("/account/register", {}).catch((e) => e);
    expect(err).toBeInstanceOf(AccountApiError);
    expect(err.status).toBe(400);
    expect(err.code).toBe("validation_failed");
    expect(err.errors).toEqual({ password: ["PasswordTooShort", "PasswordRequiresDigit"] });
    expect(err.traceId).toBe("00-abc");
  });

  test("a 429 carries Retry-After", async () => {
    global.fetch.mockResolvedValueOnce(jsonResponse(429, { status: 429, code: "rate_limited" }, { "Retry-After": "30" }));
    const err = await accountApi.post("/account/login", {}).catch((e) => e);
    expect(err.code).toBe("rate_limited");
    expect(err.retryAfter).toBe(30);
  });

  test("a non-JSON error falls back to a status-derived code", async () => {
    global.fetch.mockResolvedValueOnce({
      ok: false,
      status: 502,
      headers: { get: () => null },
      text: async () => "<html>Bad gateway</html>",
    });
    const err = await accountApi.get("/account/session").catch((e) => e);
    expect(err).toMatchObject({ status: 502, code: "server_error", errors: {} });
  });

  test("a network failure becomes network_error", async () => {
    global.fetch.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    const err = await accountApi.get("/account/session").catch((e) => e);
    expect(err).toBeInstanceOf(AccountApiError);
    expect(err).toMatchObject({ status: 0, code: "network_error" });
  });

  test("refuses a non-path target before any request", async () => {
    await expect(accountApi.get("https://evil.test/account")).rejects.toThrow(TypeError);
    await expect(accountApi.get("//evil.test/account")).rejects.toThrow(TypeError);
    expect(global.fetch).not.toHaveBeenCalled();
  });

  test("parseProblem normalizes malformed errors", async () => {
    const p = await parseProblem(jsonResponse(400, { code: "validation_failed", errors: { email: "x", n: [1, "y"] } }));
    expect(p.errors).toEqual({ email: ["x"], n: ["y"] });
  });
});
