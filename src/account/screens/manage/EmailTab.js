import { useState } from "react";
import { useTranslation } from "react-i18next";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import Typography from "@mui/material/Typography";
import { ACCOUNT_NS } from "../../i18n";
import { REQUIRED_ERROR_KEY } from "../formErrors";
import { useFormSubmit, useManageApi, useManageResource } from "./manageApi";
import { ErrorBanner, Field, Notice, ResourceGate, SectionTitle } from "./parts";

// /account/manage/email. The API answers 202 for any new address, taken or free, so this screen shows one
// message for both: it must not reveal which addresses have an account.

const CurrentEmail = ({ profile }) => {
  const { t } = useTranslation(ACCOUNT_NS);
  const api = useManageApi();
  const { submitting, errors, run } = useFormSubmit();
  const [sent, setSent] = useState(false);

  const sendVerification = async () =>
    setSent(await run(() => api("POST", "/account/manage/send-verification-email", {})));

  return (
    <Box sx={{ mb: 4 }}>
      <Typography sx={{ overflowWrap: "anywhere" }}>
        {t("manage.email.current", { email: profile?.email || "", interpolation: { escapeValue: false } })}{" "}
        <Chip
          component="span"
          size="small"
          color={profile?.emailConfirmed ? "success" : "warning"}
          label={t(profile?.emailConfirmed ? "manage.email.confirmed" : "manage.email.notConfirmed")}
        />
      </Typography>
      <ErrorBanner errors={errors} />
      {sent && <Notice>{t("manage.email.verificationSent")}</Notice>}
      {!profile?.emailConfirmed && !sent && (
        <Button variant="outlined" onClick={sendVerification} disabled={submitting} sx={{ mt: 2 }}>
          {t("manage.email.sendVerification")}
        </Button>
      )}
    </Box>
  );
};

const ChangeEmailForm = () => {
  const { t } = useTranslation(ACCOUNT_NS);
  const api = useManageApi();
  const { submitting, errors, setErrors, run } = useFormSubmit();
  const [newEmail, setNewEmail] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [sent, setSent] = useState(false);

  const onSubmit = async (e) => {
    e.preventDefault();
    setSent(false);
    const missing = {};
    if (!newEmail.trim()) missing.newEmail = [REQUIRED_ERROR_KEY];
    if (!currentPassword) missing.currentPassword = [REQUIRED_ERROR_KEY];
    if (Object.keys(missing).length) {
      setErrors({ fields: missing, banner: null });
      return;
    }
    const ok = await run(() =>
      api("POST", "/account/manage/change-email", { newEmail: newEmail.trim(), currentPassword })
    );
    setCurrentPassword("");
    if (ok) {
      setNewEmail("");
      setSent(true);
    }
  };

  return (
    <Box component="form" noValidate onSubmit={onSubmit}>
      <SectionTitle component="h3">{t("manage.email.changeTitle")}</SectionTitle>
      <ErrorBanner errors={errors} />
      {sent && <Notice>{t("manage.email.changeSent")}</Notice>}
      <Field
        label={t("manage.email.newEmail")}
        type="email"
        name="newEmail"
        autoComplete="email"
        value={newEmail}
        onChange={setNewEmail}
        errorKeys={errors.fields.newEmail || errors.fields.email}
        required
      />
      <Field
        label={t("manage.currentPassword")}
        type="password"
        name="currentPassword"
        autoComplete="current-password"
        value={currentPassword}
        onChange={setCurrentPassword}
        errorKeys={errors.fields.currentPassword}
        required
      />
      <Button type="submit" variant="contained" disabled={submitting}>
        {t("manage.email.submit")}
      </Button>
    </Box>
  );
};

const EmailTab = () => {
  const { t } = useTranslation(ACCOUNT_NS);
  const profile = useManageResource("/account/manage/profile");
  return (
    <>
      <SectionTitle>{t("manage.email.title")}</SectionTitle>
      <ResourceGate resource={profile}>
        <CurrentEmail profile={profile.data} />
        <ChangeEmailForm />
      </ResourceGate>
    </>
  );
};

export default EmailTab;
