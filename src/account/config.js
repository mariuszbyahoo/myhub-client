// ─────────────────────────────────────────────────────────────────────────────────────────────────
// ACCOUNT MODULE CONFIG — the values the account screens need, read in ONE place.
//
// src/account/ is self-contained and byte-identical in every client that carries it (see README.md in
// this directory). It therefore reads only generic REACT_APP_* values and the optional run-time global
// below, never a brand module or an app's own config file.
// ─────────────────────────────────────────────────────────────────────────────────────────────────

/**
 * The run-time API host: window.__APP_CONFIG__.apiAddress, when a client sets it before the bundle runs (a
 * /runtime-config.js written at container start). A bare host like REACT_APP_API_ADDRESS. undefined when
 * there is no window, no such global, or the value is not a non-empty string.
 */
function runtimeApiAddress() {
  const config = typeof window !== "undefined" && window ? window.__APP_CONFIG__ : undefined;
  if (!config || typeof config !== "object") return undefined;
  const value = config.apiAddress;
  return typeof value === "string" && value !== "" ? value : undefined;
}

/**
 * The API origin, `https://${host}` — the same convention as the rest of the client (the host is bare).
 * The host is the run-time apiAddress when set, otherwise REACT_APP_API_ADDRESS from `env` (baked at
 * build). Returned as a normalized origin (no trailing slash, lowercase host), or "" when the address is
 * missing or unparsable, so a comparison against it can never pass.
 */
export function apiOrigin(env = process.env) {
  const host = String(runtimeApiAddress() ?? env.REACT_APP_API_ADDRESS ?? "").trim();
  if (!host) return "";
  try {
    return new URL(`https://${host}`).origin;
  } catch {
    return "";
  }
}
