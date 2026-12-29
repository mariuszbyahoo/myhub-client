import { render, screen, fireEvent, act, waitFor, within } from "@testing-library/react";
import i18next from "i18next";
import { I18nextProvider, initReactI18next } from "react-i18next";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import fs from "fs";
import path from "path";
import { useState } from "react";
import { TextEncoder } from "util";
import { registerAccountTranslations } from "../i18n";
import en from "../i18n/en";
import pl from "../i18n/pl";
import { AccountBrandProvider } from "../AccountLayout";
import { AccountSessionProvider } from "../AccountSessionContext";
import { ERROR_CODE_KEYS } from "../errorCodes";
import { ACCOUNT_PATHS, isEmailLinkPath } from "../routes";
import ConfirmEmailChangeScreen from "../screens/ConfirmEmailChangeScreen";
import AddressTab, { validateAddress } from "../screens/manage/AddressTab";
import { matrixPath } from "../screens/manage/AuthenticatorQr";
import EmailTab from "../screens/manage/EmailTab";
import ManageLayout, { activeTab } from "../screens/manage/ManageLayout";
import PasswordTab from "../screens/manage/PasswordTab";
import PersonalDataTab from "../screens/manage/PersonalDataTab";
import ProfileTab from "../screens/manage/ProfileTab";
import RecoveryCodesScreen from "../screens/manage/RecoveryCodesScreen";
import TwoFactorSetupScreen from "../screens/manage/TwoFactorSetupScreen";
import TwoFactorTab from "../screens/manage/TwoFactorTab";

// RR-LW-05 — /account/manage/* and /account/confirm-email-change.

const API = "api.example.com";
const CODES = ["aaaaa-11111", "bbbbb-22222", "ccccc-33333"];
const PROFILE = { email: "who@example.com", emailConfirmed: true, phoneNumber: "123456789", hasPassword: true };
const SETUP = { sharedKey: "abcd efgh ijkl", authenticatorUri: "otpauth://totp/Site:who?secret=ABCDEFGHIJKL&issuer=Site" };

let savedAddress;
let replies; // "METHOD /path" -> response, or an array consumed in order (the last one repeats)
let blobs;
let clicked;

const response = (status, body, headers = {}) => ({
  ok: status >= 200 && status < 300,
  status,
  headers: { get: (name) => headers[name] ?? null },
  text: () => Promise.resolve(body === undefined ? "" : JSON.stringify(body)),
});
const problem = (status, code, errors, headers) => response(status, { status, code, title: "RAW", errors }, headers);

beforeAll(() => {
  savedAddress = process.env.REACT_APP_API_ADDRESS;
  process.env.REACT_APP_API_ADDRESS = API;
});
afterAll(() => {
  process.env.REACT_APP_API_ADDRESS = savedAddress;
});
beforeEach(() => {
  replies = { "GET /account/manage/profile": response(200, PROFILE) };
  global.fetch = jest.fn((url, init) => {
    const key = `${init.method} ${String(url).replace(`https://${API}`, "")}`;
    const reply = replies[key];
    if (!reply) return Promise.reject(new Error(`unexpected call ${key}`));
    if (!Array.isArray(reply)) return Promise.resolve(reply);
    return Promise.resolve(reply.length > 1 ? reply.shift() : reply[0]);
  });
  blobs = [];
  clicked = [];
  URL.createObjectURL = jest.fn((blob) => `blob:${blobs.push(blob)}`);
  URL.revokeObjectURL = jest.fn();
  jest.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function click() {
    clicked.push(this.download);
  });
});
afterEach(() => {
  delete global.fetch;
  delete URL.createObjectURL;
  delete URL.revokeObjectURL;
  delete navigator.clipboard;
  delete global.TextEncoder;
  jest.restoreAllMocks();
  window.history.replaceState(null, "", "/");
});

