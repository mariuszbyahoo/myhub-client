import { apiOrigin } from "../config";
import { isAllowedNext } from "../followNext";

// apiOrigin prefers the run-time host (window.__APP_CONFIG__.apiAddress) and otherwise uses the baked
// REACT_APP_API_ADDRESS, exactly as before.
const BAKED = "api.baked.test";
const RUNTIME = "api.runtime.test";

let savedAddress;
let hadGlobal;
let savedGlobal;

beforeEach(() => {
  savedAddress = process.env.REACT_APP_API_ADDRESS;
  hadGlobal = Object.prototype.hasOwnProperty.call(window, "__APP_CONFIG__");
  savedGlobal = window.__APP_CONFIG__;
  process.env.REACT_APP_API_ADDRESS = BAKED;
});

afterEach(() => {
  // Assigning undefined to process.env would store the string "undefined".
  if (savedAddress === undefined) delete process.env.REACT_APP_API_ADDRESS;
  else process.env.REACT_APP_API_ADDRESS = savedAddress;
  if (hadGlobal) window.__APP_CONFIG__ = savedGlobal;
  else delete window.__APP_CONFIG__;
});

describe("apiOrigin", () => {
  test("the run-time API address wins over the baked one", () => {
    window.__APP_CONFIG__ = { apiAddress: RUNTIME };
    expect(apiOrigin()).toBe(`https://${RUNTIME}`);
    expect(isAllowedNext(`https://${RUNTIME}/auth/authorize`)).toBe(true);
    expect(isAllowedNext(`https://${BAKED}/auth/authorize`)).toBe(false);
  });

  test("the run-time API address wins over an env passed in", () => {
    window.__APP_CONFIG__ = { apiAddress: "API.Runtime.Test:8443" };
    expect(apiOrigin({ REACT_APP_API_ADDRESS: BAKED })).toBe("https://api.runtime.test:8443");
  });

  test("an empty run-time object falls back to the baked address", () => {
    window.__APP_CONFIG__ = {};
    expect(apiOrigin()).toBe(`https://${BAKED}`);
  });

  test("a missing global falls back to the baked address", () => {
    delete window.__APP_CONFIG__;
    expect(apiOrigin()).toBe(`https://${BAKED}`);
  });

  test.each([
    ["empty string", ""],
    ["number", 42],
    ["boolean", true],
    ["null", null],
    ["object", { host: RUNTIME }],
    ["array", [RUNTIME]],
  ])("a non-string or empty run-time value (%s) falls back to the baked address", (_name, value) => {
    window.__APP_CONFIG__ = { apiAddress: value };
    expect(apiOrigin()).toBe(`https://${BAKED}`);
  });

  test.each([
    ["null", null],
    ["string", RUNTIME],
    ["number", 1],
  ])("a run-time global that is not an object (%s) falls back to the baked address", (_name, value) => {
    window.__APP_CONFIG__ = value;
    expect(apiOrigin()).toBe(`https://${BAKED}`);
  });

  test("an env passed in is still used when there is no run-time value", () => {
    expect(apiOrigin({ REACT_APP_API_ADDRESS: " API.Other.Test " })).toBe("https://api.other.test");
    expect(apiOrigin({})).toBe("");
  });

  test("nothing configured anywhere gives an empty origin", () => {
    window.__APP_CONFIG__ = {};
    delete process.env.REACT_APP_API_ADDRESS;
    expect(apiOrigin()).toBe("");
  });
});
