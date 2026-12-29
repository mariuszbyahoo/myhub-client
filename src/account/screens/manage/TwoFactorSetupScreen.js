import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link as RouterLink, useNavigate } from "react-router-dom";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Link from "@mui/material/Link";
import Typography from "@mui/material/Typography";
import { AccountApiError } from "../../accountApi";
import { ACCOUNT_NS } from "../../i18n";
import { ACCOUNT_PATHS } from "../../routes";
import { normalizeCode } from "../signInFlow";
import AuthenticatorQr from "./AuthenticatorQr";
import { useFormSubmit, useManageApi } from "./manageApi";
import { ErrorBanner, Field, Loading, Notice, SectionTitle } from "./parts";
import RecoveryCodesPanel from "./RecoveryCodesPanel";

// /account/manage/two-factor/setup: QR + manual key -> code -> 2FA on. The first time, the API returns the
// recovery codes with the verification; they are shown right here, because handing them to another route would
// mean router state, which the browser persists (see RecoveryCodesPanel).

const VerifyForm = ({ onVerified }) => {
  const { t } = useTranslation(ACCOUNT_NS);
  const api = useManageApi();
  const { submitting, errors, run } = useFormSubmit();
  const [code, setCode] = useState("");
  const normalized = normalizeCode(code);

  const onSubmit = async (e) => {
    e.preventDefault();
    if (!normalized) return;
    const ok = await run(async () => {
      onVerified(await api("POST", "/account/manage/2fa/authenticator/verify", { code: normalized }));
    });
    if (!ok) setCode("");
  };

  return (
    <Box component="form" noValidate onSubmit={onSubmit}>
      <Typography sx={{ mt: 3 }}>{t("manage.setup.verify")}</Typography>
      <ErrorBanner errors={errors} />
      <Field
        label={t("manage.setup.code")}
        name="code"
        autoComplete="one-time-code"
        inputProps={{ inputMode: "numeric", maxLength: 9 }}
        value={code}
        onChange={setCode}
        errorKeys={errors.fields.code}
        required
      />
      <Button type="submit" variant="contained" disabled={submitting || !normalized}>
        {t("manage.setup.submit")}
      </Button>
    </Box>
  );
};

const TwoFactorSetupScreen = () => {
  const { t } = useTranslation(ACCOUNT_NS);
  const navigate = useNavigate();
  const api = useManageApi();
  const { submitting, errors, run } = useFormSubmit();
  const [setup, setSetup] = useState(null); // { sharedKey, authenticatorUri }
  const [result, setResult] = useState(null); // { recoveryCodes: string[] | null }, component state only
  const started = useRef(false);

  const load = useCallback(
    () =>
      run(async () => {
        const data = await api("POST", "/account/manage/2fa/authenticator", {});
        if (!data?.sharedKey || !data?.authenticatorUri) {
          throw new AccountApiError({ status: 200, code: "unknown_error" });
        }
        setSetup(data);
      }),
    [api, run]
  );

  useEffect(() => {
    // Once, also under StrictMode: two parallel calls could each create a key.
    if (started.current) return;
    started.current = true;
    load();
  }, [load]);

  const toTwoFactor = () => navigate(ACCOUNT_PATHS.manageTwoFactor, { replace: true });

  if (result?.recoveryCodes?.length) return <RecoveryCodesPanel codes={result.recoveryCodes} onSaved={toTwoFactor} />;

  const back = (
    <Typography variant="body2" sx={{ mt: 3 }}>
      <Link component={RouterLink} to={ACCOUNT_PATHS.manageTwoFactor}>
        {t("manage.twoFactor.back")}
      </Link>
    </Typography>
  );

  if (result) {
    return (
      <>
        <SectionTitle>{t("manage.setup.title")}</SectionTitle>
        <Notice>{t("manage.setup.done")}</Notice>
        {back}
      </>
    );
  }

  return (
    <>
      <SectionTitle>{t("manage.setup.title")}</SectionTitle>
      <ErrorBanner errors={errors} />
      {!setup && submitting && <Loading />}
      {!setup && errors.banner && (
        <Button variant="outlined" onClick={load}>
          {t("manage.retry")}
        </Button>
      )}
      {setup && (
        <>
          <Typography>{t("manage.setup.scan")}</Typography>
          <AuthenticatorQr uri={setup.authenticatorUri} />
          <Typography>{t("manage.setup.manualKey")}</Typography>
          <Box component="code" sx={{ display: "block", my: 1, fontSize: "1.1rem", overflowWrap: "anywhere" }}>
            {setup.sharedKey}
          </Box>
          <VerifyForm onVerified={(data) => setResult(data || { recoveryCodes: null })} />
        </>
      )}
      {back}
    </>
  );
};

export default TwoFactorSetupScreen;
