import { useTranslation } from "react-i18next";
import { useSearchParams } from "react-router-dom";
import Button from "@mui/material/Button";
import Typography from "@mui/material/Typography";
import { DEFAULT_RETURN_PATH } from "../AccountLoginContext";
import { ACCOUNT_NS } from "../i18n";
import { ACCOUNT_PATHS } from "../routes";

// /error?status= (design §2.5): where the API sends a browser navigation that failed, and where the app
// sends its own dead ends. The URL carries only a status; every word on the page comes from i18n, and an
// unknown status shows the generic message, never the value itself.

/** `status` values with their own copy (`errorPage.<key>` in i18n). */
export const ERROR_PAGE_STATUSES = Object.freeze([
  "400",
  "401",
  "403",
  "404",
  "405",
  "429",
  "stripe_integration",
  "logout_failed",
]);

/** The i18n group for a raw `status` query value. */
export function errorPageKey(status) {
  if (ERROR_PAGE_STATUSES.includes(status)) return `errorPage.${status}`;
  return /^5\d\d$/.test(status ?? "") ? "errorPage.server" : "errorPage.generic";
}

/** The app path of the error screen for `status` (null/undefined: the generic message). */
export const errorPath = (status) =>
  status === null || status === undefined
    ? ACCOUNT_PATHS.error
    : `${ACCOUNT_PATHS.error}?status=${encodeURIComponent(status)}`;

const ErrorScreen = () => {
  const { t } = useTranslation(ACCOUNT_NS);
  const [params] = useSearchParams();
  const key = errorPageKey(params.get("status"));
  return (
    <>
      <Typography component="h1" variant="h5" gutterBottom>
        {t(`${key}.title`)}
      </Typography>
      <Typography variant="body1" sx={{ mb: 2 }}>
        {t(`${key}.body`)}
      </Typography>
      {/* A full page load on purpose: it drops whatever state led here. */}
      <Button href={DEFAULT_RETURN_PATH} variant="contained">
        {t("errorPage.library")}
      </Button>
    </>
  );
};

export default ErrorScreen;
