import { createContext, useContext, useMemo } from "react";

// ─────────────────────────────────────────────────────────────────────────────────────────────────
// The app's session as the /account/manage screens need it. This module may not import app code, so the
// app hands its auth state in through <AccountSessionProvider>:
//   resolved         the app's initial session check has finished (nothing is decided before that)
//   isAuthenticated  signed in, as far as the app knows; the API's 401 stays authoritative
//   resync()         after a 401: re-establish the API session; resolves to true when a retry makes sense
//   endSession()     local logout only, for when the server has already ended the session (account deleted)
// Without a provider the screens rely on the API's answers alone.
// ─────────────────────────────────────────────────────────────────────────────────────────────────

const noResync = () => Promise.resolve(false);
const noop = () => {};

const AccountSessionContext = createContext(
  Object.freeze({ resolved: true, isAuthenticated: true, resync: noResync, endSession: noop })
);

export const AccountSessionProvider = ({
  resolved = true,
  isAuthenticated = true,
  resync = noResync,
  endSession = noop,
  children,
}) => {
  const value = useMemo(
    () => ({ resolved, isAuthenticated, resync, endSession }),
    [resolved, isAuthenticated, resync, endSession]
  );
  return <AccountSessionContext.Provider value={value}>{children}</AccountSessionContext.Provider>;
};

export const useAccountSession = () => useContext(AccountSessionContext);
