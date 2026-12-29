import { useTranslation } from "react-i18next";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import CircularProgress from "@mui/material/CircularProgress";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { ACCOUNT_NS } from "../../i18n";

// Small presentational pieces shared by the manage tabs.

export const SectionTitle = (props) => <Typography component="h2" variant="h6" gutterBottom {...props} />;

export const ErrorBanner = ({ errors }) => {
  const { t } = useTranslation(ACCOUNT_NS);
  if (!errors?.banner) return null;
  return (
    <Alert severity="error" sx={{ my: 2 }}>
      {t(errors.banner, errors.bannerValues)}
    </Alert>
  );
};

export const Notice = ({ children }) => (
  <Alert severity="success" sx={{ my: 2 }}>
    {children}
  </Alert>
);

/** A text field that shows the i18n error keys in `errorKeys`. */
export const Field = ({ errorKeys, onChange, ...props }) => {
  const { t } = useTranslation(ACCOUNT_NS);
  const error = errorKeys?.length ? errorKeys.map((key) => t(key)).join(" ") : null;
  return (
    <TextField
      fullWidth
      margin="normal"
      error={Boolean(error)}
      helperText={error || " "}
      onChange={(e) => onChange?.(e.target.value)}
      {...props}
    />
  );
};

export const Loading = () => {
  const { t } = useTranslation(ACCOUNT_NS);
  return (
    <Box sx={{ display: "flex", alignItems: "center", gap: 2, py: 2 }} role="status">
      <CircularProgress size={24} />
      <Typography>{t("manage.loading")}</Typography>
    </Box>
  );
};

/** Spinner / error + retry for a useManageResource(); renders `children` once it is ready. */
export const ResourceGate = ({ resource, children }) => {
  const { t } = useTranslation(ACCOUNT_NS);
  if (resource.status === "loading") return <Loading />;
  if (resource.status === "error") {
    return (
      <>
        <ErrorBanner errors={{ banner: "errors.unknown_error", ...resource.errors }} />
        <Button variant="outlined" onClick={resource.reload}>
          {t("manage.retry")}
        </Button>
      </>
    );
  }
  return children;
};
