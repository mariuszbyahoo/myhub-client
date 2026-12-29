import { useState } from "react";
import { useTranslation } from "react-i18next";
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

// /account/resend-confirmation: email -> POST /account/resend-confirmation. The API answers 202 for every
// valid address (known, unknown, already confirmed), so the success copy never says an email WAS sent.
const ResendConfirmationScreen = () => {
  const { t } = useTranslation(ACCOUNT_NS);
  const [email, setEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [sent, setSent] = useState(false);
  const [errors, setErrors] = useState({ fields: {}, banner: null });

  const onSubmit = async (e) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setErrors({ fields: {}, banner: null });
    try {
      await accountApi.post("/account/resend-confirmation", { email: email.trim() });
      setSent(true);
    } catch (err) {
      if (err?.name === "AbortError") return;
      setErrors(formErrorsFor(err));
    } finally {
      setSubmitting(false);
    }
  };

  if (sent) {
    return (
      <>
        <Typography component="h1" variant="h5" gutterBottom>
          {t("resend.sentTitle")}
        </Typography>
        <Typography variant="body1" sx={{ mb: 2 }}>
          {t("resend.sentBody")}
        </Typography>
        <Link href={ACCOUNT_PATHS.login}>{t("resend.logIn")}</Link>
      </>
    );
  }

  const emailError = (errors.fields.email || []).map((k) => t(k)).join(" ");
  return (
    <Box component="form" noValidate onSubmit={onSubmit} aria-labelledby="account-resend-title">
      <Typography id="account-resend-title" component="h1" variant="h5" gutterBottom>
        {t("resend.title")}
      </Typography>
      <Typography variant="body2" sx={{ mb: 1 }}>
        {t("resend.intro")}
      </Typography>
      {errors.banner && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {t(errors.banner, errors.bannerValues)}
        </Alert>
      )}
      <TextField
        label={t("resend.email")}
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
        {t("resend.submit")}
      </Button>
    </Box>
  );
};

export default ResendConfirmationScreen;
