// ─────────────────────────────────────────────────────────────────────────────────────────────────
// CLIENT-SIDE PASSWORD HINTS. Advisory only: the server's Identity policy is authoritative and its
// errors.password codes are what the form shows after a submit. The rules mirror ASP.NET Identity's
// defaults (the API sets no options.Password override — design §1.4). Submitting is never blocked here.
// ─────────────────────────────────────────────────────────────────────────────────────────────────

export const PASSWORD_HINTS = Object.freeze([
  { id: "PasswordTooShort", test: (p) => p.length >= 6 },
  { id: "PasswordRequiresDigit", test: (p) => /[0-9]/.test(p) },
  { id: "PasswordRequiresLower", test: (p) => /[a-z]/.test(p) },
  { id: "PasswordRequiresUpper", test: (p) => /[A-Z]/.test(p) },
  { id: "PasswordRequiresNonAlphanumeric", test: (p) => /[^a-zA-Z0-9]/.test(p) },
]);

/** [{ id, met }] for `password`, in display order. The i18n key of each is `passwordHints.<id>`. */
export function passwordHints(password) {
  const value = typeof password === "string" ? password : "";
  return PASSWORD_HINTS.map(({ id, test }) => ({ id, met: test(value) }));
}
