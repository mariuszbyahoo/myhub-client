import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link as RouterLink, useLocation } from "react-router-dom";
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import CircularProgress from "@mui/material/CircularProgress";
import Box from "@mui/material/Box";
import Link from "@mui/material/Link";
import Typography from "@mui/material/Typography";
import accountApi, { isAccountApiError } from "../accountApi";
import { errorKeyFor } from "../errorCodes";
import { ACCOUNT_NS } from "../i18n";
import { ACCOUNT_PATHS } from "../routes";
import { stripQueryParams } from "./linkParams";

// /account/confirm-email?userId&code (email link, design §2.6).
//
// The one-time code must not outlive the first render in the address bar: it would otherwise reach
// browser history, a bookmark, a shared screenshot, an analytics page view or a Referer. So:
//   1. render:          the params are copied from the router location into component state (pure);
//   2. layout effect:   history.replaceState removes them from the URL — before any other effect runs;
//   3. effect:          POST /account/confirm-email with the in-memory copy.
// The app also keeps the analytics beacon off this route (isEmailLinkPath).

export const LINK_PARAMS = Object.freeze(["userId", "code"]);

/** Removes LINK_PARAMS from the current URL without a navigation. Returns true when it changed the URL. */
export function stripLinkParams(win = window) {
  return stripQueryParams(LINK_PARAMS, win);
}

function readLinkParams(search) {
  const params = new URLSearchParams(search);
  const userId = (params.get("userId") || "").trim();
  const code = (params.get("code") || "").trim();
  return userId && code ? { userId, code } : null;
}

const ResendCta = ({ t }) => (
  <Button component={RouterLink} to={ACCOUNT_PATHS.resendConfirmation} variant="contained" sx={{ mt: 2 }}>
    {t("confirmEmail.resend")}
  </Button>
);

const ConfirmEmailScreen = () => {
  const { t } = useTranslation(ACCOUNT_NS);
  const location = useLocation();
  // Read once. The router never learns about the replaceState below, but a later re-render must not matter.
  const [link] = useState(() => readLinkParams(location.search));
  const [state, setState] = useState(() => (link ? { status: "pending" } : { status: "invalid" }));
  const started = useRef(false);

  useLayoutEffect(() => {
    stripLinkParams();
  }, []);

  const confirm = useCallback(async () => {
    setState({ status: "pending" });
    try {
      await accountApi.post("/account/confirm-email", { userId: link.userId, code: link.code });
      setState({ status: "confirmed" });
    } catch (err) {
      if (isAccountApiError(err) && err.code === "invalid_or_expired_link") setState({ status: "invalid" });
      else setState({ status: "error", errorKey: errorKeyFor(err) });
    }
  }, [link]);

  useEffect(() => {
    // StrictMode runs effects twice; the endpoint is idempotent, but one request is enough.
    if (!link || started.current) return;
    started.current = true;
    confirm();
  }, [link, confirm]);

  if (state.status === "pending") {
    return (
      <Box sx={{ display: "flex", alignItems: "center", gap: 2 }} role="status">
        <CircularProgress size={24} />
        <Typography>{t("confirmEmail.pending")}</Typography>
      </Box>
    );
  }

  if (state.status === "confirmed") {
    return (
      <>
        <Typography component="h1" variant="h5" gutterBottom>
          {t("confirmEmail.confirmedTitle")}
        </Typography>
        <Typography variant="body1">{t("confirmEmail.confirmedBody")}</Typography>
        <Button href={ACCOUNT_PATHS.login} variant="contained" sx={{ mt: 2 }}>
          {t("confirmEmail.logIn")}
        </Button>
      </>
    );
  }

  if (state.status === "invalid") {
    return (
      <>
        <Typography component="h1" variant="h5" gutterBottom>
          {t("confirmEmail.invalidTitle")}
        </Typography>
        <Alert severity="error">{t("errors.invalid_or_expired_link")}</Alert>
        <ResendCta t={t} />
      </>
    );
  }

  // Transient failure (network, timeout, rate limit, server): the code is still in memory, so offer a retry.
  return (
    <>
      <Typography component="h1" variant="h5" gutterBottom>
        {t("confirmEmail.errorTitle")}
      </Typography>
      <Alert severity="error">{t(state.errorKey)}</Alert>
      <Box sx={{ display: "flex", gap: 2, flexWrap: "wrap" }}>
        <Button onClick={confirm} variant="outlined" sx={{ mt: 2 }}>
          {t("confirmEmail.retry")}
        </Button>
        <ResendCta t={t} />
      </Box>
      <Typography variant="body2" sx={{ mt: 2 }}>
        <Link href={ACCOUNT_PATHS.login}>{t("confirmEmail.logIn")}</Link>
      </Typography>
    </>
  );
};

export default ConfirmEmailScreen;
