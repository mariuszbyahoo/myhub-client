// ─────────────────────────────────────────────────────────────────────────────────────────────────
// ERROR CODE -> i18n KEY MAP for the /account ProblemDetails catalogue (RR-API-11, docs/api/auth.md §7).
//
// `code` on a ProblemDetails is the API's stable machine key; screens never show `title`/`detail`.
// Keys live in the "account" i18n namespace (./i18n). An unknown code renders the generic message, so a
// new server code degrades to "something went wrong" instead of a raw key.
// ─────────────────────────────────────────────────────────────────────────────────────────────────

export const ERROR_CODE_KEYS = Object.freeze({
  // Domain catalogue
  invalid_credentials: "errors.invalid_credentials",
  email_not_confirmed: "errors.email_not_confirmed",
  invalid_two_factor_code: "errors.invalid_two_factor_code",
  two_factor_session_expired: "errors.two_factor_session_expired",
  invalid_recovery_code: "errors.invalid_recovery_code",
  validation_failed: "errors.validation_failed",
  disposable_email: "errors.disposable_email",
  invalid_or_expired_link: "errors.invalid_or_expired_link",
  login_challenge_invalid: "errors.login_challenge_invalid",
  csrf_failed: "errors.csrf_failed",
  rate_limited: "errors.rate_limited",
  incorrect_password: "errors.incorrect_password",
  two_factor_not_enabled: "errors.two_factor_not_enabled",
  email_unchanged: "errors.email_unchanged",
  // Generic codes the API puts on framework-produced errors
  bad_request: "errors.bad_request",
  unauthorized: "errors.unauthorized",
  forbidden: "errors.forbidden",
  not_found: "errors.not_found",
  method_not_allowed: "errors.method_not_allowed",
  unsupported_media_type: "errors.unsupported_media_type",
  server_error: "errors.server_error",
  // Client-side codes (accountApi)
  network_error: "errors.network_error",
  timeout: "errors.timeout",
  unknown_error: "errors.unknown_error",
});

export const UNKNOWN_ERROR_KEY = ERROR_CODE_KEYS.unknown_error;

/**
 * ASP.NET Identity password-policy codes, passed through by the API in `errors.password`
 * (IdentityErrorDescriber names).
 */
export const PASSWORD_ERROR_KEYS = Object.freeze({
  PasswordTooShort: "errors.password.PasswordTooShort",
  PasswordRequiresDigit: "errors.password.PasswordRequiresDigit",
  PasswordRequiresLower: "errors.password.PasswordRequiresLower",
  PasswordRequiresUpper: "errors.password.PasswordRequiresUpper",
  PasswordRequiresNonAlphanumeric: "errors.password.PasswordRequiresNonAlphanumeric",
  PasswordRequiresUniqueChars: "errors.password.PasswordRequiresUniqueChars",
  PasswordMismatch: "errors.password.PasswordMismatch",
});

export const UNKNOWN_PASSWORD_ERROR_KEY = "errors.password.invalid";

const own = (map, key) => typeof key === "string" && Object.prototype.hasOwnProperty.call(map, key);

/** i18n key for a ProblemDetails `code` (or an AccountApiError / { code }). */
export function errorKeyFor(codeOrError) {
  const code = typeof codeOrError === "string" ? codeOrError : codeOrError?.code;
  return own(ERROR_CODE_KEYS, code) ? ERROR_CODE_KEYS[code] : UNKNOWN_ERROR_KEY;
}

/** i18n key for one Identity password code from `errors.password`. */
export function passwordErrorKeyFor(code) {
  return own(PASSWORD_ERROR_KEYS, code) ? PASSWORD_ERROR_KEYS[code] : UNKNOWN_PASSWORD_ERROR_KEY;
}

/** i18n keys for the field errors of an AccountApiError: { field: [key, ...] }. */
export function fieldErrorKeysFor(error) {
  const out = {};
  for (const [field, codes] of Object.entries(error?.errors || {})) {
    out[field] = codes.map((c) => (field === "password" ? passwordErrorKeyFor(c) : errorKeyFor(c)));
  }
  return out;
}
