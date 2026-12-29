import i18next from "i18next";
import { apiOrigin } from "./config";

// ─────────────────────────────────────────────────────────────────────────────────────────────────
// accountApi — THE ONLY WAY account screens talk to the API (design §2.6 "security-relevant client
// rules"). No account component calls fetch() itself.
//
// Every call carries the three things the API's /account route group demands (RR-API-11):
//   credentials: "include"            the Identity cookie lives on api.<domain> (same-site, Lax)
//   X-CSRF: 1                         CSRF layer 2; a cross-origin page cannot set it without a preflight
//   Content-Type: application/json    CSRF layer 3; the route group answers 415 to anything else
// Origin (CSRF layer 1) is set by the browser.
//
// Deliberately NOT authFetch: these endpoints authenticate with the Identity cookie, and the tightened
// CORS policy no longer allows an Authorization header cross-origin.
//
// Errors: any non-2xx is thrown as an AccountApiError carrying the parsed RFC 9457 ProblemDetails as
// { status, code, errors }. `code` is the stable machine key that errorCodes.js maps to an i18n key.
// ─────────────────────────────────────────────────────────────────────────────────────────────────

export const DEFAULT_TIMEOUT_MS = 15000;

/** Fallback codes when a response carries no ProblemDetails `code` (proxy error page, empty body…). */
const STATUS_FALLBACK_CODES = Object.freeze({
  400: "bad_request",
  401: "unauthorized",
  403: "forbidden",
  404: "not_found",
  405: "method_not_allowed",
  415: "unsupported_media_type",
  429: "rate_limited",
});

export const NETWORK_ERROR_CODE = "network_error";
export const TIMEOUT_ERROR_CODE = "timeout";

export class AccountApiError extends Error {
  constructor({ status, code, errors = {}, title = null, traceId = null, retryAfter = null }) {
    super(code);
    this.name = "AccountApiError";
    this.status = status;
    this.code = code;
    this.errors = errors;
    this.title = title;
    this.traceId = traceId;
    this.retryAfter = retryAfter;
  }
}

export const isAccountApiError = (e) => e instanceof AccountApiError;

function fallbackCode(status) {
  if (STATUS_FALLBACK_CODES[status]) return STATUS_FALLBACK_CODES[status];
  return status >= 500 ? "server_error" : "unknown_error";
}

/** `errors` as { field: string[] }, dropping anything that is not that shape. */
function normalizeErrors(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const out = {};
  for (const [field, value] of Object.entries(raw)) {
    const list = (Array.isArray(value) ? value : [value]).filter((v) => typeof v === "string");
    if (list.length) out[field] = list;
  }
  return out;
}

function parseRetryAfter(response) {
  const raw = response.headers?.get?.("Retry-After");
  if (!raw) return null;
  const seconds = Number(raw);
  return Number.isFinite(seconds) && seconds >= 0 ? seconds : null;
}

async function readJson(response) {
  try {
    const text = await response.text();
    return text ? JSON.parse(text) : null;
  } catch {
    return null;
  }
}

/**
 * A non-2xx Response -> { status, code, errors, title, traceId, retryAfter }.
 * Exported for the tests and for screens that need to inspect a raw response.
 */
export async function parseProblem(response) {
  const body = await readJson(response);
  const problem = body && typeof body === "object" ? body : {};
  const status = Number.isInteger(problem.status) ? problem.status : response.status;
  return {
    status,
    code: typeof problem.code === "string" && problem.code ? problem.code : fallbackCode(response.status),
    errors: normalizeErrors(problem.errors),
    title: typeof problem.title === "string" ? problem.title : null,
    traceId: typeof problem.traceId === "string" ? problem.traceId : null,
    retryAfter: parseRetryAfter(response),
  };
}

function currentLanguage() {
  const lng = typeof i18next.language === "string" ? i18next.language.trim().slice(0, 2).toLowerCase() : "";
  return /^[a-z]{2}$/.test(lng) ? lng : null;
}

/** The request headers every account call sends. */
export function accountHeaders() {
  const headers = {
    "Content-Type": "application/json",
    Accept: "application/json, application/problem+json",
    "X-CSRF": "1",
  };
  const lng = currentLanguage();
  if (lng) headers["Accept-Language"] = lng;
  return headers;
}

/**
 * One call to `${apiOrigin}${path}`. Resolves with the parsed JSON body (null for 204 / empty), rejects
 * with an AccountApiError. `path` must be an absolute path on the API ("/account/…"); anything else is
 * a programming error and throws before any request is made.
 */
export async function request(method, path, { body, signal, timeoutMs = DEFAULT_TIMEOUT_MS } = {}) {
  if (typeof path !== "string" || !path.startsWith("/") || path.startsWith("//")) {
    throw new TypeError(`accountApi: path must be an absolute API path, got ${JSON.stringify(path)}`);
  }
  const origin = apiOrigin();
  if (!origin) throw new TypeError("accountApi: REACT_APP_API_ADDRESS is not configured");

  const upper = method.toUpperCase();
  const init = { method: upper, credentials: "include", headers: accountHeaders() };
  // Every non-GET sends a JSON body, `{}` when the endpoint takes none (e.g. POST /account/logout),
  // so the request always matches the route group's [Consumes("application/json")].
  if (upper !== "GET" && upper !== "HEAD") init.body = JSON.stringify(body === undefined ? {} : body);

  const controller = new AbortController();
  const onAbort = () => controller.abort();
  if (signal) {
    if (signal.aborted) controller.abort();
    else signal.addEventListener("abort", onAbort, { once: true });
  }
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  init.signal = controller.signal;

  try {
    let response;
    try {
      response = await fetch(`${origin}${path}`, init);
    } catch (e) {
      if (signal?.aborted && !timedOut) throw e; // caller cancelled: surface the AbortError as-is
      throw new AccountApiError({ status: 0, code: timedOut ? TIMEOUT_ERROR_CODE : NETWORK_ERROR_CODE });
    }
    if (!response.ok) throw new AccountApiError(await parseProblem(response));
    if (response.status === 204) return null;
    return await readJson(response);
  } finally {
    clearTimeout(timer);
    if (signal) signal.removeEventListener("abort", onAbort);
  }
}

const accountApi = Object.freeze({
  request,
  get: (path, opts) => request("GET", path, opts),
  post: (path, body, opts) => request("POST", path, { ...opts, body }),
  put: (path, body, opts) => request("PUT", path, { ...opts, body }),
  delete: (path, body, opts) => request("DELETE", path, { ...opts, body }),
});

export default accountApi;
