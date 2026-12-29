import { useTranslation } from "react-i18next";
import { Link as RouterLink } from "react-router-dom";
import Link from "@mui/material/Link";
import Typography from "@mui/material/Typography";
import { ACCOUNT_NS } from "../i18n";
import { ACCOUNT_PATHS } from "../routes";

// /account/register/check-email: static. Worded so it is true whether or not the address already had an
// account (the API answers 202 either way).
const CheckEmailScreen = () => {
  const { t } = useTranslation(ACCOUNT_NS);
  return (
    <>
      <Typography component="h1" variant="h5" gutterBottom>
        {t("checkEmail.title")}
      </Typography>
      <Typography variant="body1" sx={{ mb: 2 }}>
        {t("checkEmail.body")}
      </Typography>
      <Typography variant="body2">
        {t("checkEmail.noEmail")}{" "}
        <Link component={RouterLink} to={ACCOUNT_PATHS.resendConfirmation}>
          {t("checkEmail.resend")}
        </Link>
      </Typography>
    </>
  );
};

export default CheckEmailScreen;
