import { useTranslation } from "react-i18next";
import { Link as RouterLink, Navigate, useLocation } from "react-router-dom";
import Box from "@mui/material/Box";
import Link from "@mui/material/Link";
import Tab from "@mui/material/Tab";
import Tabs from "@mui/material/Tabs";
import Typography from "@mui/material/Typography";
import { useAccountBrand } from "../../AccountLayout";
import { useAccountSession } from "../../AccountSessionContext";
import { ACCOUNT_NS } from "../../i18n";
import { ACCOUNT_PATHS } from "../../routes";
import { Loading } from "./parts";

// Frame of every /account/manage* screen: the guard (signed out -> /login, once the app knows) and the tabs.
// Each tab is a route, so it can be linked to and the back button works.

const TABS = Object.freeze([
  ["profile", ACCOUNT_PATHS.manage],
  ["email", ACCOUNT_PATHS.manageEmail],
  ["password", ACCOUNT_PATHS.managePassword],
  ["twoFactor", ACCOUNT_PATHS.manageTwoFactor],
  ["personalData", ACCOUNT_PATHS.managePersonalData],
  ["address", ACCOUNT_PATHS.manageAddress],
]);

/** The tab `pathname` belongs to; sub-screens (two-factor/setup) select their parent tab. */
export function activeTab(pathname) {
  const path = String(pathname).toLowerCase().replace(/\/+$/, "");
  const match = TABS.slice(1).find(([, to]) => path === to || path.startsWith(`${to}/`));
  return match ? match[1] : ACCOUNT_PATHS.manage;
}

const ManageLayout = ({ children }) => {
  const { t } = useTranslation(ACCOUNT_NS);
  const { pathname } = useLocation();
  const { resolved, isAuthenticated } = useAccountSession();
  const brand = useAccountBrand();

  if (!resolved) return <Loading />;
  if (!isAuthenticated) return <Navigate to={ACCOUNT_PATHS.login} replace />;

  return (
    <>
      <Typography component="h1" variant="h5" gutterBottom>
        {t("manage.title")}
      </Typography>
      <Tabs
        component="nav"
        value={activeTab(pathname)}
        variant="scrollable"
        allowScrollButtonsMobile
        aria-label={t("manage.tabs.label")}
        sx={{ mb: 3, borderBottom: 1, borderColor: "divider" }}
      >
        {TABS.map(([id, to]) => (
          <Tab key={id} label={t(`manage.tabs.${id}`)} value={to} component={RouterLink} to={to} />
        ))}
      </Tabs>
      {children}
      <Box sx={{ mt: 4 }}>
        <Link component={RouterLink} to={brand.homeHref}>
          {t("layout.backToSite")}
        </Link>
      </Box>
    </>
  );
};

export default ManageLayout;
