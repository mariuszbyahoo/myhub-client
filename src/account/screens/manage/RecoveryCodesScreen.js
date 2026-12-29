import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link as RouterLink, useNavigate } from "react-router-dom";
import Link from "@mui/material/Link";
import Typography from "@mui/material/Typography";
import { AccountApiError } from "../../accountApi";
import { ACCOUNT_NS } from "../../i18n";
import { ACCOUNT_PATHS } from "../../routes";
import { useManageApi } from "./manageApi";
import PasswordPrompt from "./PasswordPrompt";
import { SectionTitle } from "./parts";
import RecoveryCodesPanel from "./RecoveryCodesPanel";

// /account/manage/two-factor/recovery-codes: step-up password -> a new set, shown once. The API cannot return
// existing codes, so opening or reloading this route never shows any.

const RecoveryCodesScreen = () => {
  const { t } = useTranslation(ACCOUNT_NS);
  const navigate = useNavigate();
  const api = useManageApi();
  const [codes, setCodes] = useState(null); // component state only, see RecoveryCodesPanel

  const generate = async (currentPassword) => {
    const result = await api("POST", "/account/manage/2fa/recovery-codes", { currentPassword });
    if (!result?.recoveryCodes?.length) throw new AccountApiError({ status: 200, code: "unknown_error" });
    setCodes(result.recoveryCodes);
  };

  if (codes) {
    return (
      <RecoveryCodesPanel codes={codes} onSaved={() => navigate(ACCOUNT_PATHS.manageTwoFactor, { replace: true })} />
    );
  }

  return (
    <>
      <SectionTitle>{t("manage.recoveryCodes.title")}</SectionTitle>
      <Typography>{t("manage.recoveryCodes.generateIntro")}</Typography>
      <PasswordPrompt submitLabel={t("manage.recoveryCodes.generate")} onSubmit={generate} />
      <Typography variant="body2" sx={{ mt: 3 }}>
        <Link component={RouterLink} to={ACCOUNT_PATHS.manageTwoFactor}>
          {t("manage.twoFactor.back")}
        </Link>
      </Typography>
    </>
  );
};

export default RecoveryCodesScreen;
