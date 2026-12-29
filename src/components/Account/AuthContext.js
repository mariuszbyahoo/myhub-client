// AuthContext.js
import {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
} from "react";
import {
  deleteCookie,
  generateCodeChallenge,
  generateRandomString,
  setAuthCookie,
} from "./authHelper";
import jwtDecode from "jwt-decode";
import {
  authFetch,
  clearSession,
  hasSession,
  markSession,
  onTokenResponse,
  refreshSession,
  startAuthSession,
  subscribe,
} from "./authSession";
import { accountApi, errorPath, safeReturnPath } from "../../account";
import { isStripeOnboardingRefreshPath, openStripeOnboarding } from "../Stripe/onboardingLink";
import { apiFetch } from "../Helpers/apiFetch";
import { useNavigate } from "react-router-dom";
import Cookies from "js-cookie";
import moment from "moment";
import runtimeConfig from "../../runtimeConfig";

const AuthContext = createContext();

/**
 * AuthContext gives access to:
 *  isAuthenticated,
 *  userEmail,
 *  requestAccessToken,
 *  refreshTokens,
 *  logout,
 *  generatePkceData,
 *  login,
 *  isUserMenuLoading,
 * @returns AuthContext
 */
export const useAuth = () => {
  return useContext(AuthContext);
};

