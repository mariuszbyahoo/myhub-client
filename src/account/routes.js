// ─────────────────────────────────────────────────────────────────────────────────────────────────
// SPA ROUTES of the account module (design §2.6). The app's router mounts the screens at these paths;
// the screens link to each other through these constants, never through string literals.
// ─────────────────────────────────────────────────────────────────────────────────────────────────

export const ACCOUNT_PATHS = Object.freeze({
  signIn: "/account/login",
  signInTwoFactor: "/account/login/2fa",
  signInRecovery: "/account/login/recovery",
  register: "/account/register",
  registerCheckEmail: "/account/register/check-email",
  resendConfirmation: "/account/resend-confirmation",
  confirmEmail: "/account/confirm-email",
  forgotPassword: "/account/forgot-password",
  forgotPasswordSent: "/account/forgot-password/sent",
  resetPassword: "/account/reset-password",
  confirmEmailChange: "/account/confirm-email-change",
  manage: "/account/manage",
  manageEmail: "/account/manage/email",
  managePassword: "/account/manage/password",
  manageTwoFactor: "/account/manage/two-factor",
  manageTwoFactorSetup: "/account/manage/two-factor/setup",
  manageRecoveryCodes: "/account/manage/two-factor/recovery-codes",
  managePersonalData: "/account/manage/personal-data",
  manageAddress: "/account/manage/address",
  error: "/error",
  // Outside the module: the app's existing PKCE login entry.
  login: "/login",
});

/**
 * Routes opened from an email link. Their query string carries a one-time code, so the screen strips it
 * from the address bar before any request, and the app must not load web analytics on them (design §2.6).
 */
export const EMAIL_LINK_PATHS = Object.freeze([
  ACCOUNT_PATHS.confirmEmail,
  ACCOUNT_PATHS.resetPassword,
  ACCOUNT_PATHS.confirmEmailChange,
]);

/** True when `pathname` is one of EMAIL_LINK_PATHS (a trailing slash and letter case are ignored). */
export function isEmailLinkPath(pathname) {
  if (typeof pathname !== "string") return false;
  const normalized = pathname.toLowerCase().replace(/\/+$/, "");
  return EMAIL_LINK_PATHS.includes(normalized);
}

/** True for every path under /account/ (the paths that render the minimal account chrome). */
export function isAccountPath(pathname) {
  if (typeof pathname !== "string") return false;
  const lower = pathname.toLowerCase();
  return lower === "/account" || lower.startsWith("/account/");
}

/** True for every path this module renders with its own minimal chrome: /account/* and /error. */
export function hasAccountChrome(pathname) {
  if (isAccountPath(pathname)) return true;
  return typeof pathname === "string" && pathname.toLowerCase().replace(/\/+$/, "") === ACCOUNT_PATHS.error;
}