const TABS = [
  [ACCOUNT_PATHS.manage, ProfileTab],
  [ACCOUNT_PATHS.manageEmail, EmailTab],
  [ACCOUNT_PATHS.managePassword, PasswordTab],
  [ACCOUNT_PATHS.manageTwoFactor, TwoFactorTab],
  [ACCOUNT_PATHS.manageTwoFactorSetup, TwoFactorSetupScreen],
  [ACCOUNT_PATHS.manageRecoveryCodes, RecoveryCodesScreen],
  [ACCOUNT_PATHS.managePersonalData, PersonalDataTab],
  [ACCOUNT_PATHS.manageAddress, AddressTab],
];

/** Like the app: ending the session flips isAuthenticated, so the manage guard reacts to it. */
const Session = ({ session, children }) => {
  const [ended, setEnded] = useState(false);
  const endSession = () => {
    setEnded(true);
    session.endSession?.();
  };
  return (
    <AccountSessionProvider
      {...session}
      isAuthenticated={!ended && (session.isAuthenticated ?? true)}
      endSession={endSession}
    >
      {children}
    </AccountSessionProvider>
  );
};

async function renderAt(url, { lng = "en", session = {} } = {}) {
  window.history.pushState(null, "", url);
  const i18n = i18next.createInstance();
  await i18n.use(initReactI18next).init({ lng, fallbackLng: "en", resources: { en: { translation: {} } } });
  registerAccountTranslations(i18n);
  let result;
  await act(async () => {
    result = render(
      <I18nextProvider i18n={i18n}>
        <AccountBrandProvider brand={{ siteName: "Site", homeHref: "/library" }}>
          <Session session={session}>
            <BrowserRouter>
              <Routes>
                {TABS.map(([to, Tab]) => (
                  <Route
                    key={to}
                    path={to}
                    element={
                      <ManageLayout>
                        <Tab />
                      </ManageLayout>
                    }
                  />
                ))}
                <Route path={ACCOUNT_PATHS.confirmEmailChange} element={<ConfirmEmailChangeScreen />} />
                <Route path="/login" element={<p>login page</p>} />
                <Route path="/library" element={<p>library page</p>} />
              </Routes>
            </BrowserRouter>
          </Session>
        </AccountBrandProvider>
      </I18nextProvider>
    );
  });
  return result;
}

const input = (name, root = document) => root.querySelector(`input[name="${name}"]`);
const type = (name, value, root) => fireEvent.change(input(name, root), { target: { value } });
const click = (name, root = screen) => act(async () => fireEvent.click(root.getByRole("button", { name })));
const calls = (key) =>
  global.fetch.mock.calls
    .filter(([url, init]) => `${init.method} ${url.replace(`https://${API}`, "")}` === key)
    .map(([, init]) => (init.body ? JSON.parse(init.body) : undefined));
const readBlob = (blob) =>
  new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.readAsText(blob);
  });

