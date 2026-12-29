import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link as RouterLink, useNavigate } from "react-router-dom";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Typography from "@mui/material/Typography";
import { ACCOUNT_NS } from "../../i18n";
import { ACCOUNT_PATHS } from "../../routes";
import { useFormSubmit, useManageApi, useManageResource } from "./manageApi";
import { PasswordDialog } from "./PasswordPrompt";
import { ErrorBanner, Notice, ResourceGate, SectionTitle } from "./parts";

// /account/manage/two-factor: status and actions. Turning 2FA off and resetting the app are step-up.

const LOW_CODES = 3;

const TwoFactorTab = () => {
  const { t } = useTranslation(ACCOUNT_NS);
  const navigate = useNavigate();
  const api = useManageApi();
  const twoFactor = useManageResource("/account/manage/2fa");
  const { submitting, errors, run } = useFormSubmit();
  const [dialog, setDialog] = useState(null); // "disable" | "reset" | null
  const [notice, setNotice] = useState(null);

  const { enabled, recoveryCodesLeft = 0, browserRemembered } = twoFactor.data || {};

  const disable = async (currentPassword) => {
    await api("POST", "/account/manage/2fa/disable", { currentPassword });
    setDialog(null);
    setNotice("manage.twoFactor.disableDone");
    twoFactor.reload();
  };

  const reset = async (currentPassword) => {
    await api("POST", "/account/manage/2fa/authenticator/reset", { currentPassword });
    navigate(ACCOUNT_PATHS.manageTwoFactorSetup);
  };

  const forgetBrowser = async () => {
    setNotice(null);
    if (await run(() => api("POST", "/account/manage/2fa/forget-browser", {}))) {
      setNotice("manage.twoFactor.browserForgotten");
      twoFactor.reload();
    }
  };

  return (
    <>
      <SectionTitle>{t("manage.twoFactor.title")}</SectionTitle>
      {notice && <Notice>{t(notice)}</Notice>}
      <ErrorBanner errors={errors} />
      <ResourceGate resource={twoFactor}>
        <Typography gutterBottom>{t(enabled ? "manage.twoFactor.enabled" : "manage.twoFactor.disabled")}</Typography>
        {!enabled && (
          <Button component={RouterLink} to={ACCOUNT_PATHS.manageTwoFactorSetup} variant="contained" sx={{ mt: 1 }}>
            {t("manage.twoFactor.setup")}
          </Button>
        )}
        {enabled && (
          <>
            <Typography gutterBottom>{t("manage.twoFactor.codesLeft", { left: recoveryCodesLeft })}</Typography>
            {recoveryCodesLeft <= LOW_CODES && (
              <Alert severity="warning" sx={{ my: 2 }}>
                {t("manage.twoFactor.codesLow")}
              </Alert>
            )}
            <Box sx={{ display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 2, mt: 2 }}>
              <Button component={RouterLink} to={ACCOUNT_PATHS.manageRecoveryCodes} variant="outlined">
                {t("manage.twoFactor.generateCodes")}
              </Button>
              <Button variant="outlined" onClick={() => setDialog("reset")}>
                {t("manage.twoFactor.reset")}
              </Button>
              <Button variant="outlined" color="error" onClick={() => setDialog("disable")}>
                {t("manage.twoFactor.disable")}
              </Button>
            </Box>
          </>
        )}
        {browserRemembered && (
          <Box sx={{ mt: 3 }}>
            <Typography gutterBottom>{t("manage.twoFactor.browserRemembered")}</Typography>
            <Button variant="outlined" onClick={forgetBrowser} disabled={submitting}>
              {t("manage.twoFactor.forgetBrowser")}
            </Button>
          </Box>
        )}
      </ResourceGate>
      <PasswordDialog
        open={dialog === "disable"}
        title={t("manage.twoFactor.disable")}
        submitLabel={t("manage.twoFactor.disable")}
        onSubmit={disable}
        onClose={() => setDialog(null)}
        danger
      >
        <Typography>{t("manage.twoFactor.disableBody")}</Typography>
      </PasswordDialog>
      <PasswordDialog
        open={dialog === "reset"}
        title={t("manage.twoFactor.reset")}
        submitLabel={t("manage.twoFactor.reset")}
        onSubmit={reset}
        onClose={() => setDialog(null)}
        danger
      >
        <Typography>{t("manage.twoFactor.resetBody")}</Typography>
      </PasswordDialog>
    </>
  );
};

export default TwoFactorTab;
