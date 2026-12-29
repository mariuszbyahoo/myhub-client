import { render, screen, fireEvent, act } from "@testing-library/react";
import i18next from "i18next";
import { I18nextProvider, initReactI18next } from "react-i18next";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import {
  ACCOUNT_PATHS,
  AccountLoginProvider,
  LoginScreen,
  RegisterScreen,
  apiOrigin,
  registerAccountTranslations,
} from "../../account";
import en from "../../account/i18n/en";
import runtimeConfig from "../../runtimeConfig";

// The carried account screens (src/account/) call the API host from /runtime-config.js when the container sets one,
// the same host as the rest of the app (src/runtimeConfig.js), and the baked host otherwise.

const BAKED = "api.baked.test";
const RUNTIME = "api.runtime.test";

let savedAddress;
let savedGlobal;

beforeEach(() => {
  savedAddress = process.env.REACT_APP_API_ADDRESS;
  savedGlobal = window.__APP_CONFIG__;
  process.env.REACT_APP_API_ADDRESS = BAKED;
});

afterEach(() => {
  if (savedAddress === undefined) delete process.env.REACT_APP_API_ADDRESS;
  else process.env.REACT_APP_API_ADDRESS = savedAddress;
  if (savedGlobal === undefined) delete window.__APP_CONFIG__;
  else window.__APP_CONFIG__ = savedGlobal;
  delete global.fetch;
});

const response = (status, body) => ({
  ok: status >= 200 && status < 300,
  status,
  headers: { get: () => null },
  text: () => Promise.resolve(JSON.stringify(body)),
});

async function renderAt(path, element) {
  const i18n = i18next.createInstance();
  await i18n.use(initReactI18next).init({ lng: "en", fallbackLng: "en", resources: { en: { translation: {} } } });
  registerAccountTranslations(i18n);
  render(
    <I18nextProvider i18n={i18n}>
      <AccountLoginProvider startLogin={jest.fn()}>
        <MemoryRouter initialEntries={[path]}>
          <Routes>
            <Route path={path} element={element} />
          </Routes>
        </MemoryRouter>
      </AccountLoginProvider>
    </I18nextProvider>
  );
}

const input = (name) => document.querySelector(`input[name="${name}"]`);

async function submit(buttonName) {
  await act(async () => {
    fireEvent.change(input("email"), { target: { value: "someone@example.test" } });
    fireEvent.change(input("password"), { target: { value: "Secret1!" } });
    fireEvent.click(screen.getByRole("button", { name: buttonName }));
  });
  const calls = global.fetch.mock.calls;
  return calls[calls.length - 1][0];
}

describe("account screens and the run-time API address", () => {
  test("apiOrigin matches runtimeConfig.apiAddress with and without a run-time value", () => {
    window.__APP_CONFIG__ = { apiAddress: RUNTIME };
    expect(apiOrigin()).toBe(`https://${runtimeConfig.apiAddress}`);
    expect(apiOrigin()).toBe(`https://${RUNTIME}`);

    window.__APP_CONFIG__ = {};
    expect(apiOrigin()).toBe(`https://${runtimeConfig.apiAddress}`);
    expect(apiOrigin()).toBe(`https://${BAKED}`);
  });

  test("sign-in posts to the run-time host", async () => {
    window.__APP_CONFIG__ = { apiAddress: RUNTIME };
    global.fetch = jest.fn(() => Promise.resolve(response(200, { status: "invalid_credentials" })));
    await renderAt(ACCOUNT_PATHS.signIn, <LoginScreen />);
    expect(await submit(en.login.submit)).toBe(`https://${RUNTIME}/account/login`);
  });

  test("register posts to the run-time host", async () => {
    window.__APP_CONFIG__ = { apiAddress: RUNTIME };
    global.fetch = jest.fn(() => Promise.resolve(response(202, { status: "check_email" })));
    await renderAt(ACCOUNT_PATHS.register, <RegisterScreen />);
    expect(await submit(en.register.submit)).toBe(`https://${RUNTIME}/account/register`);
  });

  test("without a run-time value, sign-in posts to the baked host", async () => {
    window.__APP_CONFIG__ = {};
    global.fetch = jest.fn(() => Promise.resolve(response(200, { status: "invalid_credentials" })));
    await renderAt(ACCOUNT_PATHS.signIn, <LoginScreen />);
    expect(await submit(en.login.submit)).toBe(`https://${BAKED}/account/login`);
  });
});