describe("guard and tabs", () => {
  test("signed out -> /login, without calling the API", async () => {
    await renderAt(ACCOUNT_PATHS.manage, { session: { isAuthenticated: false } });
    expect(screen.getByText("login page")).toBeInTheDocument();
    expect(global.fetch).not.toHaveBeenCalled();
  });

  test("nothing is decided before the app's session check has finished", async () => {
    await renderAt(ACCOUNT_PATHS.manage, { session: { resolved: false, isAuthenticated: false } });
    expect(screen.getByRole("status")).toBeInTheDocument();
    expect(screen.queryByText("login page")).not.toBeInTheDocument();
    expect(global.fetch).not.toHaveBeenCalled();
  });

  test("a 401 re-establishes the session once and repeats the call", async () => {
    replies["GET /account/manage/profile"] = [problem(401, "unauthorized"), response(200, PROFILE)];
    const resync = jest.fn(() => Promise.resolve(true));
    await renderAt(ACCOUNT_PATHS.manage, { session: { resync } });
    await waitFor(() => expect(input("email")).toHaveValue(PROFILE.email));
    expect(resync).toHaveBeenCalledTimes(1);
  });

  test.each([true, false])("a 401 that stays goes to /login without a loop (resync -> %p)", async (resynced) => {
    replies["GET /account/manage/profile"] = problem(401, "unauthorized");
    await renderAt(ACCOUNT_PATHS.manage, { session: { resync: () => Promise.resolve(resynced) } });
    expect(await screen.findByText("login page")).toBeInTheDocument();
    expect(global.fetch).toHaveBeenCalledTimes(resynced ? 2 : 1);
  });

  test("shows six tabs; sub-screens belong to the two-factor tab", async () => {
    await renderAt(ACCOUNT_PATHS.manage);
    expect(screen.getAllByRole("tab").map((tab) => tab.getAttribute("href"))).toEqual([
      ACCOUNT_PATHS.manage,
      ACCOUNT_PATHS.manageEmail,
      ACCOUNT_PATHS.managePassword,
      ACCOUNT_PATHS.manageTwoFactor,
      ACCOUNT_PATHS.managePersonalData,
      ACCOUNT_PATHS.manageAddress,
    ]);
    expect(activeTab(ACCOUNT_PATHS.manageTwoFactorSetup)).toBe(ACCOUNT_PATHS.manageTwoFactor);
    expect(activeTab(`${ACCOUNT_PATHS.manageEmail}/`)).toBe(ACCOUNT_PATHS.manageEmail);
    expect(activeTab(ACCOUNT_PATHS.manage)).toBe(ACCOUNT_PATHS.manage);
  });

  test("a failed load offers a retry", async () => {
    replies["GET /account/manage/profile"] = [problem(500, "server_error"), response(200, PROFILE)];
    await renderAt(ACCOUNT_PATHS.manage);
    expect(await screen.findByText(en.errors.server_error)).toBeInTheDocument();
    await click(en.manage.retry);
    await waitFor(() => expect(input("phoneNumber")).toHaveValue(PROFILE.phoneNumber));
  });
});

describe("profile", () => {
  test("saves the phone number; a blank one is sent as null", async () => {
    replies["PUT /account/manage/profile"] = response(204);
    await renderAt(ACCOUNT_PATHS.manage);
    type("phoneNumber", "  ");
    await click(en.manage.save);
    expect(calls("PUT /account/manage/profile")).toEqual([{ phoneNumber: null }]);
    expect(screen.getByText(en.manage.profile.saved)).toBeInTheDocument();
  });

  test("a framework validation message is never shown", async () => {
    replies["PUT /account/manage/profile"] = problem(400, "validation_failed", { PhoneNumber: ["RAW phone message"] });
    await renderAt(ACCOUNT_PATHS.manage);
    await click(en.manage.save);
    expect(screen.getByText(en.errors.phoneNumber.invalid)).toBeInTheDocument();
    expect(screen.queryByText(/RAW/)).not.toBeInTheDocument();
  });
});

describe("email", () => {
  const CHANGE = "POST /account/manage/change-email";

  test("change-email needs the current password and shows the neutral message on 202", async () => {
    replies[CHANGE] = response(202, { status: "check_email" });
    await renderAt(ACCOUNT_PATHS.manageEmail);
    type("newEmail", " new@example.com ");
    await click(en.manage.email.submit);
    expect(screen.getByText(en.errors.required)).toBeInTheDocument();
    expect(calls(CHANGE)).toEqual([]);

    type("currentPassword", "Secret1!");
    await click(en.manage.email.submit);
    expect(calls(CHANGE)).toEqual([{ newEmail: "new@example.com", currentPassword: "Secret1!" }]);
    expect(screen.getByText(en.manage.email.changeSent)).toBeInTheDocument();
    expect(input("currentPassword")).toHaveValue("");
  });

  test("email_unchanged is shown on the new-email field", async () => {
    replies[CHANGE] = problem(400, "email_unchanged");
    await renderAt(ACCOUNT_PATHS.manageEmail);
    type("newEmail", PROFILE.email);
    type("currentPassword", "x");
    await click(en.manage.email.submit);
    expect(input("newEmail")).toHaveAccessibleDescription(en.errors.email_unchanged);
  });

  test("an unconfirmed address can get a new verification link", async () => {
    replies["GET /account/manage/profile"] = response(200, { ...PROFILE, emailConfirmed: false });
    replies["POST /account/manage/send-verification-email"] = response(202, { status: "check_email" });
    await renderAt(ACCOUNT_PATHS.manageEmail);
    await click(en.manage.email.sendVerification);
    expect(screen.getByText(en.manage.email.verificationSent)).toBeInTheDocument();
  });
});

