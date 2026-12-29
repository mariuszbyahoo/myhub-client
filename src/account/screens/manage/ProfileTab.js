import { useState } from "react";
import { useTranslation } from "react-i18next";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import { ACCOUNT_NS } from "../../i18n";
import { useFormSubmit, useManageApi, useManageResource } from "./manageApi";
import { ErrorBanner, Field, Notice, ResourceGate, SectionTitle } from "./parts";

// /account/manage: email (read-only, changed on its own tab) and phone number.

const PROFILE = "/account/manage/profile";

const ProfileForm = ({ profile }) => {
  const { t } = useTranslation(ACCOUNT_NS);
  const api = useManageApi();
  const { submitting, errors, run } = useFormSubmit();
  const [phoneNumber, setPhoneNumber] = useState(profile?.phoneNumber || "");
  const [saved, setSaved] = useState(false);

  const onSubmit = async (e) => {
    e.preventDefault();
    setSaved(false);
    // A blank number clears it.
    setSaved(await run(() => api("PUT", PROFILE, { phoneNumber: phoneNumber.trim() || null })));
  };

  return (
    <Box component="form" noValidate onSubmit={onSubmit}>
      <ErrorBanner errors={errors} />
      {saved && <Notice>{t("manage.profile.saved")}</Notice>}
      <Field label={t("manage.profile.email")} name="email" value={profile?.email || ""} disabled />
      <Field
        label={t("manage.profile.phoneNumber")}
        type="tel"
        name="phoneNumber"
        autoComplete="tel"
        value={phoneNumber}
        onChange={setPhoneNumber}
        errorKeys={errors.fields.phoneNumber}
      />
      <Button type="submit" variant="contained" disabled={submitting}>
        {t("manage.save")}
      </Button>
    </Box>
  );
};

const ProfileTab = () => {
  const { t } = useTranslation(ACCOUNT_NS);
  const profile = useManageResource(PROFILE);
  return (
    <>
      <SectionTitle>{t("manage.profile.title")}</SectionTitle>
      <ResourceGate resource={profile}>
        <ProfileForm profile={profile.data} />
      </ResourceGate>
    </>
  );
};

export default ProfileTab;
