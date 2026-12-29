import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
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

// /account/forgot-password (design §2.6): email -> POST /account/forgot-password. The API answers 202 for
// every valid address (unknown, unconfirmed and confirmed alike — no enumeration), so every 2xx goes to the
// same /account/forgot-password/sent page, whose copy never says an email WAS sent.
const ForgotPasswordScreen = () => {
  const { t } = useTranslation(ACCOUNT_NS);
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errors, setErrors] = useState({ fields: {}, banner: null });

  const onSubmit = async (e) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setErrors({ fields: {}, banner: null });
    try {
      await accountApi.post("/account/forgot-password", { email: email.trim() });
      navigate(ACCOUNT_PATHS.forgotPasswordSent);
    } catch (err) {
      if (err?.name === "AbortError") return;
      setErrors(formErrorsFor(err));
      setSubmitting(false);
    }
  };

  const emailError = (errors.fields.email || []).map((k) => t(k)).join(" ");
  return (
    <Box component="form" noValidate onSubmit={onSubmit} aria-labelledby="account-forgot-title">
      <Typography id="account-forgot-title" component="h1" variant="h5" gutterBottom>
        {t("forgotPassword.title")}
      </Typography>
      <Typography variant="body2" sx={{ mb: 1 }}>
        {t("forgotPassword.intro")}
      </Typography>
      {errors.banner && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {t(errors.banner, errors.bannerValues)}
        </Alert>
      )}
      <TextField
        label={t("forgotPassword.email")}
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
      <Button type="submit" variant="contained" fullWidth disabled={submitting} sx={{ mt: 2 }}>
        {t("forgotPassword.submit")}
      </Button>
      <Typography variant="body2" sx={{ mt: 2 }}>
        <Link href={ACCOUNT_PATHS.login}>{t("forgotPassword.logIn")}</Link>
      </Typography>
    </Box>
  );
};

export default ForgotPasswordScreen;