describe("password", () => {
  const CHANGE = "POST /account/manage/change-password";
  const fill = (confirm = "NewSecret1!") => {
    type("currentPassword", "Old1!");
    type("newPassword", "NewSecret1!");
    type("confirmPassword", confirm);
  };

  test("posts and clears the fields on 204; a mismatch never reaches the server", async () => {
    replies[CHANGE] = response(204);
    await renderAt(ACCOUNT_PATHS.managePassword);
    fill("other");
    await click(en.manage.password.submit);
    expect(screen.getByText(en.resetPassword.mismatch)).toBeInTheDocument();
    expect(calls(CHANGE)).toEqual([]);

    fill();
    await click(en.manage.password.submit);
    expect(calls(CHANGE)).toEqual([{ currentPassword: "Old1!", newPassword: "NewSecret1!" }]);
    expect(screen.getByText(en.manage.password.done)).toBeInTheDocument();
    for (const name of ["currentPassword", "newPassword", "confirmPassword"]) expect(input(name)).toHaveValue("");
  });

  test("policy codes land on the new password, incorrect_password on the current one", async () => {
    replies[CHANGE] = [
      problem(400, "validation_failed", { password: ["PasswordRequiresDigit"] }),
      problem(400, "incorrect_password"),
    ];
    await renderAt(ACCOUNT_PATHS.managePassword);
    fill();
    await click(en.manage.password.submit);
    expect(input("newPassword")).toHaveAccessibleDescription(en.errors.password.PasswordRequiresDigit);
    await click(en.manage.password.submit);
    expect(input("currentPassword")).toHaveAccessibleDescription(en.errors.incorrect_password);
  });
});

describe("error messages", () => {
  // Every catalogue code, rendered by a real form: the localized text appears, the raw title never does.
  test.each(["en", "pl"])("every error code maps to a message (%s)", async (lng) => {
    const strings = { en, pl }[lng];
    const text = (key) => key.split(".").reduce((node, part) => node[part], strings);
    await renderAt(ACCOUNT_PATHS.manageEmail, { lng });
    for (const [code, key] of Object.entries(ERROR_CODE_KEYS)) {
      replies["POST /account/manage/change-email"] = problem(400, code);
      type("newEmail", "new@example.com");
      type("currentPassword", "Old1!");
      // eslint-disable-next-line no-await-in-loop
      await click(strings.manage.email.submit);
      expect(screen.getByText(text(key))).toBeInTheDocument();
      expect(screen.queryByText(/RAW/)).not.toBeInTheDocument();
    }
  });
});

