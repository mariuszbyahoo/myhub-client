import { render, screen, fireEvent, act } from "@testing-library/react";
import i18next from "i18next";
import { I18nextProvider, initReactI18next } from "react-i18next";
import { BrowserRouter, MemoryRouter, Route, Routes } from "react-router-dom";
import { registerAccountTranslations } from "../i18n";
import en from "../i18n/en";
import pl from "../i18n/pl";
import RegisterScreen from "../screens/RegisterScreen";
import CheckEmailScreen from "../screens/CheckEmailScreen";
import ResendConfirmationScreen from "../screens/ResendConfirmationScreen";
import ConfirmEmailScreen from "../screens/ConfirmEmailScreen";
import { ACCOUNT_PATHS, isEmailLinkPath, isAccountPath } from "../routes";
import { passwordHints } from "../passwordHints";
import { formErrorsFor } from "../screens/formErrors";
import { AccountApiError } from "../accountApi";

// RR-LW-03 — register, check-email, resend-confirmation, confirm-email.

const API = "api.example.com";
let savedAddress;

beforeAll(() => {
  savedAddress = process.env.REACT_APP_API_ADDRESS;
  process.env.REACT_APP_API_ADDRESS = API;
});
afterAll(() => {
  process.env.REACT_APP_API_ADDRESS = savedAddress;
});
afterEach(() => {
  delete global.fetch;
  jest.restoreAllMocks();
  window.history.replaceState(null, "", "/");
});

async function makeI18n(lng = "en") {
  const i18n = i18next.createInstance();
  await i18n.use(initReactI18next).init({ lng, fallbackLng: "en", resources: { en: { translation: {} } } });
  registerAccountTranslations(i18n);
  return i18n;
}

const jsonResponse = (status, body) => ({
  ok: status >= 200 && status < 300,
  status,
  headers: { get: () => null },
  text: () => Promise.resolve(body === undefined ? "" : JSON.stringify(body)),
});

const problem = (status, code, errors) => jsonResponse(status, { status, code, title: "ignored", errors });

/** Renders `ui` at `path` with sibling routes that just print their name, so navigation is observable. */
async function renderAt(path, element, routePath, { lng = "en" } = {}) {
  const i18n = await makeI18n(lng);
  render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path={routePath} element={element} />
          <Route path={ACCOUNT_PATHS.registerCheckEmail} element={<CheckEmailScreen />} />
          <Route path={ACCOUNT_PATHS.resendConfirmation} element={<p>resend screen</p>} />
        </Routes>
      </MemoryRouter>
    </I18nextProvider>
  );
  return i18n;
}

/** The form input by its `name` (label queries collide with the "Password requirements" list). */
const input = (name) => document.querySelector(`input[name="${name}"]`);

const lastCall = () => {
  const [url, init] = global.fetch.mock.calls[global.fetch.mock.calls.length - 1];
  return { url, init, body: JSON.parse(init.body) };
};

function fillRegister(email = "new@example.com", password = "Secret1!") {
  fireEvent.change(input("email"), { target: { value: email } });
  fireEvent.change(input("password"), { target: { value: password } });
  fireEvent.click(screen.getByRole("button", { name: en.register.submit }));
}

