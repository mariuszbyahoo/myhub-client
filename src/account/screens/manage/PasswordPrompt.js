import { useState } from "react";
import { useTranslation } from "react-i18next";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Dialog from "@mui/material/Dialog";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import { ACCOUNT_NS } from "../../i18n";
import { REQUIRED_ERROR_KEY } from "../formErrors";
import { useFormSubmit } from "./manageApi";
import { ErrorBanner, Field } from "./parts";

// Step-up: sensitive operations need the current password (design §2.2). `onSubmit(password)` performs the
// operation and throws on failure; the password is dropped after every attempt.

const PasswordPrompt = ({ submitLabel, onSubmit, onCancel, danger = false, autoFocus = false }) => {
  const { t } = useTranslation(ACCOUNT_NS);
  const { submitting, errors, setErrors, run } = useFormSubmit();
  const [password, setPassword] = useState("");

  const submit = async (e) => {
    e.preventDefault();
    if (!password) {
      setErrors({ fields: { currentPassword: [REQUIRED_ERROR_KEY] }, banner: null });
      return;
    }
    await run(() => onSubmit(password));
    setPassword("");
  };

  return (
    <Box component="form" noValidate onSubmit={submit}>
      <ErrorBanner errors={errors} />
      <Field
        label={t("manage.currentPassword")}
        type="password"
        name="currentPassword"
        autoComplete="current-password"
        value={password}
        onChange={setPassword}
        errorKeys={errors.fields.currentPassword}
        autoFocus={autoFocus}
        required
      />
      <Box sx={{ display: "flex", gap: 2, flexWrap: "wrap", mt: 1 }}>
        <Button type="submit" variant="contained" color={danger ? "error" : "primary"} disabled={submitting}>
          {submitLabel}
        </Button>
        {onCancel && (
          <Button onClick={onCancel} disabled={submitting}>
            {t("manage.cancel")}
          </Button>
        )}
      </Box>
    </Box>
  );
};

/** PasswordPrompt in a confirmation dialog. `children` explain what is about to happen. */
export const PasswordDialog = ({ open, title, children, onClose, ...prompt }) => (
  <Dialog open={open} onClose={onClose} fullWidth maxWidth="sm" aria-labelledby="account-password-dialog-title">
    <DialogTitle id="account-password-dialog-title">{title}</DialogTitle>
    <DialogContent>
      {children}
      <PasswordPrompt {...prompt} onCancel={onClose} autoFocus />
    </DialogContent>
  </Dialog>
);

export default PasswordPrompt;