describe("two-factor", () => {
  const STATUS = "GET /account/manage/2fa";
  const on = (left = 10) => response(200, { enabled: true, recoveryCodesLeft: left, browserRemembered: true });
  const off = response(200, { enabled: false, recoveryCodesLeft: 0, browserRemembered: false });

  test("off: links to setup only", async () => {
    replies[STATUS] = off;
    await renderAt(ACCOUNT_PATHS.manageTwoFactor);
    expect(screen.getByRole("link", { name: en.manage.twoFactor.setup })).toHaveAttribute(
      "href",
      ACCOUNT_PATHS.manageTwoFactorSetup
    );
    expect(screen.queryByRole("button", { name: en.manage.twoFactor.disable })).not.toBeInTheDocument();
  });

  test("disable asks for the password, keeps the dialog on a wrong one, then reloads the status", async () => {
    replies[STATUS] = [on(2), off];
    replies["POST /account/manage/2fa/disable"] = [problem(400, "incorrect_password"), response(204)];
    await renderAt(ACCOUNT_PATHS.manageTwoFactor);
    expect(screen.getByText(en.manage.twoFactor.codesLow)).toBeInTheDocument();

    await click(en.manage.twoFactor.disable);
    const dialog = within(screen.getByRole("dialog"));
    type("currentPassword", "wrong");
    await click(en.manage.twoFactor.disable, dialog);
    expect(dialog.getByText(en.errors.incorrect_password)).toBeInTheDocument();
    expect(input("currentPassword")).toHaveValue("");

    type("currentPassword", "right");
    await click(en.manage.twoFactor.disable, dialog);
    expect(calls("POST /account/manage/2fa/disable")).toEqual([
      { currentPassword: "wrong" },
      { currentPassword: "right" },
    ]);
    expect(await screen.findByText(en.manage.twoFactor.disableDone)).toBeInTheDocument();
    expect(await screen.findByText(en.manage.twoFactor.disabled)).toBeInTheDocument();
  });

  test("reset goes on to a fresh setup", async () => {
    replies[STATUS] = on();
    replies["POST /account/manage/2fa/authenticator/reset"] = response(204);
    replies["POST /account/manage/2fa/authenticator"] = response(200, SETUP);
    await renderAt(ACCOUNT_PATHS.manageTwoFactor);
    await click(en.manage.twoFactor.reset);
    type("currentPassword", "right");
    await click(en.manage.twoFactor.reset, within(screen.getByRole("dialog")));
    expect(await screen.findByText(SETUP.sharedKey)).toBeInTheDocument();
  });

  test("forget-browser reloads the status", async () => {
    replies[STATUS] = [on(), response(200, { enabled: true, recoveryCodesLeft: 10, browserRemembered: false })];
    replies["POST /account/manage/2fa/forget-browser"] = response(204);
    await renderAt(ACCOUNT_PATHS.manageTwoFactor);
    await click(en.manage.twoFactor.forgetBrowser);
    expect(screen.getByText(en.manage.twoFactor.browserForgotten)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: en.manage.twoFactor.forgetBrowser })).not.toBeInTheDocument();
  });

  test("setup falls back to the manual key when the QR code cannot be drawn", async () => {
    expect(global.TextEncoder).toBeUndefined(); // jsdom has none, so qrcode throws
    replies["POST /account/manage/2fa/authenticator"] = response(200, SETUP);
    await renderAt(ACCOUNT_PATHS.manageTwoFactorSetup);
    expect(await screen.findByText(en.manage.setup.qrFailed)).toBeInTheDocument();
    expect(screen.getByText(SETUP.sharedKey)).toBeInTheDocument();
  });

  test("setup draws the QR in the browser, shows the key, and retries a wrong code", async () => {
    global.TextEncoder = TextEncoder;
    replies["POST /account/manage/2fa/authenticator"] = response(200, SETUP);
    replies["POST /account/manage/2fa/authenticator/verify"] = [
      problem(400, "invalid_two_factor_code"),
      response(200, { recoveryCodes: null }),
    ];
    await renderAt(ACCOUNT_PATHS.manageTwoFactorSetup);
    const qr = await screen.findByRole("img", { name: en.manage.setup.qrLabel });
    expect(qr.querySelector("path").getAttribute("d")).toMatch(/^M4 4h1v1h-1z/);
    expect(screen.getByText(SETUP.sharedKey)).toBeInTheDocument();

    type("code", "123 456");
    await click(en.manage.setup.submit);
    expect(screen.getByText(en.errors.invalid_two_factor_code)).toBeInTheDocument();
    type("code", "654-321");
    await click(en.manage.setup.submit);
    expect(calls("POST /account/manage/2fa/authenticator/verify")).toEqual([{ code: "123456" }, { code: "654321" }]);
    expect(screen.getByText(en.manage.setup.done)).toBeInTheDocument();
  });

  test("matrixPath draws dark modules at (col, row) inside the quiet zone", () => {
    expect(matrixPath({ size: 2, get: (row, col) => row === 1 && col === 0 })).toBe("M4 5h1v1h-1z");
  });
});

