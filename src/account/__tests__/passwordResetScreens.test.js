import { render, screen, fireEvent, act } from "@testing-library/react";
import i18next from "i18next";
import { I18nextProvider, initReactI18next } from "react-i18next";
import { BrowserRouter, MemoryRouter, Route, Routes } from "react-router-dom";
import { registerAccountTranslations } from "../i18n";
import en from "../i18n/en";
import pl from "../i18n/pl";
import ForgotPasswordScreen from "../screens/ForgotPasswordScreen";
import ForgotPasswordSentScreen from "../screens/ForgotPasswordSentScreen";
import ResetPasswordScreen from "../screens/ResetPasswordScreen";
import { ACCOUNT_PATHS, isEmailLinkPath } from "../routes";
import { formErrorsFor, rateLimitBanner } from "../screens/formErrors";
import { AccountApiError } from "../accountApi";

// RR-LW-04 — forgot-password (+ sent) and reset-password.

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

const response = (status, body, headers = {}) => ({
  ok: status >= 200 && status < 300,
  status,
  headers: { get: (name) => headers[name] ?? null },
  text: () => Promise.resolve(body === undefined ? "" : JSON.stringify(body)),
});
const problem = (status, code, errors, headers) => response(status, { status, code, title: "ignored", errors }, headers);

const input = (name) => document.querySelector(`input[name="${name}"]`);
const lastCall = () => {
  const [url, init] = global.fetch.mock.calls[global.fetch.mock.calls.length - 1];
  return { url, init, body: JSON.parse(init.body) };
};

describe("/account/forgot-password", () => {
  async function renderForgot(lng = "en") {
    const i18n = await makeI18n(lng);
    render(
      <I18nextProvider i18n={i18n}>
        <MemoryRouter initialEntries={[ACCOUNT_PATHS.forgotPassword]}>
          <Routes>
            <Route path={ACCOUNT_PATHS.forgotPassword} element={<ForgotPasswordScreen />} />
            <Route path={ACCOUNT_PATHS.forgotPasswordSent} element={<ForgotPasswordSentScreen />} />
          </Routes>
        </MemoryRouter>
      </I18nextProvider>
    );
  }

  const submit = (email, strings = en) => {
    fireEvent.change(input("email"), { target: { value: email } });
    fireEvent.click(screen.getByRole("button", { name: strings.forgotPassword.submit }));
  };

  test("posts {email} through accountApi and shows the sent page on 202", async () => {
    global.fetch = jest.fn(() => Promise.resolve(response(202)));
    await renderForgot();
    await act(async () => submit("  who@example.com "));

    expect(await screen.findByRole("heading", { name: en.forgotPasswordSent.title })).toBeInTheDocument();
    expect(screen.getByText(en.forgotPasswordSent.body)).toBeInTheDocument();
    const { url, init, body } = lastCall();
    expect(url).toBe(`https://${API}/account/forgot-password`);
    expect(init.method).toBe("POST");
    expect(init.credentials).toBe("include");
    expect(init.headers["X-CSRF"]).toBe("1");
    expect(body).toEqual({ email: "who@example.com" });
    expect(screen.getByRole("link", { name: en.forgotPasswordSent.logIn })).toHaveAttribute("href", "/login");
    expect(screen.getByRole("link", { name: en.forgotPasswordSent.again })).toHaveAttribute(
      "href",
      ACCOUNT_PATHS.forgotPassword
    );
  });

  test("a 429 shows the retry-after text and keeps the form", async () => {
    global.fetch = jest.fn(() => Promise.resolve(problem(429, "rate_limited", undefined, { "Retry-After": "42" })));
    await renderForgot();
    await act(async () => submit("who@example.com"));

    expect(await screen.findByText("Too many attempts. Please try again in 42 s.")).toBeInTheDocument();
    expect(input("email")).toHaveValue("who@example.com");
    expect(screen.getByRole("button", { name: en.forgotPassword.submit })).toBeEnabled();
  });

  test("a 429 retry-after is localized (pl, minutes)", async () => {
    global.fetch = jest.fn(() => Promise.resolve(problem(429, "rate_limited", undefined, { "Retry-After": "600" })));
    await renderForgot("pl");
    await act(async () => submit("kto@example.com", pl));
    expect(await screen.findByText("Zbyt wiele prób. Spróbuj ponownie za 10 min.")).toBeInTheDocument();
  });
});