describe("/account/register", () => {
  test("posts {email, password} through accountApi and shows check-email on 202", async () => {
    global.fetch = jest.fn(() => Promise.resolve(jsonResponse(202, { status: "check_email" })));
    await renderAt(ACCOUNT_PATHS.register, <RegisterScreen />, ACCOUNT_PATHS.register);
    fillRegister("  new@example.com ", "Secret1!");

    expect(await screen.findByRole("heading", { name: en.checkEmail.title })).toBeInTheDocument();
    const { url, init, body } = lastCall();
    expect(url).toBe(`https://${API}/account/register`);
    expect(init.method).toBe("POST");
    expect(init.credentials).toBe("include");
    expect(init.headers["X-CSRF"]).toBe("1");
    expect(body).toEqual({ email: "new@example.com", password: "Secret1!" });
  });

  test.each([
    ["a 202 with an unexpected body", () => jsonResponse(202, { status: "something_else" })],
    ["a 202 with no body", () => jsonResponse(202)],
  ])("202 ALWAYS shows check-email (%s) — the screen never distinguishes existing accounts", async (_n, res) => {
    global.fetch = jest.fn(() => Promise.resolve(res()));
    await renderAt(ACCOUNT_PATHS.register, <RegisterScreen />, ACCOUNT_PATHS.register);
    fillRegister();
    expect(await screen.findByRole("heading", { name: en.checkEmail.title })).toBeInTheDocument();
  });

  test("passes login_challenge from the URL as loginChallenge", async () => {
    global.fetch = jest.fn(() => Promise.resolve(jsonResponse(202, { status: "check_email" })));
    await renderAt(`${ACCOUNT_PATHS.register}?login_challenge=abc`, <RegisterScreen />, ACCOUNT_PATHS.register);
    fillRegister();
    await screen.findByRole("heading", { name: en.checkEmail.title });
    expect(lastCall().body.loginChallenge).toBe("abc");
  });

  test.each([
    ["en", en],
    ["pl", pl],
  ])("disposable_email maps to the email field message (%s)", async (lng, strings) => {
    global.fetch = jest.fn(() =>
      Promise.resolve(problem(400, "disposable_email", { email: ["disposable_email"] }))
    );
    await renderAt(ACCOUNT_PATHS.register, <RegisterScreen />, ACCOUNT_PATHS.register, { lng });
    fireEvent.change(input("email"), {
      target: { value: "x@mailinator.com" },
    });
    fireEvent.change(input("password"), {
      target: { value: "Secret1!" },
    });
    fireEvent.click(screen.getByRole("button", { name: strings.register.submit }));

    const message = await screen.findByText(strings.errors.disposable_email);
    const field = input("email");
    expect(field).toHaveAttribute("aria-invalid", "true");
    expect(field.getAttribute("aria-describedby")).toBe(message.id);
    expect(screen.queryByText("ignored")).not.toBeInTheDocument();
  });

  test("disposable_email without `errors` still lands on the email field", async () => {
    global.fetch = jest.fn(() => Promise.resolve(problem(400, "disposable_email")));
    await renderAt(ACCOUNT_PATHS.register, <RegisterScreen />, ACCOUNT_PATHS.register);
    fillRegister();
    expect(await screen.findByText(en.errors.disposable_email)).toBeInTheDocument();
    expect(input("email")).toHaveAttribute("aria-invalid", "true");
  });

  test.each([
    ["en", en],
    ["pl", pl],
  ])("password-policy codes map to password field messages (%s)", async (lng, strings) => {
    global.fetch = jest.fn(() =>
      Promise.resolve(
        problem(400, "validation_failed", { password: ["PasswordTooShort", "PasswordRequiresDigit", "PasswordNew"] })
      )
    );
    await renderAt(ACCOUNT_PATHS.register, <RegisterScreen />, ACCOUNT_PATHS.register, { lng });
    fireEvent.change(input("email"), {
      target: { value: "a@b.co" },
    });
    fireEvent.change(input("password"), {
      target: { value: "x" },
    });
    fireEvent.click(screen.getByRole("button", { name: strings.register.submit }));

    await screen.findByText(strings.errors.validation_failed);
    const field = input("password");
    expect(field).toHaveAttribute("aria-invalid", "true");
    const helper = document.getElementById(field.getAttribute("aria-describedby"));
    expect(helper.textContent).toContain(strings.errors.password.PasswordTooShort);
    expect(helper.textContent).toContain(strings.errors.password.PasswordRequiresDigit);
    expect(helper.textContent).toContain(strings.errors.password.invalid);
  });

  test("a non-field error (rate_limited) shows the banner and keeps the form", async () => {
    global.fetch = jest.fn(() => Promise.resolve(problem(429, "rate_limited")));
    await renderAt(ACCOUNT_PATHS.register, <RegisterScreen />, ACCOUNT_PATHS.register);
    fillRegister();
    expect(await screen.findByText(en.errors.rate_limited)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: en.register.submit })).toBeEnabled();
  });

  test("client-side password hints update as the user types", async () => {
    await renderAt(ACCOUNT_PATHS.register, <RegisterScreen />, ACCOUNT_PATHS.register);
    const hint = () => screen.getByText(en.passwordHints.PasswordRequiresDigit);
    expect(hint()).toHaveAttribute("data-met", "false");
    fireEvent.change(input("password"), { target: { value: "abc1" } });
    expect(hint()).toHaveAttribute("data-met", "true");
  });
});