describe("recovery codes are shown once and never stored", () => {
  let cookieWrites;
  let setItem;
  beforeEach(() => {
    setItem = jest.spyOn(Storage.prototype, "setItem"); // localStorage and sessionStorage
    cookieWrites = jest.spyOn(Document.prototype, "cookie", "set");
  });

  const expectNotStored = () => {
    expect(setItem).not.toHaveBeenCalled();
    expect(cookieWrites).not.toHaveBeenCalled();
    const everywhere = [
      JSON.stringify({ ...window.localStorage }),
      JSON.stringify({ ...window.sessionStorage }),
      document.cookie,
      window.location.href,
      JSON.stringify(window.history.state),
    ].join("\n");
    for (const code of CODES) expect(everywhere).not.toContain(code);
  };
  const expectGone = () => {
    for (const code of CODES) expect(document.body.textContent).not.toContain(code);
  };

  const fromSetup = async () => {
    replies["POST /account/manage/2fa/authenticator"] = response(200, SETUP);
    replies["POST /account/manage/2fa/authenticator/verify"] = response(200, { recoveryCodes: CODES });
    const view = await renderAt(ACCOUNT_PATHS.manageTwoFactorSetup);
    type("code", "123456");
    await click(en.manage.setup.submit);
    return view;
  };
  const fromRegenerate = async () => {
    replies["POST /account/manage/2fa/recovery-codes"] = response(200, { recoveryCodes: CODES });
    const view = await renderAt(ACCOUNT_PATHS.manageRecoveryCodes);
    type("currentPassword", "Secret1!");
    await click(en.manage.recoveryCodes.generate);
    return view;
  };

  test.each([
    ["setup", fromSetup],
    ["regenerate", fromRegenerate],
  ])("%s: copy, download, and 'saved' drops them", async (_name, open) => {
    replies["GET /account/manage/2fa"] = response(200, { enabled: true, recoveryCodesLeft: 10 });
    const writeText = jest.fn(() => Promise.resolve());
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    await open();
    for (const code of CODES) expect(screen.getByText(code)).toBeInTheDocument();
    expectNotStored();

    await click(en.manage.recoveryCodes.copy);
    expect(writeText).toHaveBeenCalledWith(CODES.join("\n"));
    await click(en.manage.recoveryCodes.download);
    expect(clicked).toEqual(["recovery-codes.txt"]);
    const file = await readBlob(blobs[0]);
    expect(file).toContain("Site");
    for (const code of CODES) expect(file).toContain(code);

    await click(en.manage.recoveryCodes.saved);
    expect(window.location.pathname).toBe(ACCOUNT_PATHS.manageTwoFactor);
    expectGone();
    expectNotStored();
  });

  test("unmounting forgets them: the route asks for the password again", async () => {
    const { unmount } = await fromRegenerate();
    unmount();
    await renderAt(ACCOUNT_PATHS.manageRecoveryCodes);
    expectGone();
    expect(input("currentPassword")).toHaveValue("");
    expectNotStored();
  });

  test("a refused clipboard says so", async () => {
    await fromRegenerate();
    await click(en.manage.recoveryCodes.copy); // no navigator.clipboard
    expect(screen.getByText(en.manage.recoveryCodes.copyFailed)).toBeInTheDocument();
  });

  test("two_factor_not_enabled is explained", async () => {
    replies["POST /account/manage/2fa/recovery-codes"] = problem(400, "two_factor_not_enabled");
    await renderAt(ACCOUNT_PATHS.manageRecoveryCodes);
    type("currentPassword", "x");
    await click(en.manage.recoveryCodes.generate);
    expect(screen.getByText(en.errors.two_factor_not_enabled)).toBeInTheDocument();
  });
});

