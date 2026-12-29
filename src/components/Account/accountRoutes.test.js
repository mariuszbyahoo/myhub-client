import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { useTheme } from "@mui/material/styles";
import { AccountScreen, accountRoutes } from "./accountRoutes";
import { THEME_PRESETS } from "../../branding/presets";
import { ACCOUNT_PATHS } from "../../account";

jest.mock("../MyHub/MyHubShell", () => ({ children }) => <div data-testid="myhub-shell">{children}</div>);
jest.mock("react-i18next", () => ({ useTranslation: () => ({ t: (k) => k, i18n: { language: "en" } }) }));

const { ShellSwitch } = require("../Layout");
const RegisterComponent = require("./Register").default;

describe("accountRoutes (RR-LW-03)", () => {
  test("mounts login/2fa/recovery, register, check-email, resend, confirm-email, forgot/sent, reset and manage", () => {
    const paths = accountRoutes().map((r) => r.path);
    expect(paths).toEqual([
      ACCOUNT_PATHS.signIn,
      ACCOUNT_PATHS.signInTwoFactor,
      ACCOUNT_PATHS.signInRecovery,
      ACCOUNT_PATHS.register,
      ACCOUNT_PATHS.registerCheckEmail,
      ACCOUNT_PATHS.resendConfirmation,
      ACCOUNT_PATHS.confirmEmail,
      ACCOUNT_PATHS.forgotPassword,
      ACCOUNT_PATHS.forgotPasswordSent,
      ACCOUNT_PATHS.resetPassword,
      ACCOUNT_PATHS.confirmEmailChange,
      ACCOUNT_PATHS.error,
      ACCOUNT_PATHS.manage,
      ACCOUNT_PATHS.manageEmail,
      ACCOUNT_PATHS.managePassword,
      ACCOUNT_PATHS.manageTwoFactor,
      ACCOUNT_PATHS.manageTwoFactorSetup,
      ACCOUNT_PATHS.manageRecoveryCodes,
      ACCOUNT_PATHS.managePersonalData,
      ACCOUNT_PATHS.manageAddress,
    ]);
  });
});

test("account screens use the brand's page background on a default-branded instance", () => {
  let background;
  const Probe = () => {
    background = useTheme().palette.background.default;
    return null;
  };
  render(
    <MemoryRouter>
      <AccountScreen>
        <Probe />
      </AccountScreen>
    </MemoryRouter>
  );
  expect(background).toBe(THEME_PRESETS.MyHub["--c-surface-0"]);
});

describe("ShellSwitch", () => {
  const at = (path) =>
    render(
      <MemoryRouter initialEntries={[path]}>
        <ShellSwitch>
          <p>screen</p>
        </ShellSwitch>
      </MemoryRouter>
    );

  test("/account/* renders without the nav shell", () => {
    at("/account/register");
    expect(screen.getByText("screen")).toBeInTheDocument();
    expect(screen.queryByTestId("myhub-shell")).not.toBeInTheDocument();
  });

  test("/error renders without the nav shell", () => {
    at("/error?status=404");
    expect(screen.queryByTestId("myhub-shell")).not.toBeInTheDocument();
  });

  test("other routes keep the nav shell", () => {
    at("/library");
    expect(screen.getByTestId("myhub-shell")).toBeInTheDocument();
  });
});

describe("Register link (Account/Register.js)", () => {
  const renderLink = () =>
    render(
      <MemoryRouter>
        <RegisterComponent className="x" />
      </MemoryRouter>
    );

  test("links to /account/register", () => {
    renderLink();
    expect(screen.getByRole("link", { name: "Register" })).toHaveAttribute("href", ACCOUNT_PATHS.register);
  });
});