describe("/account/resend-confirmation", () => {
  test("posts {email} and shows the neutral confirmation on 202", async () => {
    global.fetch = jest.fn(() => Promise.resolve(jsonResponse(202, { status: "check_email" })));
    await renderAt(ACCOUNT_PATHS.resendConfirmation, <ResendConfirmationScreen />, ACCOUNT_PATHS.resendConfirmation);
    fireEvent.change(input("email"), { target: { value: "who@example.com" } });
    fireEvent.click(screen.getByRole("button", { name: en.resend.submit }));

    expect(await screen.findByText(en.resend.sentBody)).toBeInTheDocument();
    const { url, body } = lastCall();
    expect(url).toBe(`https://${API}/account/resend-confirmation`);
    expect(body).toEqual({ email: "who@example.com" });
  });

  test("a malformed email maps to the email field", async () => {
    global.fetch = jest.fn(() => Promise.resolve(problem(400, "validation_failed", { Email: ["The Email field is not a valid e-mail address."] })));
    await renderAt(ACCOUNT_PATHS.resendConfirmation, <ResendConfirmationScreen />, ACCOUNT_PATHS.resendConfirmation);
    fireEvent.change(input("email"), { target: { value: "nope" } });
    fireEvent.click(screen.getByRole("button", { name: en.resend.submit }));
    expect(await screen.findByText(en.errors.email.invalid)).toBeInTheDocument();
  });
});

describe("/account/register/check-email", () => {
  test("is static and links to resend", async () => {
    global.fetch = jest.fn();
    await renderAt(ACCOUNT_PATHS.registerCheckEmail, <CheckEmailScreen />, ACCOUNT_PATHS.registerCheckEmail);
    expect(screen.getByRole("link", { name: en.checkEmail.resend })).toHaveAttribute(
      "href",
      ACCOUNT_PATHS.resendConfirmation
    );
    expect(global.fetch).not.toHaveBeenCalled();
  });
});