describe("personal data", () => {
  test("download triggers a file save", async () => {
    const data = { Id: "u1", Email: PROFILE.email };
    replies["POST /account/manage/personal-data"] = response(200, data);
    await renderAt(ACCOUNT_PATHS.managePersonalData);
    type("currentPassword", "Secret1!");
    await click(en.manage.personalData.download);
    expect(calls("POST /account/manage/personal-data")).toEqual([{ currentPassword: "Secret1!" }]);
    expect(clicked).toEqual(["PersonalData.json"]);
    expect(blobs[0].type).toBe("application/json");
    expect(JSON.parse(await readBlob(blobs[0]))).toEqual(data);
  });

  test("a refused download saves nothing", async () => {
    replies["POST /account/manage/personal-data"] = problem(400, "incorrect_password");
    await renderAt(ACCOUNT_PATHS.managePersonalData);
    type("currentPassword", "x");
    await click(en.manage.personalData.download);
    expect(screen.getByText(en.errors.incorrect_password)).toBeInTheDocument();
    expect(clicked).toEqual([]);
  });

  test("delete: confirm dialog -> POST -> local logout -> /library", async () => {
    replies["POST /account/manage/delete"] = response(204);
    const endSession = jest.fn();
    await renderAt(ACCOUNT_PATHS.managePersonalData, { session: { endSession } });

    await click(en.manage.personalData.deleteOpen);
    const dialog = within(screen.getByRole("dialog"));
    expect(dialog.getByText(en.manage.personalData.deleteSubscription)).toBeInTheDocument();
    expect(dialog.getByText(en.manage.personalData.deleteWithdrawal)).toBeInTheDocument();
    expect(calls("POST /account/manage/delete")).toEqual([]); // opening the dialog deletes nothing

    type("currentPassword", "Secret1!", screen.getByRole("dialog"));
    await click(en.manage.personalData.deleteConfirm, dialog);
    expect(calls("POST /account/manage/delete")).toEqual([{ currentPassword: "Secret1!" }]);
    expect(endSession).toHaveBeenCalledTimes(1);
    expect(await screen.findByText("library page")).toBeInTheDocument();
    expect(screen.queryByText("login page")).not.toBeInTheDocument();
  });

  test("cancel, or a wrong password, deletes nothing and keeps the session", async () => {
    replies["POST /account/manage/delete"] = problem(400, "incorrect_password");
    const endSession = jest.fn();
    await renderAt(ACCOUNT_PATHS.managePersonalData, { session: { endSession } });
    await click(en.manage.personalData.deleteOpen);
    type("currentPassword", "wrong", screen.getByRole("dialog"));
    await click(en.manage.personalData.deleteConfirm, within(screen.getByRole("dialog")));
    expect(screen.getByText(en.errors.incorrect_password)).toBeInTheDocument();
    await click(en.manage.cancel);
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(endSession).not.toHaveBeenCalled();
    expect(calls("POST /account/manage/delete")).toHaveLength(1);
  });
});

describe("invoice address", () => {
  const ADDRESS = {
    id: "11111111-1111-1111-1111-111111111111",
    userId: "u1",
    firstName: "Anna",
    lastName: "Nowak",
    street: "Długa",
    houseNo: "12A",
    appartmentNo: 3,
    postCode: "00-950",
    city: "Warszawa",
    country: "Polska",
  };

  test("no address yet: creates one, then updates the same record", async () => {
    replies["GET /Address"] = [response(204), response(200, ADDRESS)];
    replies["PUT /Address"] = response(200, 1);
    await renderAt(ACCOUNT_PATHS.manageAddress);
    for (const name of ["firstName", "lastName", "street", "houseNo", "appartmentNo", "postCode", "city"]) type(name, ADDRESS[name]);
    await click(en.manage.save);
    expect(calls("PUT /Address")[0]).toMatchObject({
      id: "00000000-0000-0000-0000-000000000000",
      firstName: "Anna",
      appartmentNo: 3,
      country: "Polska",
    });
    expect(await screen.findByText(en.manage.address.saved)).toBeInTheDocument();

    await click(en.manage.save);
    expect(calls("PUT /Address")[1]).toEqual(ADDRESS);
  });

  test("invalid values are refused client-side; server field messages are localized", async () => {
    replies["GET /Address"] = response(200, ADDRESS);
    replies["PUT /Address"] = response(400, { status: 400, errors: { PostCode: ["RAW server text"] } });
    await renderAt(ACCOUNT_PATHS.manageAddress);
    type("postCode", "12345");
    await click(en.manage.save);
    expect(calls("PUT /Address")).toEqual([]);
    expect(input("postCode")).toHaveAccessibleDescription(en.manage.address.invalid.postCode);

    type("postCode", "00-001");
    await click(en.manage.save);
    expect(input("postCode")).toHaveAccessibleDescription(en.manage.address.invalid.postCode);
    expect(screen.queryByText(/RAW/)).not.toBeInTheDocument();
  });

  test("validateAddress mirrors the server rules", () => {
    const valid = { ...ADDRESS, appartmentNo: "" };
    expect(validateAddress(valid)).toEqual({});
    expect(Object.keys(validateAddress({ ...valid, city: "X1", appartmentNo: "0", street: " " })).sort()).toEqual([
      "appartmentNo",
      "city",
      "street",
    ]);
  });
});

