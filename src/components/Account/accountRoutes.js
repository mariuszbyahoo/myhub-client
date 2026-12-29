import { useMemo } from "react";
import { ThemeProvider } from "@mui/material/styles";
import { useBranding } from "../../branding/BrandingProvider";
import { useBrandIdentity } from "../../branding/brandIdentity";
import { createBrandTheme } from "../../branding/muiTheme";
import { THEME_PRESETS } from "../../branding/presets";
import { useAuth } from "./AuthContext";
import {
  AccountBrandProvider,
  AccountLoginProvider,
  AccountSessionProvider,
  AccountLayout,
  ACCOUNT_PATHS,
  AddressTab,
  CheckEmailScreen,
  ConfirmEmailChangeScreen,
  ConfirmEmailScreen,
  EmailTab,
  ErrorScreen,
  ForgotPasswordScreen,
  ForgotPasswordSentScreen,
  LoginScreen,
  ManageLayout,
  PasswordTab,
  PersonalDataTab,
  ProfileTab,
  RecoveryCodeScreen,
  RecoveryCodesScreen,
  RegisterScreen,
  ResendConfirmationScreen,
  ResetPasswordScreen,
  TwoFactorScreen,
  TwoFactorSetupScreen,
  TwoFactorTab,
} from "../../account";

// The app-side wiring of src/account/ (which may not import brand code itself): the brand descriptor goes
// in through AccountBrandProvider.
// The sign-in screens get the app's PKCE login(returnPath) through AccountLoginProvider (design §2.4); the
// /account/manage screens get the app's session state through AccountSessionProvider.

/**
 * AccountLayout paints the page with the MUI theme's background. BrandThemeProvider keeps MUI's stock light
 * theme for a default-branded instance, which would put the white wordmark on a white page, so the account
 * screens always get the theme built from the brand tokens.
 */
const AccountTheme = ({ children }) => {
  const { branding, tokens } = useBranding();
  const preset = THEME_PRESETS[branding?.themePreset];
  const theme = useMemo(() => createBrandTheme(tokens, preset), [tokens, preset]);
  return <ThemeProvider theme={theme}>{children}</ThemeProvider>;
};

export const AccountScreen = ({ children, maxWidth }) => {
  const auth = useAuth();
  const { siteName, logo, logoFallback } = useBrandIdentity();
  const brand = useMemo(() => ({ siteName, logo, logoFallback, homeHref: "/library" }), [siteName, logo, logoFallback]);
  return (
    <AccountBrandProvider brand={brand}>
      <AccountLoginProvider startLogin={auth?.login}>
        <AccountSessionProvider
          resolved={auth?.authResolved}
          isAuthenticated={auth?.isAuthenticated}
          resync={auth?.resyncSession}
          endSession={auth?.endLocalSession}
        >
          <AccountTheme>
            <AccountLayout maxWidth={maxWidth}>{children}</AccountLayout>
          </AccountTheme>
        </AccountSessionProvider>
      </AccountLoginProvider>
    </AccountBrandProvider>
  );
};

const SCREENS = [
  [ACCOUNT_PATHS.signIn, LoginScreen],
  [ACCOUNT_PATHS.signInTwoFactor, TwoFactorScreen],
  [ACCOUNT_PATHS.signInRecovery, RecoveryCodeScreen],
  [ACCOUNT_PATHS.register, RegisterScreen],
  [ACCOUNT_PATHS.registerCheckEmail, CheckEmailScreen],
  [ACCOUNT_PATHS.resendConfirmation, ResendConfirmationScreen],
  [ACCOUNT_PATHS.confirmEmail, ConfirmEmailScreen],
  [ACCOUNT_PATHS.forgotPassword, ForgotPasswordScreen],
  [ACCOUNT_PATHS.forgotPasswordSent, ForgotPasswordSentScreen],
  [ACCOUNT_PATHS.resetPassword, ResetPasswordScreen],
  [ACCOUNT_PATHS.confirmEmailChange, ConfirmEmailChangeScreen],
  [ACCOUNT_PATHS.error, ErrorScreen],
];

// Signed-in screens: rendered inside ManageLayout (auth guard + tabs).
const MANAGE_SCREENS = [
  [ACCOUNT_PATHS.manage, ProfileTab],
  [ACCOUNT_PATHS.manageEmail, EmailTab],
  [ACCOUNT_PATHS.managePassword, PasswordTab],
  [ACCOUNT_PATHS.manageTwoFactor, TwoFactorTab],
  [ACCOUNT_PATHS.manageTwoFactorSetup, TwoFactorSetupScreen],
  [ACCOUNT_PATHS.manageRecoveryCodes, RecoveryCodesScreen],
  [ACCOUNT_PATHS.managePersonalData, PersonalDataTab],
  [ACCOUNT_PATHS.manageAddress, AddressTab],
];

/** Route objects for AppRoutes: the account screens. */
export function accountRoutes() {
  return [
    ...SCREENS.map(([path, Screen]) => ({
      path,
      element: (
        <AccountScreen>
          <Screen />
        </AccountScreen>
      ),
    })),
    ...MANAGE_SCREENS.map(([path, Screen]) => ({
      path,
      element: (
        <AccountScreen maxWidth="md">
          <ManageLayout>
            <Screen />
          </ManageLayout>
        </AccountScreen>
      ),
    })),
  ];
}

export default accountRoutes;
