// Everything the smoke needs comes from the environment (see README.md). There are no defaults, so
// the smoke cannot run against a live instance by accident. Not shared with ../../helpers/env.js, which defaults to ppp.

function origin(name) {
  const raw = process.env[name]?.trim();
  if (!raw) return undefined; // reported by requireEnv(), so `playwright test --list` works without any setup
  let url;
  try {
    url = new URL(raw);
  } catch {
    throw new Error(`${name} must be an absolute URL, e.g. https://example.com`);
  }
  if (url.protocol !== "https:") throw new Error(`${name} must use https`);
  return url.origin;
}

const clientUrl = origin("E2E_CLIENT_URL");
const apiUrl = origin("E2E_API_URL");

export const cfg = Object.freeze({
  clientUrl,
  apiUrl,
  isLocal: Boolean(clientUrl) && new URL(clientUrl).hostname === "localhost",
});

/** The named variables, trimmed. Fails with the names of the missing ones, never with a value. */
export function requireEnv(...names) {
  const missing = names.filter((name) => !process.env[name]?.trim());
  if (missing.length) throw new Error(`missing environment variables: ${missing.join(", ")} (see e2e/README.md)`);
  return names.map((name) => process.env[name].trim());
}
