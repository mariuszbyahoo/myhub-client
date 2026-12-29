import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link as RouterLink, Navigate, useLocation } from "react-router-dom";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Checkbox from "@mui/material/Checkbox";
import FormControlLabel from "@mui/material/FormControlLabel";
import Link from "@mui/material/Link";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import accountApi from "../accountApi";
import { errorKeyFor } from "../errorCodes";
import { ACCOUNT_NS } from "../i18n";
import { ACCOUNT_PATHS } from "../routes";
import { formErrorsFor } from "./formErrors";
import { isTwoFactorState, normalizeCode, signInUrl, useFinishSignIn, useSignInExpired } from "./signInFlow";

// /account/login/2fa (design §2.6): TOTP code + "remember this browser" -> POST /account/login/2fa with
// { code, rememberMe, rememberBrowser, loginChallenge? }. The challenge and rememberMe come from the
// router state the password step set (never from storage); opened without that state, the screen sends
// the user to /account/login.
//   signed_in                         -> followNext(next) or the app's login(returnPath)
//   401 invalid_two_factor_code       -> message, try again
//   401 two_factor_session_expired    -> back to /account/login (same challenge) with a notice
//   429                               -> "try again in N s/min"

const EMPTY_ERRORS = Object.freeze({ fields: {}, banner: null });

const TwoFactorScreen = () => {
  const { t } = useTranslation(ACCOUNT_NS);
  const { state } = useLocation();
  const finishSignIn = useFinishSignIn();
  const expire = useSignInExpired();

  const [code, setCode] = useState("");
  const [rememberBrowser, setRememberBrowser] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [redirecting, setRedirecting] = useState(false);
  const [errors, setErrors] = useState(EMPTY_ERRORS);

  if (!isTwoFactorState(state)) return <Navigate to={ACCOUNT_PATHS.signIn} replace />;
  const { loginChallenge, rememberMe, returnPath } = state;

  const onSubmit = async (e) => {
    e.preventDefault();
    const normalized = normalizeCode(code);
    if (submitting || !normalized) return;
    setSubmitting(true);
    setErrors(EMPTY_ERRORS);
    try {
      const result = await accountApi.post("/account/login/2fa", {
        code: normalized,
        rememberMe,
        rememberBrowser,
        loginChallenge,
      });
      if (result?.status === "signed_in") {
        setRedirecting(true);
        finishSignIn(result, returnPath);
        return;
      }
      setErrors({ fields: {}, banner: errorKeyFor("unknown_error") });
      setSubmitting(false);
    } catch (err) {
      if (err?.name === "AbortError") return;
      if (err?.code === "two_factor_session_expired") {
        expire(state);
        return;
      }
      setErrors(formErrorsFor(err));
      setCode("");
      setSubmitting(false);
    }
  };

  return (
    <Box component="form" noValidate onSubmit={onSubmit} aria-labelledby="account-2fa-title">
      <Typography id="account-2fa-title" component="h1" variant="h5" gutterBottom>
        {t("twoFactor.title")}
      </Typography>
      <Typography variant="body2" sx={{ mb: 1 }}>
        {t("twoFactor.intro")}
      </Typography>
      {errors.banner && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {t(errors.banner, errors.bannerValues)}
        </Alert>
      )}
      <TextField
        label={t("twoFactor.code")}
        name="code"
        autoComplete="one-time-code"
        inputProps={{ inputMode: "numeric", maxLength: 9 }}
        value={code}
        onChange={(e) => setCode(e.target.value)}
        required
        fullWidth
        autoFocus
        margin="normal"
      />
      <FormControlLabel
        control={
          <Checkbox
            name="rememberBrowser"
            checked={rememberBrowser}
            onChange={(e) => setRememberBrowser(e.target.checked)}
          />
        }
        label={t("twoFactor.rememberBrowser")}
      />
      <Button
        type="submit"
        variant="contained"
        fullWidth
        disabled={submitting || redirecting || !normalizeCode(code)}
        sx={{ mt: 2 }}
      >
        {redirecting ? t("login.redirecting") : t("twoFactor.submit")}
      </Button>
      <Typography variant="body2" sx={{ mt: 2 }}>
        {t("twoFactor.noDevice")}{" "}
        <Link component={RouterLink} to={ACCOUNT_PATHS.signInRecovery} state={state}>
          {t("twoFactor.useRecoveryCode")}
        </Link>
      </Typography>
      <Typography variant="body2" sx={{ mt: 1 }}>
        <Link component={RouterLink} to={signInUrl(state)}>
          {t("twoFactor.backToLogin")}
        </Link>
      </Typography>
    </Box>
  );
};

export default TwoFactorScreen;
