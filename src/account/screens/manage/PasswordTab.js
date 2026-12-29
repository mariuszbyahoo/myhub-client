import { useState } from "react";
import { useTranslation } from "react-i18next";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import { ACCOUNT_NS } from "../../i18n";
import { REQUIRED_ERROR_KEY } from "../formErrors";
import PasswordHintList from "../PasswordHintList";
import { useFormSubmit, useManageApi } from "./manageApi";
import { ErrorBanner, Field, Notice, SectionTitle } from "./parts";

// /account/manage/password. 204 keeps this browser signed in and revokes the user's other sessions.

const EMPTY = Object.freeze({ currentPassword: "", newPassword: "", confirmPassword: "" });

const PasswordTab = () => {
  const { t } = useTranslation(ACCOUNT_NS);
  const api = useManageApi();
  const { submitting, errors, setErrors, run } = useFormSubmit();
  const [values, setValues] = useState(EMPTY);
  const [done, setDone] = useState(false);
  const set = (name) => (value) => setValues((v) => ({ ...v, [name]: value }));

  const onSubmit = async (e) => {
    e.preventDefault();
    setDone(false);
    const { currentPassword, newPassword, confirmPassword } = values;
    const invalid = {};
    if (!currentPassword) invalid.currentPassword = [REQUIRED_ERROR_KEY];
    if (!newPassword) invalid.newPassword = [REQUIRED_ERROR_KEY];
    else if (newPassword !== confirmPassword) invalid.confirmPassword = ["resetPassword.mismatch"];
    if (Object.keys(invalid).length) {
      setErrors({ fields: invalid, banner: null });
      return;
    }
    if (await run(() => api("POST", "/account/manage/change-password", { currentPassword, newPassword }))) {
      setValues(EMPTY);
      setDone(true);
    }
  };

  const { fields } = errors;
  return (
    <Box component="form" noValidate onSubmit={onSubmit}>
      <SectionTitle>{t("manage.password.title")}</SectionTitle>
      <ErrorBanner errors={errors} />
      {done && <Notice>{t("manage.password.done")}</Notice>}
      <Field
        label={t("manage.currentPassword")}
        type="password"
        name="currentPassword"
        autoComplete="current-password"
        value={values.currentPassword}
        onChange={set("currentPassword")}
        errorKeys={fields.currentPassword}
        required
      />
      <Field
        label={t("manage.password.newPassword")}
        type="password"
        name="newPassword"
        autoComplete="new-password"
        value={values.newPassword}
        onChange={set("newPassword")}
        // The API reports Identity policy codes in errors.password.
        errorKeys={fields.password || fields.newPassword}
        required
      />
      <Field
        label={t("manage.password.confirmPassword")}
        type="password"
        name="confirmPassword"
        autoComplete="new-password"
        value={values.confirmPassword}
        onChange={set("confirmPassword")}
        errorKeys={fields.confirmPassword}
        required
      />
      <PasswordHintList password={values.newPassword} t={t} />
      <Button type="submit" variant="contained" disabled={submitting} sx={{ mt: 2 }}>
        {t("manage.password.submit")}
      </Button>
    </Box>
  );
};

export default PasswordTab;
