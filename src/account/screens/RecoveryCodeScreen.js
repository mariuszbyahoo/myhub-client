import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link as RouterLink, Navigate, useLocation } from "react-router-dom";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Link from "@mui/material/Link";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import accountApi from "../accountApi";
import { errorKeyFor } from "../errorCodes";
import { ACCOUNT_NS } from "../i18n";
import { ACCOUNT_PATHS } from "../routes";
import { formErrorsFor } from "./formErrors";
import { isTwoFactorState, normalizeRecoveryCode, signInUrl, useFinishSignIn, useSignInExpired } from "./signInFlow";

// /account/login/recovery (design §2.6): recovery code -> POST /account/login/recovery with
// { recoveryCode, loginChallenge? }. Same router-state contract as the 2FA screen.
//   signed_in                         -> followNext(next) or the app's login(returnPath)
//   401 invalid_recovery_code         -> message, try again
//   401 two_factor_session_expired    -> back to /account/login (same challenge) with a notice
//   429                               -> "try again in N s/min"

const EMPTY_ERRORS = Object.freeze({ fields: {}, banner: null });

const RecoveryCodeScreen = () => {
  const { t } = useTranslation(ACCOUNT_NS);
  const { state } = useLocation();
  const finishSignIn = useFinishSignIn();
  const expire = useSignInExpired();

  const [recoveryCode, setRecoveryCode] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [redirecting, setRedirecting] = useState(false);
  const [errors, setErrors] = useState(EMPTY_ERRORS);

  if (!isTwoFactorState(state)) return <Navigate to={ACCOUNT_PATHS.signIn} replace />;
  const { loginChallenge, returnPath } = state;

  const onSubmit = async (e) => {
    e.preventDefault();
    const normalized = normalizeRecoveryCode(recoveryCode);
    if (submitting || !normalized) return;
    setSubmitting(true);
    setErrors(EMPTY_ERRORS);
    try {
      const result = await accountApi.post("/account/login/recovery", { recoveryCode: normalized, loginChallenge });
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
      setRecoveryCode("");
      setSubmitting(false);
    }
  };

  return (
    <Box component="form" noValidate onSubmit={onSubmit} aria-labelledby="account-recovery-title">
      <Typography id="account-recovery-title" component="h1" variant="h5" gutterBottom>
        {t("recoveryCode.title")}
      </Typography>
      <Typography variant="body2" sx={{ mb: 1 }}>
        {t("recoveryCode.intro")}
      </Typography>
      {errors.banner && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {t(errors.banner, errors.bannerValues)}
        </Alert>
      )}
      <TextField
        label={t("recoveryCode.code")}
        name="recoveryCode"
        autoComplete="off"
        value={recoveryCode}
        onChange={(e) => setRecoveryCode(e.target.value)}
        required
        fullWidth
        autoFocus
        margin="normal"
      />
      <Button
        type="submit"
        variant="contained"
        fullWidth
        disabled={submitting || redirecting || !normalizeRecoveryCode(recoveryCode)}
        sx={{ mt: 2 }}
      >
        {redirecting ? t("login.redirecting") : t("recoveryCode.submit")}
      </Button>
      <Typography variant="body2" sx={{ mt: 2 }}>
        <Link component={RouterLink} to={ACCOUNT_PATHS.signInTwoFactor} state={state}>
          {t("recoveryCode.useAuthenticator")}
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

export default RecoveryCodeScreen;
