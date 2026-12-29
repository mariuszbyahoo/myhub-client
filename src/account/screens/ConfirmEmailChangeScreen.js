import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link as RouterLink, useLocation } from "react-router-dom";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import CircularProgress from "@mui/material/CircularProgress";
import Typography from "@mui/material/Typography";
import accountApi, { isAccountApiError } from "../accountApi";
import { ACCOUNT_NS } from "../i18n";
import { ACCOUNT_PATHS } from "../routes";
import { formErrorsFor } from "./formErrors";
import { stripQueryParams } from "./linkParams";

// /account/confirm-email-change?userId&email&code (email link, design §2.6). Same order as ConfirmEmailScreen:
// copy the params into state, strip them from the address bar in a layout effect, then POST the in-memory copy.
// Anonymous: the link may be opened in a browser that is not signed in.

export const EMAIL_CHANGE_LINK_PARAMS = Object.freeze(["userId", "email", "code"]);

function readLinkParams(search) {
  const params = new URLSearchParams(search);
  const [userId, email, code] = EMAIL_CHANGE_LINK_PARAMS.map((name) => (params.get(name) || "").trim());
  return userId && email && code ? { userId, email, code } : null;
}

const ConfirmEmailChangeScreen = () => {
  const { t } = useTranslation(ACCOUNT_NS);
  const location = useLocation();
  const [link] = useState(() => readLinkParams(location.search));
  const [state, setState] = useState(() => ({ status: link ? "pending" : "invalid" }));
  const started = useRef(false);

  useLayoutEffect(() => {
    stripQueryParams(EMAIL_CHANGE_LINK_PARAMS);
  }, []);

  const confirm = useCallback(async () => {
    setState({ status: "pending" });
    try {
      await accountApi.post("/account/confirm-email-change", link);
      setState({ status: "confirmed" });
    } catch (err) {
      if (isAccountApiError(err) && err.code === "invalid_or_expired_link") setState({ status: "invalid" });
      else setState({ status: "error", errors: formErrorsFor(err) });
    }
  }, [link]);

  useEffect(() => {
    // StrictMode runs effects twice; the code is single-use, so it must be sent once.
    if (!link || started.current) return;
    started.current = true;
    confirm();
  }, [link, confirm]);

  if (state.status === "pending") {
    return (
      <Box sx={{ display: "flex", alignItems: "center", gap: 2 }} role="status">
        <CircularProgress size={24} />
        <Typography>{t("confirmEmailChange.pending")}</Typography>
      </Box>
    );
  }

  if (state.status === "confirmed") {
    return (
      <>
        <Typography component="h1" variant="h5" gutterBottom>
          {t("confirmEmailChange.confirmedTitle")}
        </Typography>
        <Typography variant="body1">{t("confirmEmailChange.confirmedBody")}</Typography>
        <Button component={RouterLink} to={ACCOUNT_PATHS.manage} variant="contained" sx={{ mt: 2 }}>
          {t("confirmEmailChange.manage")}
        </Button>
      </>
    );
  }

  if (state.status === "invalid") {
    return (
      <>
        <Typography component="h1" variant="h5" gutterBottom>
          {t("confirmEmailChange.invalidTitle")}
        </Typography>
        <Alert severity="error">{t("errors.invalid_or_expired_link")}</Alert>
        <Button component={RouterLink} to={ACCOUNT_PATHS.manageEmail} variant="contained" sx={{ mt: 2 }}>
          {t("confirmEmailChange.requestNew")}
        </Button>
      </>
    );
  }

  // Transient failure (network, rate limit, server): the code is still in memory, so offer a retry.
  return (
    <>
      <Typography component="h1" variant="h5" gutterBottom>
        {t("confirmEmailChange.errorTitle")}
      </Typography>
      <Alert severity="error">{t(state.errors.banner || "errors.unknown_error", state.errors.bannerValues)}</Alert>
      <Button onClick={confirm} variant="outlined" sx={{ mt: 2 }}>
        {t("confirmEmailChange.retry")}
      </Button>
    </>
  );
};

export default ConfirmEmailChangeScreen;
