import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Typography from "@mui/material/Typography";
import { AccountApiError } from "../../accountApi";
import { DEFAULT_RETURN_PATH } from "../../AccountLoginContext";
import { useAccountSession } from "../../AccountSessionContext";
import { ACCOUNT_NS } from "../../i18n";
import { useManageApi } from "./manageApi";
import PasswordPrompt, { PasswordDialog } from "./PasswordPrompt";
import { Notice, SectionTitle } from "./parts";
import { saveTextFile } from "./saveFile";

// /account/manage/personal-data: download (GDPR export) and account deletion, both step-up.

export const PERSONAL_DATA_FILE = "PersonalData.json";
// Deleting also cancels the Stripe subscription and settles refunds on the server.
const DELETE_TIMEOUT_MS = 60000;

const PersonalDataTab = () => {
  const { t } = useTranslation(ACCOUNT_NS);
  const navigate = useNavigate();
  const api = useManageApi();
  const { endSession } = useAccountSession();
  const [downloaded, setDownloaded] = useState(false);
  const [confirming, setConfirming] = useState(false);

  const download = async (currentPassword) => {
    setDownloaded(false);
    const data = await api("POST", "/account/manage/personal-data", { currentPassword });
    if (!data) throw new AccountApiError({ status: 200, code: "unknown_error" });
    saveTextFile(PERSONAL_DATA_FILE, JSON.stringify(data, null, 2), "application/json");
    setDownloaded(true);
  };

  const deleteAccount = async (currentPassword) => {
    await api("POST", "/account/manage/delete", { currentPassword }, { timeoutMs: DELETE_TIMEOUT_MS });
    // The server has cleared every session cookie. Leave first, so the manage guard does not send the user to
    // /login when the local session ends.
    navigate(DEFAULT_RETURN_PATH, { replace: true });
    endSession();
  };

  return (
    <>
      <SectionTitle>{t("manage.personalData.title")}</SectionTitle>
      <Typography>{t("manage.personalData.intro")}</Typography>
      {downloaded && <Notice>{t("manage.personalData.downloaded")}</Notice>}
      <PasswordPrompt submitLabel={t("manage.personalData.download")} onSubmit={download} />

      <Box sx={{ mt: 5 }}>
        <SectionTitle component="h3">{t("manage.personalData.deleteTitle")}</SectionTitle>
        <Typography gutterBottom>{t("manage.personalData.deleteIntro")}</Typography>
        <Button variant="outlined" color="error" onClick={() => setConfirming(true)}>
          {t("manage.personalData.deleteOpen")}
        </Button>
      </Box>
      <PasswordDialog
        open={confirming}
        title={t("manage.personalData.deleteTitle")}
        submitLabel={t("manage.personalData.deleteConfirm")}
        onSubmit={deleteAccount}
        onClose={() => setConfirming(false)}
        danger
      >
        <Alert severity="warning">
          <Typography sx={{ fontWeight: 700 }}>{t("manage.personalData.deleteIntro")}</Typography>
          <Box component="ul" sx={{ pl: 2.5, mb: 0 }}>
            <li>{t("manage.personalData.deleteSubscription")}</li>
            <li>{t("manage.personalData.deleteWithdrawal")}</li>
          </Box>
        </Alert>
      </PasswordDialog>
    </>
  );
};

export default PersonalDataTab;
