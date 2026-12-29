import { createContext, useContext } from "react";
import { ACCOUNT_PATHS } from "./routes";

// ─────────────────────────────────────────────────────────────────────────────────────────────────
// How the sign-in screens start the app's PKCE flow (design §2.4).
//
// After `signed_in` without a `next`, or after `login_challenge_invalid`, the screens must call the app's
// `login(returnPath)` (AuthContext): it creates a fresh PKCE verifier/state and navigates to
// /auth/authorize, which now finds the Identity cookie and issues a code (SSO). This module may not import
// app code, so the app hands `login` in through <AccountLoginProvider startLogin={login}>.
//
// Without a provider the fallback navigates to the app's PKCE entry route (/login), which calls login()
// itself — slower (one extra page) but equivalent.
// ─────────────────────────────────────────────────────────────────────────────────────────────────

export const DEFAULT_RETURN_PATH = "/library";

// Same shape the API accepts for logout's returnPath (design §2.4): a plain absolute path, no scheme, no
// host, no query, no "//". Anything else falls back to DEFAULT_RETURN_PATH.
const RETURN_PATH_RE = /^\/[A-Za-z0-9/_-]*$/;

/** `raw` when it is a safe in-app path, otherwise DEFAULT_RETURN_PATH. */
export function safeReturnPath(raw) {
  if (typeof raw !== "string" || !RETURN_PATH_RE.test(raw) || raw.startsWith("//")) return DEFAULT_RETURN_PATH;
  return raw;
}

const fallbackStartLogin = () => window.location.assign(ACCOUNT_PATHS.login);

const AccountLoginContext = createContext(fallbackStartLogin);

/** Supplies the app's `login(returnPath)` to the sign-in screens. */
export const AccountLoginProvider = ({ startLogin, children }) => (
  <AccountLoginContext.Provider value={typeof startLogin === "function" ? startLogin : fallbackStartLogin}>
    {children}
  </AccountLoginContext.Provider>
);

/** `startLogin(returnPath)`: the app's PKCE login, or the /login fallback. */
export const useAccountLogin = () => useContext(AccountLoginContext);