describe("/account/reset-password", () => {
  /** BrowserRouter on the real jsdom URL, so the replaceState strip is observable on window.location. */
  async function renderReset(search, lng = "en") {
    window.history.pushState({ idx: 0 }, "", `${ACCOUNT_PATHS.resetPassword}${search}`);
    const i18n = await makeI18n(lng);
    render(
      <I18nextProvider i18n={i18n}>
        <BrowserRouter>
          <Routes>
            <Route path={ACCOUNT_PATHS.resetPassword} element={<ResetPasswordScreen />} />
            <Route path={ACCOUNT_PATHS.forgotPassword} element={<p>forgot screen</p>} />
          </Routes>
        </BrowserRouter>
      </I18nextProvider>
    );
  }

  const fill = ({ email = "who@example.com", password = "NewSecret1!", confirm = password } = {}) => {
    fireEvent.change(input("email"), { target: { value: email } });
    fireEvent.change(input("password"), { target: { value: password } });
    fireEvent.change(input("confirmPassword"), { target: { value: confirm } });
  };
  const submit = (strings = en) => fireEvent.click(screen.getByRole("button", { name: strings.resetPassword.submit }));

  test("strips code from the URL before any fetch, then posts {email, code, password}; 204 -> Log in", async () => {
    const order = [];
    jest.spyOn(window.history, "replaceState").mockImplementation(function (...args) {
      order.push(["replaceState", args[2]]);
      return History.prototype.replaceState.apply(this, args);
    });
    global.fetch = jest.fn(() => {
      order.push(["fetch", window.location.href]);
      return Promise.resolve(response(204));
    });

    await renderReset("?code=s3cr3t-c0de&keep=1#frag");

    // Stripped on mount, before the user could even submit.
    expect(window.location.search).toBe("?keep=1");
    expect(window.location.hash).toBe("#frag");
    expect(window.location.href).not.toMatch(/s3cr3t/);
    expect(global.fetch).not.toHaveBeenCalled();

    fill();
    await act(async () => submit());

    expect(await screen.findByRole("heading", { name: en.resetPassword.doneTitle })).toBeInTheDocument();
    expect(order[0]).toEqual(["replaceState", `${ACCOUNT_PATHS.resetPassword}?keep=1#frag`]);
    expect(order[1][0]).toBe("fetch");
    expect(order[1][1]).not.toMatch(/s3cr3t/);
    expect(global.fetch).toHaveBeenCalledTimes(1);
    const { url, init, body } = lastCall();
    expect(url).toBe(`https://${API}/account/reset-password`);
    expect(init.headers["X-CSRF"]).toBe("1");
    expect(body).toEqual({ email: "who@example.com", code: "s3cr3t-c0de", password: "NewSecret1!" });
    expect(screen.getByRole("link", { name: en.resetPassword.logIn })).toHaveAttribute("href", "/login");
  });

  test("invalid_or_expired_link shows a CTA to request a new link", async () => {
    global.fetch = jest.fn(() => Promise.resolve(problem(400, "invalid_or_expired_link")));
    await renderReset("?code=used");
    fill();
    await act(async () => submit());

    expect(await screen.findByText(en.errors.invalid_or_expired_link)).toBeInTheDocument();
    const cta = screen.getByRole("link", { name: en.resetPassword.requestNew });
    expect(cta).toHaveAttribute("href", ACCOUNT_PATHS.forgotPassword);
    expect(input("password")).toBeNull();
  });

  test("a link without a code is invalid at once and sends nothing", async () => {
    global.fetch = jest.fn();
    await renderReset("");
    expect(screen.getByText(en.errors.invalid_or_expired_link)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: en.resetPassword.requestNew })).toBeInTheDocument();
    expect(global.fetch).not.toHaveBeenCalled();
  });

  test.each([
    ["en", en],
    ["pl", pl],
  ])("password policy codes map to field messages (%s)", async (lng, strings) => {
    global.fetch = jest.fn(() =>
      Promise.resolve(
        problem(400, "validation_failed", { password: ["PasswordRequiresDigit", "PasswordRequiresUpper"] })
      )
    );
    await renderReset("?code=c0de", lng);
    fill({ password: "weakpass!" });
    await act(async () => submit(strings));

    const expected = `${strings.errors.password.PasswordRequiresDigit} ${strings.errors.password.PasswordRequiresUpper}`;
    const message = await screen.findByText(expected);
    const field = input("password");
    expect(field).toHaveAttribute("aria-invalid", "true");
    expect(field.getAttribute("aria-describedby")).toBe(message.id);
    expect(screen.getByText(strings.errors.validation_failed)).toBeInTheDocument();
    expect(screen.queryByText(/PasswordRequires/)).not.toBeInTheDocument();
    // The form stays usable with the same in-memory code.
    expect(screen.getByRole("button", { name: strings.resetPassword.submit })).toBeEnabled();
  });

  test("mismatched passwords are caught client-side and nothing is sent", async () => {
    global.fetch = jest.fn();
    await renderReset("?code=c0de");
    fill({ password: "NewSecret1!", confirm: "NewSecret2!" });
    await act(async () => submit());

    expect(screen.getByText(en.resetPassword.mismatch)).toBeInTheDocument();
    expect(input("confirmPassword")).toHaveAttribute("aria-invalid", "true");
    expect(global.fetch).not.toHaveBeenCalled();
  });

  test("a 429 shows the retry-after text and the code survives for a retry", async () => {
    global.fetch = jest
      .fn()
      .mockImplementationOnce(() => Promise.resolve(problem(429, "rate_limited", undefined, { "Retry-After": "30" })))
      .mockImplementationOnce(() => Promise.resolve(response(204)));
    await renderReset("?code=c0de");
    fill();
    await act(async () => submit());

    expect(await screen.findByText("Too many attempts. Please try again in 30 s.")).toBeInTheDocument();
    await act(async () => submit());
    expect(await screen.findByRole("heading", { name: en.resetPassword.doneTitle })).toBeInTheDocument();
    expect(lastCall().body.code).toBe("c0de");
  });

  test("the reset route is an email-link route (analytics suppressed); forgot is not", () => {
    expect(isEmailLinkPath(ACCOUNT_PATHS.resetPassword)).toBe(true);
    expect(isEmailLinkPath(`${ACCOUNT_PATHS.resetPassword}/`)).toBe(true);
    expect(isEmailLinkPath(ACCOUNT_PATHS.forgotPassword)).toBe(false);
  });
});