describe("/account/confirm-email", () => {
  /** BrowserRouter on the real jsdom URL, so the replaceState strip is observable on window.location. */
  async function renderConfirm(search) {
    window.history.pushState({ idx: 0 }, "", `${ACCOUNT_PATHS.confirmEmail}${search}`);
    const i18n = await makeI18n();
    render(
      <I18nextProvider i18n={i18n}>
        <BrowserRouter>
          <Routes>
            <Route path={ACCOUNT_PATHS.confirmEmail} element={<ConfirmEmailScreen />} />
            <Route path={ACCOUNT_PATHS.resendConfirmation} element={<p>resend screen</p>} />
          </Routes>
        </BrowserRouter>
      </I18nextProvider>
    );
  }

  test("strips userId and code with replaceState BEFORE the fetch, then posts them", async () => {
    const order = [];
    const replaceSpy = jest.spyOn(window.history, "replaceState").mockImplementation(function (...args) {
      order.push(["replaceState", args[2]]);
      return History.prototype.replaceState.apply(this, args);
    });
    global.fetch = jest.fn(() => {
      order.push(["fetch", window.location.href]);
      return Promise.resolve(jsonResponse(200, { status: "confirmed" }));
    });

    await renderConfirm("?userId=u-1&code=c0de&keep=1#frag");

    expect(await screen.findByRole("heading", { name: en.confirmEmail.confirmedTitle })).toBeInTheDocument();
    expect(replaceSpy).toHaveBeenCalled();
    expect(order[0]).toEqual(["replaceState", `${ACCOUNT_PATHS.confirmEmail}?keep=1#frag`]);
    expect(order[1][0]).toBe("fetch");
    // At the moment of the request the code is already gone from the address bar.
    expect(order[1][1]).not.toMatch(/c0de|userId/);
    expect(window.location.search).toBe("?keep=1");
    expect(global.fetch).toHaveBeenCalledTimes(1);
    expect(lastCall().url).toBe(`https://${API}/account/confirm-email`);
    expect(lastCall().body).toEqual({ userId: "u-1", code: "c0de" });
    expect(screen.getByRole("link", { name: en.confirmEmail.logIn })).toHaveAttribute("href", "/login");
  });

  test("an invalid or expired link shows the resend CTA", async () => {
    global.fetch = jest.fn(() => Promise.resolve(problem(400, "invalid_or_expired_link")));
    await renderConfirm("?userId=u-1&code=bad");

    expect(await screen.findByText(en.errors.invalid_or_expired_link)).toBeInTheDocument();
    const cta = screen.getByRole("link", { name: en.confirmEmail.resend });
    expect(cta).toHaveAttribute("href", ACCOUNT_PATHS.resendConfirmation);
    expect(window.location.search).toBe("");
  });

  test("a link without its params is invalid at once and sends nothing", async () => {
    global.fetch = jest.fn();
    await renderConfirm("?userId=u-1");
    expect(screen.getByText(en.errors.invalid_or_expired_link)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: en.confirmEmail.resend })).toBeInTheDocument();
    expect(global.fetch).not.toHaveBeenCalled();
    expect(window.location.search).toBe("");
  });

  test("a transient error offers a retry with the in-memory code", async () => {
    global.fetch = jest
      .fn()
      .mockImplementationOnce(() => Promise.reject(new TypeError("offline")))
      .mockImplementationOnce(() => Promise.resolve(jsonResponse(200, { status: "confirmed" })));
    await renderConfirm("?userId=u-1&code=c0de");

    expect(await screen.findByText(en.errors.network_error)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: en.confirmEmail.resend })).toBeInTheDocument();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: en.confirmEmail.retry }));
    });
    expect(await screen.findByRole("heading", { name: en.confirmEmail.confirmedTitle })).toBeInTheDocument();
    expect(lastCall().body).toEqual({ userId: "u-1", code: "c0de" });
  });
});

describe("helpers", () => {
  test("isEmailLinkPath / isAccountPath", () => {
    expect(isEmailLinkPath("/account/confirm-email")).toBe(true);
    expect(isEmailLinkPath("/account/confirm-email/")).toBe(true);
    expect(isEmailLinkPath("/Account/Confirm-Email")).toBe(true);
    expect(isEmailLinkPath("/account/register")).toBe(false);
    expect(isEmailLinkPath(undefined)).toBe(false);
    expect(isAccountPath("/account/register/check-email")).toBe(true);
    expect(isAccountPath("/accounts")).toBe(false);
    expect(isAccountPath("/library")).toBe(false);
  });

  test("passwordHints mirror Identity's default rules", () => {
    const met = (p) => Object.fromEntries(passwordHints(p).map((h) => [h.id, h.met]));
    expect(met("")).toEqual({
      PasswordTooShort: false,
      PasswordRequiresDigit: false,
      PasswordRequiresLower: false,
      PasswordRequiresUpper: false,
      PasswordRequiresNonAlphanumeric: false,
    });
    expect(Object.values(met("Secret1!")).every(Boolean)).toBe(true);
  });

  test("formErrorsFor normalizes field names and never surfaces raw codes", () => {
    const err = new AccountApiError({
      status: 400,
      code: "validation_failed",
      errors: { Email: ["InvalidEmail"], password: ["PasswordRequiresUpper"] },
    });
    expect(formErrorsFor(err)).toEqual({
      fields: { email: ["errors.email.invalid"], password: ["errors.password.PasswordRequiresUpper"] },
      banner: "errors.validation_failed",
    });
    expect(formErrorsFor(new Error("boom"))).toEqual({ fields: {}, banner: "errors.unknown_error" });
  });
});

test("every screen string exists in both languages", () => {
  for (const section of ["register", "passwordHints", "checkEmail", "resend", "confirmEmail"]) {
    expect(Object.keys(pl[section]).sort()).toEqual(Object.keys(en[section]).sort());
  }
});
