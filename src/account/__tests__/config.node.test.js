/**
 * @jest-environment node
 */
import { apiOrigin } from "../config";

// Outside a browser there is no window: apiOrigin must not throw and uses the baked or passed-in address.
describe("apiOrigin without a window", () => {
  test("there is no window in this environment", () => {
    expect(typeof window).toBe("undefined");
  });

  test("uses the address from env", () => {
    expect(apiOrigin({ REACT_APP_API_ADDRESS: "api.baked.test" })).toBe("https://api.baked.test");
    expect(apiOrigin({})).toBe("");
  });

  test("uses process.env by default", () => {
    const saved = process.env.REACT_APP_API_ADDRESS;
    process.env.REACT_APP_API_ADDRESS = "api.baked.test";
    try {
      expect(apiOrigin()).toBe("https://api.baked.test");
    } finally {
      if (saved === undefined) delete process.env.REACT_APP_API_ADDRESS;
      else process.env.REACT_APP_API_ADDRESS = saved;
    }
  });
});
