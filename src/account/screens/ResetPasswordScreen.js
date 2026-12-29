import { useLayoutEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link as RouterLink, useLocation } from "react-router-dom";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import accountApi, { isAccountApiError } from "../accountApi";
import { ACCOUNT_NS } from "../i18n";
import { ACCOUNT_PATHS } from "../routes";
import { formErrorsFor } from "./formErrors";
import { stripQueryParams } from "./linkParams";
import PasswordHintList from "./PasswordHintList";

// /account/reset-password?code (email link, design §2.6).
//
//   1. render:        `code` is copied from the router location into component state (pure);
//   2. layout effect: history.replaceState removes it from the address bar, before any other effect and
//                     before the user can submit;
//   3. submit:        POST /account/reset-password {email, code, password} with the in-memory code.
// The app keeps the analytics beacon off this route (isEmailLinkPath).
//
// 204 -> "Log in". 400 invalid_or_expired_link (also returned for an unknown email, so it reveals nothing)
// -> a CTA to request a new link. 400 validation_failed -> Identity password codes on the password field.

export const RESET_LINK_PARAMS = Object.freeze(["code"]);

const MISMATCH_KEY = "resetPassword.mismatch";

function readCode(search) {
  return (new URLSearchParams(search).get("code") || "").trim() || null;
}

const RequestNewLinkCta = ({ t }) => (
  <Button component={RouterLink} to={ACCOUNT_PATHS.forgotPassword} variant="contained" sx={{ mt: 2 }}>
    {t("resetPassword.requestNew")}
  </Button>
);

const ResetPasswordScreen = () => {
  const { t } = useTranslation(ACCOUNT_NS);
  const location = useLocation();
  // Read once: the router never learns about the replaceState below.
  const [code] = useState(() => readCode(location.search));
  const [status, setStatus] = useState(() => (code ? "form" : "invalid"));
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errors, setErrors] = useState({ fields: {}, banner: null });

  useLayoutEffect(() => {
    stripQueryParams(RESET_LINK_PARAMS);
  }, []);

  const onSubmit = async (e) => {
    e.preventDefault();
    if (submitting) return;
    if (password !== confirmPassword) {
      setErrors({ fields: { confirmPassword: [MISMATCH_KEY] }, banner: null });
      return;
    }
    setSubmitting(true);
    setErrors({ fields: {}, banner: null });
    try {
      await accountApi.post("/account/reset-password", { email: email.trim(), code, password });
      setStatus("done");
    } catch (err) {
      if (err?.name === "AbortError") return;
      if (isAccountApiError(err) && err.code === "invalid_or_expired_link") {
        setStatus("invalid");
        return;
      }
      setErrors(formErrorsFor(err));
      setSubmitting(false);
    }
  };

  if (status === "done") {
    return (
      <>
        <Typography component="h1" variant="h5" gutterBottom>
          {t("resetPassword.doneTitle")}
        </Typography>
        <Typography variant="body1">{t("resetPassword.doneBody")}</Typography>
        <Button href={ACCOUNT_PATHS.login} variant="contained" sx={{ mt: 2 }}>
          {t("resetPassword.logIn")}
        </Button>
      </>
    );
  }

  if (status === "invalid") {
    return (
      <>
        <Typography component="h1" variant="h5" gutterBottom>
          {t("resetPassword.invalidTitle")}
        </Typography>
        <Alert severity="error">{t("errors.invalid_or_expired_link")}</Alert>
        <RequestNewLinkCta t={t} />
      </>
    );
  }

  const fieldText = (field) => {
    const keys = errors.fields[field];
    return keys && keys.length ? keys.map((k) => t(k)).join(" ") : null;
  };
  const emailError = fieldText("email");
  const passwordError = fieldText("password");
  const confirmError = fieldText("confirmPassword");

  return (
    <Box component="form" noValidate onSubmit={onSubmit} aria-labelledby="account-reset-title">
      <Typography id="account-reset-title" component="h1" variant="h5" gutterBottom>
        {t("resetPassword.title")}
      </Typography>
      {errors.banner && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {t(errors.banner, errors.bannerValues)}
        </Alert>
      )}
      <TextField
        label={t("resetPassword.email")}
        type="email"
        name="email"
        autoComplete="email"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        error={Boolean(emailError)}
        helperText={emailError || " "}
        required
        fullWidth
        margin="normal"
      />
      <TextField
        label={t("resetPassword.password")}
        type="password"
        name="password"
        autoComplete="new-password"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        error={Boolean(passwordError)}
        helperText={passwordError || " "}
        required
        fullWidth
        margin="normal"
      />
      <TextField
        label={t("resetPassword.confirmPassword")}
        type="password"
        name="confirmPassword"
        autoComplete="new-password"
        value={confirmPassword}
        onChange={(e) => setConfirmPassword(e.target.value)}
        error={Boolean(confirmError)}
        helperText={confirmError || " "}
        required
        fullWidth
        margin="normal"
      />
      <PasswordHintList password={password} t={t} />
      <Button type="submit" variant="contained" fullWidth disabled={submitting} sx={{ mt: 3 }}>
        {t("resetPassword.submit")}
      </Button>
    </Box>
  );
};

export default ResetPasswordScreen;