describe("/account/confirm-email-change", () => {
  const CONFIRM = "POST /account/confirm-email-change";
  const LINK = `${ACCOUNT_PATHS.confirmEmailChange}?userId=u1&email=a%2Bb%40example.com&code=s3cr3t`;

  test("strips the params before the request, then posts them", async () => {
    let urlAtRequest;
    global.fetch.mockImplementation(() => {
      urlAtRequest = window.location.href;
      return Promise.resolve(response(200, { status: "confirmed" }));
    });
    // Works signed out: the link may be opened in another browser.
    await renderAt(`${LINK}&keep=1`, { session: { isAuthenticated: false } });
    expect(urlAtRequest).toMatch(/\/account\/confirm-email-change\?keep=1$/);
    expect(window.location.search).toBe("?keep=1");
    expect(calls(CONFIRM)).toEqual([{ userId: "u1", email: "a+b@example.com", code: "s3cr3t" }]);
    expect(screen.getByRole("heading", { name: en.confirmEmailChange.confirmedTitle })).toBeInTheDocument();
    expect(isEmailLinkPath(ACCOUNT_PATHS.confirmEmailChange)).toBe(true);
  });

  test("an invalid link offers a new one; an incomplete link sends nothing", async () => {
    replies[CONFIRM] = problem(400, "invalid_or_expired_link");
    const { unmount } = await renderAt(LINK);
    expect(screen.getByText(en.errors.invalid_or_expired_link)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: en.confirmEmailChange.requestNew })).toHaveAttribute(
      "href",
      ACCOUNT_PATHS.manageEmail
    );
    unmount();
    global.fetch.mockClear();
    await renderAt(`${ACCOUNT_PATHS.confirmEmailChange}?userId=u1&code=s3cr3t`);
    expect(window.location.search).toBe("");
    expect(screen.getByText(en.errors.invalid_or_expired_link)).toBeInTheDocument();
    expect(global.fetch).not.toHaveBeenCalled();
  });

  test("a transient failure can be retried with the code still in memory", async () => {
    replies[CONFIRM] = [problem(429, "rate_limited", undefined, { "Retry-After": "30" }), response(200, {})];
    await renderAt(LINK);
    expect(screen.getByText("Too many attempts. Please try again in 30 s.")).toBeInTheDocument();
    await click(en.confirmEmailChange.retry);
    expect(calls(CONFIRM)).toHaveLength(2);
    expect(screen.getByRole("heading", { name: en.confirmEmailChange.confirmedTitle })).toBeInTheDocument();
  });
});

test("the manage screens never touch browser storage or call fetch themselves", () => {
  const dir = path.resolve(__dirname, "../screens/manage");
  for (const name of fs.readdirSync(dir)) {
    const code = fs.readFileSync(path.join(dir, name), "utf8").replace(/\/\/.*$/gm, "");
    expect(code).not.toMatch(/localStorage|sessionStorage|document\.cookie|\bfetch\(/);
  }
});