describe("rate-limit banner", () => {
  test("seconds below two minutes, rounded-up minutes beyond, plain message without Retry-After", () => {
    expect(rateLimitBanner(1)).toEqual({ banner: "errors.rate_limited_retry_seconds", bannerValues: { seconds: 1 } });
    expect(rateLimitBanner(119)).toEqual({ banner: "errors.rate_limited_retry_seconds", bannerValues: { seconds: 119 } });
    expect(rateLimitBanner(121)).toEqual({ banner: "errors.rate_limited_retry_minutes", bannerValues: { minutes: 3 } });
    expect(rateLimitBanner(null)).toEqual({ banner: "errors.rate_limited" });
    expect(rateLimitBanner(0)).toEqual({ banner: "errors.rate_limited" });
  });

  test("formErrorsFor uses it for any 429", () => {
    const err = new AccountApiError({ status: 429, code: "rate_limited", retryAfter: 5 });
    expect(formErrorsFor(err)).toEqual({
      fields: {},
      banner: "errors.rate_limited_retry_seconds",
      bannerValues: { seconds: 5 },
    });
  });
});

test("every screen string exists in both languages", () => {
  for (const section of ["forgotPassword", "forgotPasswordSent", "resetPassword"]) {
    expect(Object.keys(pl[section]).sort()).toEqual(Object.keys(en[section]).sort());
  }
});
