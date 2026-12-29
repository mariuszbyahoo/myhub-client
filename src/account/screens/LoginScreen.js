import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link as RouterLink, useLocation, useNavigate, useSearchParams } from "react-router-dom";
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
import { safeReturnPath, useAccountLogin } from "../AccountLoginContext";
import { formErrorsFor } from "./formErrors";
import { twoFactorState, useFinishSignIn } from "./signInFlow";

// /account/login?login_challenge=&returnPath= (design §2.4, §2.6): email + password + remember me ->
// POST /account/login.
//   signed_in (+ next)          -> followNext(next) (API-origin check), else the app's login(returnPath)
//   two_factor_required         -> /account/login/2fa, challenge in router state only
//   401 invalid_credentials     -> one generic message (unknown email, wrong password and lockout alike)
//   403 email_not_confirmed     -> message + "resend confirmation" CTA
//   400 login_challenge_invalid -> restart login() (a fresh authorize issues a new challenge)
//   429                         -> "try again in N s/min"

const EMPTY_ERRORS = Object.freeze({ fields: {}, banner: null });

const LoginScreen = () => {
  const { t } = useTranslation(ACCOUNT_NS);
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const loginChallenge = searchParams.get("login_challenge") || undefined;
  const returnPath = safeReturnPath(searchParams.get("returnPath"));
  const startLogin = useAccountLogin();
  const finishSignIn = useFinishSignIn();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [rememberMe, setRememberMe] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [redirecting, setRedirecting] = useState(false);
  const [errors, setErrors] = useState(EMPTY_ERRORS);
  const [emailNotConfirmed, setEmailNotConfirmed] = useState(false);
  // A notice handed over by another screen (2FA session expired), shown until the next submit.
  const [notice, setNotice] = useState(() =>
    typeof location.state?.notice === "string" ? location.state.notice : null
  );

  const onSubmit = async (e) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setErrors(EMPTY_ERRORS);
    setEmailNotConfirmed(false);
    setNotice(null);
    try {
      const result = await accountApi.post("/account/login", {
        email: email.trim(),
        password,
        rememberMe,
        loginChallenge,
      });
      if (result?.status === "two_factor_required") {
        navigate(ACCOUNT_PATHS.signInTwoFactor, { state: twoFactorState({ loginChallenge, rememberMe, returnPath }) });
        return;
      }
      if (result?.status === "signed_in") {
        setRedirecting(true);
        finishSignIn(result, returnPath);
        return;
      }
      setErrors({ fields: {}, banner: errorKeyFor("unknown_error") });
      setSubmitting(false);
    } catch (err) {
      if (err?.name === "AbortError") return;
      if (err?.code === "login_challenge_invalid") {
        setRedirecting(true);
        setErrors({ fields: {}, banner: errorKeyFor(err) });
        startLogin(returnPath);
        return;
      }
      if (err?.code === "invalid_credentials") {
        // One generic message whatever the cause; never per-field hints that would tell which one was wrong.
        setErrors({ fields: {}, banner: errorKeyFor("invalid_credentials") });
        setPassword("");
      } else {
        setErrors(formErrorsFor(err));
        setEmailNotConfirmed(err?.code === "email_not_confirmed");
      }
      setSubmitting(false);
    }
  };

  const fieldText = (field) => {
    const keys = errors.fields[field];
    return keys && keys.length ? keys.map((k) => t(k)).join(" ") : null;
  };
  const emailError = fieldText("email");
  const passwordError = fieldText("password");
  const withChallenge = (path) =>
    loginChallenge ? `${path}?login_challenge=${encodeURIComponent(loginChallenge)}` : path;

  return (
    <Box component="form" noValidate onSubmit={onSubmit} aria-labelledby="account-login-title">
      <Typography id="account-login-title" component="h1" variant="h5" gutterBottom>
        {t("login.title")}
      </Typography>
      {notice && !errors.banner && (
        <Alert severity="info" sx={{ mb: 2 }}>
          {t(notice)}
        </Alert>
      )}
      {errors.banner && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {t(errors.banner, errors.bannerValues)}
          {emailNotConfirmed && (
            <>
              {" "}
              <Link component={RouterLink} to={ACCOUNT_PATHS.resendConfirmation}>
                {t("login.resendConfirmation")}
              </Link>
            </>
          )}
        </Alert>
      )}
      <TextField
        label={t("login.email")}
        type="email"
        name="email"
        autoComplete="username"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        error={Boolean(emailError)}
        helperText={emailError || " "}
        required
        fullWidth
        margin="normal"
      />
      <TextField
        label={t("login.password")}
        type="password"
        name="password"
        autoComplete="current-password"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        error={Boolean(passwordError)}
        helperText={passwordError || " "}
        required
        fullWidth
        margin="normal"
      />
      <FormControlLabel
        control={
          <Checkbox name="rememberMe" checked={rememberMe} onChange={(e) => setRememberMe(e.target.checked)} />
        }
        label={t("login.rememberMe")}
      />
      <Button type="submit" variant="contained" fullWidth disabled={submitting || redirecting} sx={{ mt: 2 }}>
        {redirecting ? t("login.redirecting") : t("login.submit")}
      </Button>
      <Typography variant="body2" sx={{ mt: 2 }}>
        <Link component={RouterLink} to={ACCOUNT_PATHS.forgotPassword}>
          {t("login.forgotPassword")}
        </Link>
      </Typography>
      <Typography variant="body2" sx={{ mt: 1 }}>
        {t("login.noAccount")}{" "}
        <Link component={RouterLink} to={withChallenge(ACCOUNT_PATHS.register)}>
          {t("login.register")}
        </Link>
      </Typography>
    </Box>
  );
};

export default LoginScreen;
