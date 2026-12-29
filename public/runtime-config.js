// Run-time identity values. docker/30-runtime-config.sh rewrites this file at container start when API_ADDRESS,
// CLIENT_ID, REDIRECT_URI, STATE_COOKIE_NAME or CODE_VERIFIER_COOKIE_NAME is set; src/runtimeConfig.js falls back to the
// values baked at build for every key that is missing here.
window.__APP_CONFIG__ = {};