export const AuthProvider = ({ children }) => {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [isUserMenuLoading, setIsUserMenuLoading] = useState(false);
  // False until the initial /auth/isAuthenticated check has run at least once. Consumers that must
  // branch on auth state at mount (e.g. the auth-aware root redirect) wait on this so they never act
  // on the initial default (isAuthenticated=false before the check completes) and bounce a logged-in
  // user to the anonymous destination.
  const [authResolved, setAuthResolved] = useState(false);
  const [userEmail, setUserEmail] = useState("");
  const [userRole, setUserRole] = useState("");
  const [isAwaitingForSubscription, setIsAwaitingForSubscription] =
    useState(false); // HACK use this one inside of NavMenu
  const [clientId, setClientId] = useState(runtimeConfig.clientId);
  const [stripeAccountStatus, setStripeAccountStatus] = useState({ data: 3 });
  const [
    stripeAccountVerificationPending,
    setStripeAccountVerificationPending,
  ] = useState(false);
  const [subscriptionStartDateLocal, setSubscriptionStartDateLocal] =
    useState("");
  const [subscriptionEndDateLocal, setSubscriptionEndDateLocal] = useState("");
  const navigate = useNavigate();

  // Applies the claims of a fresh access token to the React state. Returns the role.
  const applyAccessToken = (accessToken) => {
    const decodedToken = jwtDecode(accessToken);
    setUserRole(decodedToken.role);
    setUserEmail(decodedToken.email);
    setIsAuthenticated(true);
    return decodedToken.role;
  };

  const clearAuthState = () => {
    setIsAuthenticated(false);
    setUserEmail("");
    setUserRole("");
  };

  // The shared session module (KAN-155) owns every refresh. Mirror its outcomes into React state:
  // a refresh anywhere in the app updates the claims, and an ended session shows "logged out". Only a
  // session that ended while the user was making a request routes to the "Please login again" page;
  // a background (scheduled) expiry just shows the logged-out UI. Anonymous visitors never get here:
  // the module emits "expired" only for a browser that had a session.
  useEffect(() => {
    const stop = startAuthSession();
    const offTokens = subscribe("tokens", (data) => {
      if (data?.access_token) {
        try {
          const role = applyAccessToken(data.access_token);
          if (role && role !== "admin" && role !== "ADMIN") setSubscriptionDates();
        } catch (err) {
          console.error("Could not decode the refreshed access token:", err);
        }
      }
    });
    const offExpired = subscribe("expired", ({ source } = {}) => {
      clearAuthState();
      if (source === "request") navigate("/logout");
    });
    return () => {
      offTokens();
      offExpired();
      stop();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const probe = () =>
    apiFetch(
      `https://${runtimeConfig.apiAddress}/auth/isAuthenticated?clientId=${clientId}`,
      { credentials: "include" }
    );

  /**
   * For the /account/manage screens: re-establish the API session after a 401. The probe re-issues the
   * Identity cookie from a valid stac; when the stac expired, one shared refresh runs first. Resolves to
   * false when the user has to sign in again. Never rejects.
   */
  const resyncSession = async () => {
    const probeSignedIn = async () => {
      const response = await probe();
      return response.ok && Boolean((await response.json())?.isAuthenticated);
    };
    try {
      if (await probeSignedIn()) return true;
      if (!hasSession()) return false;
      const result = await refreshSession();
      return result.ok && (await probeSignedIn());
    } catch (err) {
      console.error("Could not re-establish the session:", err);
      return false;
    }
  };

  /** Log out locally only: the server already ended the session (the account was deleted). */
  const endLocalSession = () => {
    clearSession();
    clearAuthState();
  };

  const afterSignIn = async (role) => {
    if (role === "admin" || role === "ADMIN") {
      await delayedCheckStripeAccountStatus(true);
    } else if (role) {
      await setSubscriptionDates();
    }
  };

  // Check if the user is authenticated on initial render
  useEffect(() => {
    const checkAuthentication = async () => {
      try {
        setIsUserMenuLoading(true);
        // A pure status probe (KAN-151): it never refreshes. When it says "not authenticated" but this
        // browser had a session, the stac merely expired and the ltrt may still be valid, so refresh
        // through the shared single-flight module. A 400 there means logged out: show it, no loop.
        let response = await probe();
        let data = response.ok ? await response.json() : null;
        if (response.ok && !data?.isAuthenticated && hasSession()) {
          const result = await refreshSession();
          if (result.ok && result.data?.access_token) {
            // The module's "tokens" event already applied the claims.
            await afterSignIn(jwtDecode(result.data.access_token).role);
            return;
          }
          if (result.ok) {
            // Another tab refreshed for us; the cookies are shared, so the probe now sees them.
            response = await probe();
            data = response.ok ? await response.json() : null;
          }
        }
        if (response.ok && data?.isAuthenticated) {
          markSession();
          setUserEmail(data.email);
          setUserRole(data.userRole);
          setIsAuthenticated(true);
          await afterSignIn(data.userRole);
        } else {
          if (response.status === 401) clearSession(); // tampered/foreign stac: the server dropped both cookies
          setIsAuthenticated(false);
        }
      } catch (error) {
        console.error("Error checking authentication status: ", error);
      } finally {
        setIsUserMenuLoading(false);
        setAuthResolved(true);
      }
    };

    checkAuthentication();
    // probe/afterSignIn are re-created per render but only read clientId and stable setters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clientId]);

  const delayedCheckStripeAccountStatus = async (checkImmediately) => {
    checkImmediately && (await checkStripeAccountStatus(false));
    setTimeout(async () => {
      await checkStripeAccountStatus(true);
    }, 60000);
  };

  const startStripeOnboarding = async () => {
    // That screen requests the link itself; a second request could create a second Stripe account.
    if (isStripeOnboardingRefreshPath(window.location.pathname)) return;
    const result = await openStripeOnboarding();
    // 401: the session ended, and the "expired" event already handled it.
    if (!result.ok && result.status !== 401) navigate(errorPath(result.status));
  };

  const checkStripeAccountStatus = async (usingRecurency) => {
    setStripeAccountVerificationPending(true);
    const connectAccountResponse = await authFetch(
      `https://${runtimeConfig.apiAddress}/stripeAccounts/IsSetUp`,
      {
        credentials: "include",
      }
    );
    if (connectAccountResponse.ok) {
      let connectAccountResult = await connectAccountResponse.json();
      setStripeAccountStatus(connectAccountResult);
      switch (connectAccountResult.data) {
        case 0:
        case 1:
          await startStripeOnboarding();
          break;
        case 2:
          setStripeAccountVerificationPending(false);
          break;
        case 3:
          usingRecurency && (await delayedCheckStripeAccountStatus(false));
          break;
        default:
          setStripeAccountVerificationPending(false);
          throw new Error("API returned invalid key for stripe onboarding");
      }
    }
    setStripeAccountVerificationPending(false);
  };

  const fetchAccessToken = async (
    body,
    shouldNavigate = true,
    logsOut = false
  ) => {
    try {
      const response = await apiFetch(
        `https://${runtimeConfig.apiAddress}/auth/token`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/x-www-form-urlencoded",
          },
          body: body,
          credentials: "include",
        }
      );
      if (response.ok) {
        const data = await response.json();
        const role = applyAccessToken(data.access_token);
        // Marks the session and schedules the proactive refresh at expires_in - 60 s.
        onTokenResponse(data);
        const stateCookie = Cookies.get(
          runtimeConfig.stateCookieName
        );
        let returnPath = "/library";

        if (role === "admin" || role === "ADMIN")
          await checkStripeAccountStatus(role);
        else if (role) {
          await setSubscriptionDates();
        }

        if (stateCookie) {
          const containsReturnPath = stateCookie.split("|").length > 1;
          if (containsReturnPath) {
            returnPath = decodeURIComponent(stateCookie.split("|")[0]);
          }
        }
        shouldNavigate && navigate(returnPath);
        deleteCookie(runtimeConfig.stateCookieName);
      } else if (response.status == "400") {
        var res = "LoginAgain";
        if (logsOut) {
          await logout("/library");
        }
        return res;
      } else {
        console.error("Error requesting access token: ", response.statusText);
      }
    } catch (err) {
      console.error(`Error while fetching the AccessToken: ${err}`);
    }
    return "";
  };

  const setSubscriptionDates = async () => {
    const response = await authFetch(
      `https://${runtimeConfig.apiAddress}/Users/SubscriptionDates`,
      {
        credentials: "include",
      }
    );
    if (response.ok) {
      // 204 No Content is the API's "this user has no subscription" answer — a one-time buyer, say.
      // It is 2xx, so response.ok does not filter it out, and its body is empty: calling .json() on it
      // throws "Unexpected end of JSON input". Treat it as no subscription without parsing.
      if (response.status === 204) {
        setIsAwaitingForSubscription(false);
        setSubscriptionStartDateLocal("");
        setSubscriptionEndDateLocal("");
        return;
      }
      try {
        const jsonData = await response.json();
        const utcEnd = jsonData ? moment.utc(jsonData.endDateUTC) : null;
        // The API returns null for sentinel dates (never subscribed). Defensively also reject an
        // invalid or pre-2000 end date so a sentinel value can never render as a real subscription.
        if (!jsonData || !utcEnd || !utcEnd.isValid() || utcEnd.year() < 2000) {
          setIsAwaitingForSubscription(false);
          setSubscriptionStartDateLocal("");
          setSubscriptionEndDateLocal("");
          return;
        }
        const utcBeginning = moment.utc(jsonData.startDateUTC);
        const utcNow = moment.utc();
        if (utcBeginning.isAfter(utcNow)) {
          setIsAwaitingForSubscription(true);
        } else {
          setIsAwaitingForSubscription(false);
        }
        setSubscriptionStartDateLocal(utcBeginning.local());
        setSubscriptionEndDateLocal(utcEnd.local());
      } catch (err) {
        console.error(err);
      }
    } else if (response.code === 201) {
      console.error("no user found with access token");
      // no user found
    } else {
      console.error("An error occured in AuthContext.setSubscripitonDates()");
      // some error occured
    }
  };

  // Kept for callers that need fresh claims on demand (e.g. after checkout, to pick up the new role).
  // It no longer POSTs by itself: it joins the shared single-flight refresh in authSession, so it can
  // never race another refresh. Returns "LoginAgain" when the server refused the refresh token.
  // Plain API calls must NOT use this; they go through authFetch, which refreshes on its own.
  const refreshTokens = useCallback(async (logsOut = true) => {
    const result = await refreshSession();
    if (result.ok) return "";
    if (result.loggedOut) {
      clearAuthState();
      if (logsOut) await logout("/library");
      return "LoginAgain";
    }
    return "";
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const requestAccessToken = useCallback(
    async (code, codeVerifier, logsOut) => {
      const redirectUri = runtimeConfig.redirectUri;
      const grantType = "authorization_code";
      try {
        const body = new URLSearchParams({
          grant_type: grantType,
          code: code,
          redirect_uri: redirectUri,
          client_id: clientId,
          code_verifier: codeVerifier,
        });

        fetchAccessToken(body, true, logsOut);
      } catch (error) {
        console.error("Error fetching access token:", error);
      }
    },
    []
  );

  const generatePkceData = () => {
    const { codeVerifier, codeChallenge } = generateCodeChallenge();
    return { codeVerifier, codeChallenge };
  };

  // The API ends the session on POST /account/logout only. Local state is dropped after the API
  // confirmed, so a failed logout is never shown as a successful one (the session cookies are HttpOnly, the
  // client cannot remove them). The final full page load, instead of navigate(), discards everything the
  // signed-in user had on screen or in memory.
  const logout = async (returnPath) => {
    try {
      await accountApi.post("/account/logout");
    } catch (err) {
      console.error("Logout failed:", err);
      navigate(errorPath("logout_failed"));
      return;
    }
    clearSession();
    window.location.assign(safeReturnPath(returnPath));
  };

  const login = async (pathToRedirectAfterLogin) => {
    const redirectUri = encodeURIComponent(runtimeConfig.redirectUri);
    const responseType = "code";
    const codeChallengeMethod = "S256";

    const { codeVerifier, codeChallenge } = generatePkceData();
    const state = pathToRedirectAfterLogin
      ? `${pathToRedirectAfterLogin}|${generateRandomString(32)}`
      : generateRandomString(32);
    const encodedState = encodeURIComponent(state);
    deleteCookie(runtimeConfig.stateCookieName);
    deleteCookie(runtimeConfig.codeVerifierCookieName);

    setAuthCookie(runtimeConfig.stateCookieName, state);
    setAuthCookie(
      runtimeConfig.codeVerifierCookieName,
      codeVerifier
    );
    const loginUrl = `https://${runtimeConfig.apiAddress}/auth/authorize?client_id=${clientId}&redirect_uri=${redirectUri}&response_type=${responseType}&state=${encodedState}&code_challenge=${codeChallenge}&code_challenge_method=${codeChallengeMethod}`;

    window.location.href = loginUrl;
  };

  const value = {
    isAuthenticated,
    authResolved,
    userEmail,
    userRole,
    requestAccessToken,
    refreshTokens,
    logout,
    resyncSession,
    endLocalSession,
    generatePkceData,
    login,
    isUserMenuLoading,
    checkStripeAccountStatus,
    stripeAccountStatus,
    stripeAccountVerificationPending,
    isAwaitingForSubscription,
    subscriptionStartDateLocal,
    subscriptionEndDateLocal,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};
