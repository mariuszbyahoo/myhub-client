import { followNext, isAllowedNext } from "../followNext";
import { apiOrigin } from "../config";

const API = "https://api.example.test";

describe("followNext", () => {
  test("follows a next on the API origin", () => {
    const assign = jest.fn();
    const next = `${API}/auth/authorize?client_id=c&state=a%26redirect_uri%3Dx`;
    expect(followNext(next, { apiOrigin: API, assign })).toBe(true);
    expect(assign).toHaveBeenCalledWith(next);
  });

  test.each([
    ["foreign origin", "https://evil.test/auth/authorize"],
    ["sibling subdomain", "https://evil.example.test/auth/authorize"],
    ["parent domain", "https://example.test/auth/authorize"],
    ["http downgrade", "http://api.example.test/auth/authorize"],
    ["other port", "https://api.example.test:8443/auth/authorize"],
    ["userinfo trick", "https://api.example.test@evil.test/auth/authorize"],
    ["javascript:", "javascript:alert(1)"],
    ["data:", "data:text/html,<script>alert(1)</script>"],
    ["relative path", "/auth/authorize"],
    ["protocol-relative", "//evil.test/auth/authorize"],
    ["empty", ""],
    ["null", null],
    ["object", { href: `${API}/x` }],
  ])("refuses %s", (_name, next) => {
    const assign = jest.fn();
    expect(followNext(next, { apiOrigin: API, assign })).toBe(false);
    expect(assign).not.toHaveBeenCalled();
  });

  test("refuses everything when the API origin is not configured", () => {
    expect(isAllowedNext(`${API}/auth/authorize`, "")).toBe(false);
  });

  test("defaults to https://${REACT_APP_API_ADDRESS}", () => {
    const original = process.env.REACT_APP_API_ADDRESS;
    process.env.REACT_APP_API_ADDRESS = "api.example.test";
    try {
      expect(apiOrigin()).toBe(API);
      expect(isAllowedNext(`${API}/auth/authorize`)).toBe(true);
      expect(isAllowedNext("https://evil.test/auth/authorize")).toBe(false);
    } finally {
      process.env.REACT_APP_API_ADDRESS = original;
    }
  });
});
