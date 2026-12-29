import { useState } from "react";
import { useTranslation } from "react-i18next";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import { useAccountBrand } from "../../AccountLayout";
import { ACCOUNT_NS } from "../../i18n";
import { ErrorBanner, Notice, SectionTitle } from "./parts";
import { saveTextFile } from "./saveFile";

// Shows recovery codes once. SECURITY: the codes come in as a prop from the parent's component state and stay
// there. Never put them in localStorage, sessionStorage, a cookie, the URL or router state (location.state is
// persisted in the browser's session history). Unmounting the parent is what forgets them.

export const RECOVERY_CODES_FILE = "recovery-codes.txt";

const RecoveryCodesPanel = ({ codes, onSaved }) => {
  const { t } = useTranslation(ACCOUNT_NS);
  const { siteName } = useAccountBrand();
  const [copied, setCopied] = useState(null); // true | false | null (not tried)

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(codes.join("\n"));
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  const download = () => {
    const site = siteName || window.location.host;
    const header = t("manage.recoveryCodes.fileHeader", { site, interpolation: { escapeValue: false } });
    saveTextFile(RECOVERY_CODES_FILE, `${header}\r\n\r\n${codes.join("\r\n")}\r\n`, "text/plain;charset=utf-8");
  };

  return (
    <>
      <SectionTitle>{t("manage.recoveryCodes.title")}</SectionTitle>
      <Alert severity="warning">{t("manage.recoveryCodes.showOnce")}</Alert>
      <Box
        component="ul"
        aria-label={t("manage.recoveryCodes.title")}
        sx={{
          listStyle: "none",
          p: 0,
          my: 3,
          display: "grid",
          gridTemplateColumns: "repeat(auto-fill, minmax(9rem, 1fr))",
          gap: 1,
          fontFamily: "monospace",
          fontSize: "1.1rem",
        }}
      >
        {codes.map((code) => (
          <li key={code}>{code}</li>
        ))}
      </Box>
      {copied === true && <Notice>{t("manage.recoveryCodes.copied")}</Notice>}
      {copied === false && <ErrorBanner errors={{ banner: "manage.recoveryCodes.copyFailed" }} />}
      <Box sx={{ display: "flex", gap: 2, flexWrap: "wrap" }}>
        <Button variant="outlined" onClick={copy}>
          {t("manage.recoveryCodes.copy")}
        </Button>
        <Button variant="outlined" onClick={download}>
          {t("manage.recoveryCodes.download")}
        </Button>
        <Button variant="contained" onClick={onSaved}>
          {t("manage.recoveryCodes.saved")}
        </Button>
      </Box>
    </>
  );
};

export default RecoveryCodesPanel;
