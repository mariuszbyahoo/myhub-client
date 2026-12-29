// The one place the app reads its identity: API host, OAuth client id, redirect URI and the two PKCE cookie names.
//
// Each value comes from window.__APP_CONFIG__, which /runtime-config.js sets before the bundle runs (written at container
// start by docker/30-runtime-config.sh), and otherwise from the REACT_APP_* value baked in at build. Key by key: a
// partial run-time config falls back for the keys it does not set. With no run-time values at all the app behaves
// exactly as a build-time-only image.
//
// Getters, so every read is current: tests change process.env between cases, and nothing is captured at import.

// Explicit process.env.REACT_APP_* reads: the build inlines only these literal forms.
const baked = {
  apiAddress: () => process.env.REACT_APP_API_ADDRESS,
  clientId: () => process.env.REACT_APP_CLIENT_ID,
  redirectUri: () => process.env.REACT_APP_REDIRECT_URI,
  stateCookieName: () => process.env.REACT_APP_STATE_COOKIE_NAME,
  codeVerifierCookieName: () => process.env.REACT_APP_CODE_VERIFIER_COOKIE_NAME,
};

export const RUNTIME_CONFIG_KEYS = Object.keys(baked);

function runtimeValue(key) {
  const config = typeof window !== "undefined" ? window.__APP_CONFIG__ : undefined;
  if (!config || typeof config !== "object") return undefined;
  const value = config[key];
  return typeof value === "string" && value !== "" ? value : undefined;
}

const runtimeConfig = {};
for (const key of RUNTIME_CONFIG_KEYS) {
  Object.defineProperty(runtimeConfig, key, {
    enumerable: true,
    get: () => runtimeValue(key) ?? baked[key](),
  });
}

export default Object.freeze(runtimeConfig);
