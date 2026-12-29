import { useTranslation } from "react-i18next";
import { Link as RouterLink } from "react-router-dom";
import Button from "@mui/material/Button";
import Link from "@mui/material/Link";
import Typography from "@mui/material/Typography";
import { ACCOUNT_NS } from "../i18n";
import { ACCOUNT_PATHS } from "../routes";

// /account/forgot-password/sent: static, one message for every outcome (the API answers 202 whether or not
// the address has an account).
const ForgotPasswordSentScreen = () => {
  const { t } = useTranslation(ACCOUNT_NS);
  return (
    <>
      <Typography component="h1" variant="h5" gutterBottom>
        {t("forgotPasswordSent.title")}
      </Typography>
      <Typography variant="body1" sx={{ mb: 2 }}>
        {t("forgotPasswordSent.body")}
      </Typography>
      <Button href={ACCOUNT_PATHS.login} variant="contained">
        {t("forgotPasswordSent.logIn")}
      </Button>
      <Typography variant="body2" sx={{ mt: 2 }}>
        <Link component={RouterLink} to={ACCOUNT_PATHS.forgotPassword}>
          {t("forgotPasswordSent.again")}
        </Link>
      </Typography>
    </>
  );
};

export default ForgotPasswordSentScreen;
