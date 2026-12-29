import { createContext, useContext, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import Box from "@mui/material/Box";
import Container from "@mui/material/Container";
import Paper from "@mui/material/Paper";
import ButtonGroup from "@mui/material/ButtonGroup";
import Button from "@mui/material/Button";
import { ACCOUNT_NS, accountResources } from "./i18n";

// ─────────────────────────────────────────────────────────────────────────────────────────────────
// MINIMAL ACCOUNT CHROME (design §2.6): logo + language switch, not the app's full nav shell.
//
// NO BRAND IMPORTS. The brand reaches this module two ways, both owned by the app:
//   - colours/typography: the app's MUI theme (ThemeProvider above the router) — used via MUI components;
//   - logo/site name/home link: <AccountBrandProvider brand={...}> mounted by the app's routing.
// ─────────────────────────────────────────────────────────────────────────────────────────────────

const EMPTY_BRAND = Object.freeze({ siteName: "", logo: "", logoFallback: "", homeHref: "/" });

const AccountBrandContext = createContext(EMPTY_BRAND);

/** Supplies { siteName, logo, logoFallback?, homeHref? } to the account screens. */
export const AccountBrandProvider = ({ brand, children }) => (
  <AccountBrandContext.Provider value={{ ...EMPTY_BRAND, ...(brand || {}) }}>{children}</AccountBrandContext.Provider>
);

export const useAccountBrand = () => useContext(AccountBrandContext);

/** The languages the switch offers: exactly the ones this module ships strings for. */
export const ACCOUNT_LANGUAGES = Object.freeze(Object.keys(accountResources));

const Logo = ({ brand }) => {
  const [src, setSrc] = useState(brand.logo);
  useEffect(() => setSrc(brand.logo), [brand.logo]);
  const onError = () => {
    if (brand.logoFallback && src !== brand.logoFallback) setSrc(brand.logoFallback);
    else setSrc("");
  };
  return (
    <a href={brand.homeHref || "/"} aria-label={brand.siteName || undefined} style={{ display: "inline-flex" }}>
      {src ? (
        <img src={src} alt={brand.siteName || ""} onError={onError} style={{ maxHeight: 40, maxWidth: 200 }} />
      ) : (
        <Box component="span" sx={{ fontWeight: 700, fontSize: "1.25rem", color: "text.primary" }}>
          {brand.siteName}
        </Box>
      )}
    </a>
  );
};

export const LanguageSwitch = () => {
  const { t, i18n } = useTranslation(ACCOUNT_NS);
  const current = String(i18n.language || "").slice(0, 2).toLowerCase();
  return (
    <ButtonGroup size="small" variant="outlined" role="group" aria-label={t("layout.language")}>
      {ACCOUNT_LANGUAGES.map((lng) => (
        <Button
          key={lng}
          aria-pressed={current === lng}
          variant={current === lng ? "contained" : "outlined"}
          onClick={() => i18n.changeLanguage(lng)}
        >
          {lng.toUpperCase()}
        </Button>
      ))}
    </ButtonGroup>
  );
};

/** Wraps every /account/* screen. */
const AccountLayout = ({ children, maxWidth = "xs" }) => {
  const brand = useAccountBrand();
  return (
    <Box sx={{ minHeight: "100vh", display: "flex", flexDirection: "column", bgcolor: "background.default" }}>
      <Box
        component="header"
        sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", px: 3, py: 2 }}
      >
        <Logo brand={brand} />
        <LanguageSwitch />
      </Box>
      <Container component="main" maxWidth={maxWidth} sx={{ flex: 1, py: 4 }}>
        <Paper elevation={0} variant="outlined" sx={{ p: { xs: 3, sm: 4 } }}>
          {children}
        </Paper>
      </Container>
    </Box>
  );
};

export default AccountLayout;
