import runtimeConfig, { RUNTIME_CONFIG_KEYS } from "./runtimeConfig";

// src/runtimeConfig.js: window.__APP_CONFIG__ (from /runtime-config.js) wins key by key; anything it does not set comes from
// the REACT_APP_* value baked at build.
const ENV = {
  apiAddress: "REACT_APP_API_ADDRESS",
  clientId: "REACT_APP_CLIENT_ID",
  redirectUri: "REACT_APP_REDIRECT_URI",
  stateCookieName: "REACT_APP_STATE_COOKIE_NAME",
  codeVerifierCookieName: "REACT_APP_CODE_VERIFIER_COOKIE_NAME",
};
const BAKED = {
  apiAddress: "api.baked.example",
  clientId: "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee",
  redirectUri: "https://baked.example/sign-in-landing",
  stateCookieName: "baked_state",
  codeVerifierCookieName: "baked_verifier",
};
const RUNTIME = {
  apiAddress: "api.runtime.example",
  clientId: "11111111-2222-4333-8444-555555555555",
  redirectUri: "https://runtime.example/sign-in-landing",
  stateCookieName: "rt_state",
  codeVerifierCookieName: "rt_verifier",
};

const saved = {};
beforeEach(() => {
  for (const [key, name] of Object.entries(ENV)) {
    saved[name] = process.env[name];
    process.env[name] = BAKED[key];
  }
});
afterEach(() => {
  delete window.__APP_CONFIG__;
  for (const name of Object.values(ENV)) {
    if (saved[name] === undefined) delete process.env[name];
    else process.env[name] = saved[name];
  }
});

const snapshot = () => Object.fromEntries(RUNTIME_CONFIG_KEYS.map((k) => [k, runtimeConfig[k]]));

test("exposes exactly the five identity values", () => {
  expect([...RUNTIME_CONFIG_KEYS].sort()).toEqual(Object.keys(ENV).sort());
});

test("no run-time object: the baked values", () => {
  expect(snapshot()).toEqual(BAKED);
});

test("an empty run-time object (the committed default file): the baked values", () => {
  window.__APP_CONFIG__ = {};
  expect(snapshot()).toEqual(BAKED);
});

test("run-time values win over baked ones", () => {
  window.__APP_CONFIG__ = { ...RUNTIME };
  expect(snapshot()).toEqual(RUNTIME);
});

test("a partial run-time object falls back key by key", () => {
  window.__APP_CONFIG__ = { apiAddress: RUNTIME.apiAddress, stateCookieName: RUNTIME.stateCookieName };
  expect(snapshot()).toEqual({ ...BAKED, apiAddress: RUNTIME.apiAddress, stateCookieName: RUNTIME.stateCookieName });
});

test("empty strings and non-strings in the run-time object do not count", () => {
  window.__APP_CONFIG__ = { apiAddress: "", clientId: 42, redirectUri: null, stateCookieName: {}, codeVerifierCookieName: undefined };
  expect(snapshot()).toEqual(BAKED);
});

test("a run-time object that is not an object is ignored", () => {
  window.__APP_CONFIG__ = "api.runtime.example";
  expect(snapshot()).toEqual(BAKED);
});

test("no run-time value and nothing baked: the same undefined a direct process.env read gives", () => {
  delete process.env.REACT_APP_CLIENT_ID;
  expect(runtimeConfig.clientId).toBeUndefined();
});

test("values are read on every access, not captured at import", () => {
  expect(runtimeConfig.apiAddress).toBe(BAKED.apiAddress);
  window.__APP_CONFIG__ = { apiAddress: RUNTIME.apiAddress };
  expect(runtimeConfig.apiAddress).toBe(RUNTIME.apiAddress);
  delete window.__APP_CONFIG__;
  process.env.REACT_APP_API_ADDRESS = "api.changed.example";
  expect(runtimeConfig.apiAddress).toBe("api.changed.example");
});

test("cannot be changed by the app", () => {
  expect(Object.isFrozen(runtimeConfig)).toBe(true);
});
