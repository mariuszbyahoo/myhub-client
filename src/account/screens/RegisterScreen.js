import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link as RouterLink, useNavigate, useSearchParams } from "react-router-dom";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Link from "@mui/material/Link";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import accountApi from "../accountApi";
import { ACCOUNT_NS } from "../i18n";
import { ACCOUNT_PATHS } from "../routes";
import { formErrorsFor } from "./formErrors";
import PasswordHintList from "./PasswordHintList";

// /account/register (design §2.6): email + password -> POST /account/register. Every 2xx (the API answers
// 202 for new AND existing addresses — no enumeration) goes to /account/register/check-email. Errors come
// from `code` / `errors` only (disposable_email, Identity password codes), never from title/detail.

const RegisterScreen = () => {
  const { t } = useTranslation(ACCOUNT_NS);
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const loginChallenge = searchParams.get("login_challenge") || undefined;

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errors, setErrors] = useState({ fields: {}, banner: null });

  const onSubmit = async (e) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setErrors({ fields: {}, banner: null });
    try {
      await accountApi.post("/account/register", { email: email.trim(), password, loginChallenge });
      navigate(ACCOUNT_PATHS.registerCheckEmail);
    } catch (err) {
      if (err?.name === "AbortError") return;
      setErrors(formErrorsFor(err));
      setSubmitting(false);
    }
  };

  const fieldText = (field) => {
    const keys = errors.fields[field];
    return keys && keys.length ? keys.map((k) => t(k)).join(" ") : null;
  };
  const emailError = fieldText("email");
  const passwordError = fieldText("password");

  return (
    <Box component="form" noValidate onSubmit={onSubmit} aria-labelledby="account-register-title">
      <Typography id="account-register-title" component="h1" variant="h5" gutterBottom>
        {t("register.title")}
      </Typography>
      {errors.banner && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {t(errors.banner, errors.bannerValues)}
        </Alert>
      )}
      <TextField
        label={t("register.email")}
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
        label={t("register.password")}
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
      <PasswordHintList password={password} t={t} />
      <Button type="submit" variant="contained" fullWidth disabled={submitting} sx={{ mt: 3 }}>
        {t("register.submit")}
      </Button>
      <Typography variant="body2" sx={{ mt: 2 }}>
        {t("register.haveAccount")}{" "}
        <Link href={ACCOUNT_PATHS.login}>{t("register.logIn")}</Link>
      </Typography>
      <Typography variant="body2" sx={{ mt: 1 }}>
        <Link component={RouterLink} to={ACCOUNT_PATHS.resendConfirmation}>
          {t("register.resendLink")}
        </Link>
      </Typography>
    </Box>
  );
};

export default RegisterScreen;
