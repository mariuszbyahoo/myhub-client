import { isAccountApiError } from "../accountApi";
import { errorKeyFor, ERROR_CODE_KEYS, passwordErrorKeyFor } from "../errorCodes";

// Turns a thrown error into what a form shows: per-field i18n keys and an optional banner key.
// Field names are normalized to camelCase (model binding may report "Email" for "email").

export const UNKNOWN_EMAIL_ERROR_KEY = "errors.email.invalid";
export const REQUIRED_ERROR_KEY = "errors.required";

const ADDRESS_FIELDS = [
  "firstName",
  "lastName",
  "street",
  "houseNo",
  "appartmentNo",
  "postCode",
  "city",
  "country",
];
export const addressErrorKey = (field) => `manage.address.invalid.${field}`;

// What a field shows for a code that is not in the catalogue: an Identity validator code (InvalidEmail,
// InvalidUserName, ...) or a framework model-binding message, neither of which is ever rendered as-is.
const UNKNOWN_FIELD_ERROR_KEYS = Object.freeze({
  email: UNKNOWN_EMAIL_ERROR_KEY,
  newEmail: UNKNOWN_EMAIL_ERROR_KEY,
  phoneNumber: "errors.phoneNumber.invalid",
  currentPassword: REQUIRED_ERROR_KEY,
  // /Address validation arrives as framework messages only.
  ...Object.fromEntries(ADDRESS_FIELDS.map((field) => [field, addressErrorKey(field)])),
});

// Codes that always belong to one field, even when the server sends no `errors`.
const CODE_FIELDS = Object.freeze({
  disposable_email: "email",
  incorrect_password: "currentPassword",
  email_unchanged: "newEmail",
});

const camel = (name) => (name ? name.charAt(0).toLowerCase() + name.slice(1) : name);

function fieldKey(field, code) {
  if (field === "password" || field === "newPassword") return passwordErrorKeyFor(code);
  if (Object.prototype.hasOwnProperty.call(ERROR_CODE_KEYS, code)) return errorKeyFor(code);
  return UNKNOWN_FIELD_ERROR_KEYS[field] || errorKeyFor(code);
}

export const RETRY_AFTER_SECONDS_KEY = "errors.rate_limited_retry_seconds";
export const RETRY_AFTER_MINUTES_KEY = "errors.rate_limited_retry_minutes";

/**
 * Banner for a 429 that carries Retry-After (seconds): "try again in N s" up to two minutes, whole minutes
 * (rounded up) beyond that. Units are abbreviated so en/pl need no plural forms. Without a usable
 * Retry-After it is the plain rate_limited message.
 */
export function rateLimitBanner(retryAfter) {
  if (!Number.isFinite(retryAfter) || retryAfter <= 0) return { banner: errorKeyFor("rate_limited") };
  const seconds = Math.ceil(retryAfter);
  if (seconds < 120) return { banner: RETRY_AFTER_SECONDS_KEY, bannerValues: { seconds } };
  return { banner: RETRY_AFTER_MINUTES_KEY, bannerValues: { minutes: Math.ceil(seconds / 60) } };
}

/**
 * { fields: { field: [i18nKey] }, banner: i18nKey | null, bannerValues? }. Render the banner with
 * t(banner, bannerValues).
 */
export function formErrorsFor(error) {
  if (!isAccountApiError(error)) return { fields: {}, banner: errorKeyFor("unknown_error") };
  if (error.status === 429 || error.code === "rate_limited") return { fields: {}, ...rateLimitBanner(error.retryAfter) };

  const fields = {};
  for (const [rawField, codes] of Object.entries(error.errors || {})) {
    const field = camel(rawField);
    fields[field] = [...(fields[field] || []), ...codes.map((c) => fieldKey(field, c))];
  }

  const codeField = CODE_FIELDS[error.code];
  if (codeField && !fields[codeField]) fields[codeField] = [errorKeyFor(error)];

  const hasFields = Object.keys(fields).length > 0;
  let banner = null;
  if (!hasFields) banner = errorKeyFor(error);
  else if (error.code === "validation_failed") banner = errorKeyFor("validation_failed");
  return { fields, banner };
}
