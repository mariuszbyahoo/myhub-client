import { useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { followNext } from "../followNext";
import { DEFAULT_RETURN_PATH, safeReturnPath, useAccountLogin } from "../AccountLoginContext";
import { ACCOUNT_PATHS } from "../routes";

// Shared steps of the sign-in screens (/account/login, /2fa, /recovery), design §2.4 + §2.6.
//
// The login_challenge travels: URL query of /account/login (put there by the API's /auth/authorize
// redirect) -> React Router location.state between the sign-in screens. It is never written to
// localStorage/sessionStorage/cookies by the SPA.

/**
 * The /account/login URL that resumes a sign-in: keeps the login_challenge and a non-default returnPath
 * in the query (where the API put them), so "back to sign in" continues the same authorize request.
 */
export function signInUrl({ loginChallenge, returnPath } = {}) {
  const params = new URLSearchParams();
  if (loginChallenge) params.set("login_challenge", loginChallenge);
  const path = safeReturnPath(returnPath);
  if (path !== DEFAULT_RETURN_PATH) params.set("returnPath", path);
  const qs = params.toString();
  return qs ? `${ACCOUNT_PATHS.signIn}?${qs}` : ACCOUNT_PATHS.signIn;
}

/**
 * The router state the 2FA and recovery screens need. `twoFactor: true` marks that the password step
 * really answered two_factor_required; without it the screens send the user back to /account/login.
 */
export const twoFactorState = ({ loginChallenge, rememberMe, returnPath }) => ({
  twoFactor: true,
  loginChallenge: loginChallenge || undefined,
  rememberMe: Boolean(rememberMe),
  returnPath: safeReturnPath(returnPath),
});

export const isTwoFactorState = (state) => Boolean(state && state.twoFactor === true);

/**
 * Returns `finish(result, returnPath)` for a `signed_in` response:
 *   - `next` on the API origin  -> location.assign(next) (followNext does the origin check);
 *   - no `next`, or a refused one -> the app's login(returnPath): a fresh PKCE authorize that gets SSO
 *     through the Identity cookie the API just set.
 */
export function useFinishSignIn() {
  const startLogin = useAccountLogin();
  return useCallback(
    (result, returnPath) => {
      const next = result && typeof result.next === "string" ? result.next : null;
      if (next && followNext(next)) return;
      startLogin(safeReturnPath(returnPath));
    },
    [startLogin]
  );
}

/**
 * Returns `expire({ loginChallenge, returnPath })`: back to /account/login after
 * two_factor_session_expired, with a notice the sign-in screen shows.
 */
export function useSignInExpired() {
  const navigate = useNavigate();
  return useCallback(
    (state) =>
      navigate(signInUrl(state || {}), { replace: true, state: { notice: "errors.two_factor_session_expired" } }),
    [navigate]
  );
}

/** A TOTP code as typed: whitespace and hyphens removed (authenticator apps group the digits). */
export const normalizeCode = (raw) => String(raw || "").replace(/[\s-]+/g, "");

/**
 * A recovery code as typed: whitespace removed only. Identity recovery codes are "xxxxx-xxxxx" and the
 * hyphen is part of the stored code (the Razor page also stripped spaces only).
 */
export const normalizeRecoveryCode = (raw) => String(raw || "").replace(/\s+/g, "");
