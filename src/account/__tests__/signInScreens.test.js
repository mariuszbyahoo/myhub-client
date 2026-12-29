import { render, screen, fireEvent, act } from "@testing-library/react";
import i18next from "i18next";
import { I18nextProvider, initReactI18next } from "react-i18next";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { registerAccountTranslations } from "../i18n";
import en from "../i18n/en";
import pl from "../i18n/pl";
import LoginScreen from "../screens/LoginScreen";
import TwoFactorScreen from "../screens/TwoFactorScreen";
import RecoveryCodeScreen from "../screens/RecoveryCodeScreen";
import { AccountLoginProvider, DEFAULT_RETURN_PATH, safeReturnPath } from "../AccountLoginContext";
import { normalizeCode, normalizeRecoveryCode, signInUrl } from "../screens/signInFlow";
import { ACCOUNT_PATHS, isAccountPath, isEmailLinkPath } from "../routes";

// RR-LW-02 — /account/login, /account/login/2fa, /account/login/recovery.

const mockAssign = jest.fn();
jest.mock("../followNext", () => {
  const actual = jest.requireActual("../followNext");
  return { ...actual, followNext: (next, opts = {}) => actual.followNext(next, { ...opts, assign: mockAssign }) };
});

const API = "api.example.com";
const API_ORIGIN = `https://${API}`;
const NEXT = `${API_ORIGIN}/auth/authorize?client_id=c&state=s%7C1`;
const CHALLENGE = "Q2hhbGxlbmdlLXBheWxvYWQ";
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
  mockAssign.mockReset();
  jest.restoreAllMocks();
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
const replies = (...list) => {
  const queue = [...list];
  return jest.fn(() => Promise.resolve(queue.length > 1 ? queue.shift() : queue[0]));
};

const input = (name) => document.querySelector(`input[name="${name}"]`);
const call = (i) => {
  const [url, init] = global.fetch.mock.calls[i];
  return { url, init, body: JSON.parse(init.body) };
};
const lastCall = () => call(global.fetch.mock.calls.length - 1);

/** Shows the current location so tests can assert on navigation. */
const Where = () => {
  const loc = useLocation();
  return <output data-testid="where">{`${loc.pathname}${loc.search}`}</output>;
};

async function renderAt(entry, { lng = "en", startLogin = jest.fn() } = {}) {
  const i18n = await makeI18n(lng);
  render(
    <I18nextProvider i18n={i18n}>
      <AccountLoginProvider startLogin={startLogin}>
        <MemoryRouter initialEntries={[entry]}>
          <Routes>
            <Route path={ACCOUNT_PATHS.signIn} element={<LoginScreen />} />
            <Route path={ACCOUNT_PATHS.signInTwoFactor} element={<TwoFactorScreen />} />
            <Route path={ACCOUNT_PATHS.signInRecovery} element={<RecoveryCodeScreen />} />
            <Route path={ACCOUNT_PATHS.resendConfirmation} element={<p>resend screen</p>} />
          </Routes>
          <Where />
        </MemoryRouter>
      </AccountLoginProvider>
    </I18nextProvider>
  );
  return { startLogin };
}

const where = () => screen.getByTestId("where").textContent;

const fillLogin = ({ email = " who@example.com ", password = "Secret1!", rememberMe = false } = {}) => {
  fireEvent.change(input("email"), { target: { value: email } });
  fireEvent.change(input("password"), { target: { value: password } });
  if (rememberMe) fireEvent.click(input("rememberMe"));
};
const submitLogin = (strings = en) => fireEvent.click(screen.getByRole("button", { name: strings.login.submit }));

const loginWithChallenge = `${ACCOUNT_PATHS.signIn}?login_challenge=${CHALLENGE}`;

describe("/account/login", () => {
  test("posts {email, password, rememberMe, loginChallenge} with the account headers", async () => {
    global.fetch = replies(response(200, { status: "signed_in", next: NEXT }));
    await renderAt(loginWithChallenge);
    await act(async () => {
      fillLogin({ rememberMe: true });
      submitLogin();
    });

    const { url, init, body } = lastCall();
    expect(url).toBe(`${API_ORIGIN}/account/login`);
    expect(init.method).toBe("POST");
    expect(init.credentials).toBe("include");
    expect(init.headers["X-CSRF"]).toBe("1");
    expect(init.headers["Content-Type"]).toBe("application/json");
    expect(body).toEqual({ email: "who@example.com", password: "Secret1!", rememberMe: true, loginChallenge: CHALLENGE });
  });

  test("without login_challenge the field is omitted", async () => {
    global.fetch = replies(response(200, { status: "signed_in", next: null }));
    await renderAt(ACCOUNT_PATHS.signIn);
    await act(async () => {
      fillLogin();
      submitLogin();
    });
    expect(lastCall().body).toEqual({ email: "who@example.com", password: "Secret1!", rememberMe: false });
  });

  test("signed_in + next on the API origin -> location.assign(next), login() not called", async () => {
    global.fetch = replies(response(200, { status: "signed_in", next: NEXT }));
    const { startLogin } = await renderAt(loginWithChallenge);
    await act(async () => {
      fillLogin();
      submitLogin();
    });
    expect(mockAssign).toHaveBeenCalledWith(NEXT);
    expect(startLogin).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: en.login.redirecting })).toBeDisabled();
  });

  test.each([
    ["another origin", "https://evil.example/auth/authorize?x=1"],
    ["a sibling subdomain", "https://evil.example.com/auth/authorize"],
    ["http instead of https", `http://${API}/auth/authorize`],
    ["a javascript: URL", "javascript:alert(1)"],
    ["a relative URL", "/auth/authorize?x=1"],
  ])("a foreign-origin next (%s) is refused and login(returnPath) runs instead", async (_name, next) => {
    global.fetch = replies(response(200, { status: "signed_in", next }));
    const { startLogin } = await renderAt(loginWithChallenge);
    await act(async () => {
      fillLogin();
      submitLogin();
    });
    expect(mockAssign).not.toHaveBeenCalled();
    expect(startLogin).toHaveBeenCalledWith(DEFAULT_RETURN_PATH);
  });

  test("signed_in without next -> login(returnPath) with the returnPath from the query", async () => {
    global.fetch = replies(response(200, { status: "signed_in", next: null }));
    const { startLogin } = await renderAt(`${ACCOUNT_PATHS.signIn}?returnPath=/films/abc-1`);
    await act(async () => {
      fillLogin();
      submitLogin();
    });
    expect(startLogin).toHaveBeenCalledWith("/films/abc-1");
    expect(mockAssign).not.toHaveBeenCalled();
  });

  test("an unsafe returnPath falls back to /library", async () => {
    global.fetch = replies(response(200, { status: "signed_in", next: null }));
    const { startLogin } = await renderAt(`${ACCOUNT_PATHS.signIn}?returnPath=${encodeURIComponent("//evil.example")}`);
    await act(async () => {
      fillLogin();
      submitLogin();
    });
    expect(startLogin).toHaveBeenCalledWith("/library");
  });

  test("invalid_credentials shows one generic message, no field errors, clears the password", async () => {
    global.fetch = replies(problem(401, "invalid_credentials", { email: ["InvalidEmail"], password: ["PasswordTooShort"] }));
    await renderAt(loginWithChallenge);
    await act(async () => {
      fillLogin();
      submitLogin();
    });

    const alerts = screen.getAllByRole("alert");
    expect(alerts).toHaveLength(1);
    expect(alerts[0]).toHaveTextContent(en.errors.invalid_credentials);
    expect(screen.queryByText(en.errors.email.invalid)).not.toBeInTheDocument();
    expect(screen.queryByText(en.errors.password.PasswordTooShort)).not.toBeInTheDocument();
    expect(input("password")).toHaveValue("");
    expect(input("email")).toHaveValue("who@example.com");
    expect(screen.getByRole("button", { name: en.login.submit })).toBeEnabled();
  });

  test("email_not_confirmed shows a resend-confirmation CTA", async () => {
    global.fetch = replies(problem(403, "email_not_confirmed"));
    await renderAt(ACCOUNT_PATHS.signIn);
    await act(async () => {
      fillLogin();
      submitLogin();
    });
    expect(screen.getByRole("alert")).toHaveTextContent(en.errors.email_not_confirmed);
    const cta = screen.getByRole("link", { name: en.login.resendConfirmation });
    expect(cta).toHaveAttribute("href", ACCOUNT_PATHS.resendConfirmation);
    await act(async () => fireEvent.click(cta));
    expect(where()).toBe(ACCOUNT_PATHS.resendConfirmation);
  });

  test("login_challenge_invalid restarts login(returnPath)", async () => {
    global.fetch = replies(problem(400, "login_challenge_invalid"));
    const { startLogin } = await renderAt(`${loginWithChallenge}&returnPath=/library/x`);
    await act(async () => {
      fillLogin();
      submitLogin();
    });
    expect(startLogin).toHaveBeenCalledWith("/library/x");
    expect(screen.getByRole("alert")).toHaveTextContent(en.errors.login_challenge_invalid);
  });

  test("a 429 shows the retry-after text and keeps the form", async () => {
    global.fetch = replies(problem(429, "rate_limited", undefined, { "Retry-After": "30" }));
    await renderAt(ACCOUNT_PATHS.signIn);
    await act(async () => {
      fillLogin();
      submitLogin();
    });
    expect(screen.getByRole("alert")).toHaveTextContent("Too many attempts. Please try again in 30 s.");
    expect(input("email")).toHaveValue("who@example.com");
    expect(screen.getByRole("button", { name: en.login.submit })).toBeEnabled();
  });

  test("a 429 without Retry-After is the plain rate-limit message (pl)", async () => {
    global.fetch = replies(problem(429, "rate_limited"));
    await renderAt(ACCOUNT_PATHS.signIn, { lng: "pl" });
    await act(async () => {
      fillLogin();
      submitLogin(pl);
    });
    expect(screen.getByRole("alert")).toHaveTextContent(pl.errors.rate_limited);
  });

  test("a network failure shows the network message", async () => {
    global.fetch = jest.fn(() => Promise.reject(new TypeError("Failed to fetch")));
    await renderAt(ACCOUNT_PATHS.signIn);
    await act(async () => {
      fillLogin();
      submitLogin();
    });
    expect(screen.getByRole("alert")).toHaveTextContent(en.errors.network_error);
  });

  test("links to forgot-password and to register (keeping the challenge)", async () => {
    await renderAt(loginWithChallenge);
    expect(screen.getByRole("link", { name: en.login.forgotPassword })).toHaveAttribute(
      "href",
      ACCOUNT_PATHS.forgotPassword
    );
    expect(screen.getByRole("link", { name: en.login.register })).toHaveAttribute(
      "href",
      `${ACCOUNT_PATHS.register}?login_challenge=${CHALLENGE}`
    );
  });
});

describe("two_factor_required -> /account/login/2fa", () => {
  async function toTwoFactor({ entry = `${loginWithChallenge}&returnPath=/films`, rememberMe = true, then = [] } = {}) {
    global.fetch = replies(response(200, { status: "two_factor_required" }), ...then);
    const ctx = await renderAt(entry);
    await act(async () => {
      fillLogin({ rememberMe });
      submitLogin();
    });
    return ctx;
  }
  const typeCode = (code) => fireEvent.change(input("code"), { target: { value: code } });
  const submit2fa = () => fireEvent.click(screen.getByRole("button", { name: en.twoFactor.submit }));

  test("navigates to the 2FA screen with the challenge in router state only (URL and storage stay clean)", async () => {
    const setItem = jest.spyOn(Storage.prototype, "setItem");
    await toTwoFactor();
    expect(screen.getByRole("heading", { name: en.twoFactor.title })).toBeInTheDocument();
    expect(where()).toBe(ACCOUNT_PATHS.signInTwoFactor);
    for (const [, value] of setItem.mock.calls) expect(String(value)).not.toContain(CHALLENGE);
    expect(document.cookie).not.toContain(CHALLENGE);
  });

  test("posts {code, rememberMe, rememberBrowser, loginChallenge}; the code is normalized", async () => {
    await toTwoFactor({ then: [response(200, { status: "signed_in", next: NEXT })] });
    await act(async () => {
      typeCode(" 123 456 ");
      fireEvent.click(input("rememberBrowser"));
      submit2fa();
    });
    const { url, init, body } = lastCall();
    expect(url).toBe(`${API_ORIGIN}/account/login/2fa`);
    expect(init.headers["X-CSRF"]).toBe("1");
    expect(init.credentials).toBe("include");
    expect(body).toEqual({ code: "123456", rememberMe: true, rememberBrowser: true, loginChallenge: CHALLENGE });
    expect(mockAssign).toHaveBeenCalledWith(NEXT);
  });

  test("the 2FA screen keeps the challenge across a wrong code", async () => {
    await toTwoFactor({
      then: [problem(401, "invalid_two_factor_code"), response(200, { status: "signed_in", next: NEXT })],
    });
    await act(async () => {
      typeCode("000000");
      submit2fa();
    });
    expect(screen.getByRole("alert")).toHaveTextContent(en.errors.invalid_two_factor_code);
    expect(input("code")).toHaveValue("");
    await act(async () => {
      typeCode("654321");
      submit2fa();
    });
    expect(lastCall().body).toEqual({ code: "654321", rememberMe: true, rememberBrowser: false, loginChallenge: CHALLENGE });
  });

  test("signed_in without next -> login(returnPath)", async () => {
    const { startLogin } = await toTwoFactor({ then: [response(200, { status: "signed_in", next: null })] });
    await act(async () => {
      typeCode("123456");
      submit2fa();
    });
    expect(startLogin).toHaveBeenCalledWith("/films");
  });

  test("a foreign-origin next from the 2FA step is refused", async () => {
    const { startLogin } = await toTwoFactor({
      then: [response(200, { status: "signed_in", next: "https://evil.example/auth/authorize" })],
    });
    await act(async () => {
      typeCode("123456");
      submit2fa();
    });
    expect(mockAssign).not.toHaveBeenCalled();
    expect(startLogin).toHaveBeenCalledWith("/films");
  });

  test("two_factor_session_expired -> back to login with the same challenge and a notice", async () => {
    await toTwoFactor({
      then: [problem(401, "two_factor_session_expired"), response(200, { status: "signed_in", next: NEXT })],
    });
    await act(async () => {
      typeCode("123456");
      submit2fa();
    });
    expect(where()).toBe(`${ACCOUNT_PATHS.signIn}?login_challenge=${CHALLENGE}&returnPath=%2Ffilms`);
    expect(screen.getByRole("heading", { name: en.login.title })).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent(en.errors.two_factor_session_expired);

    await act(async () => {
      fillLogin();
      submitLogin();
    });
    expect(lastCall().body.loginChallenge).toBe(CHALLENGE);
  });

  test("a 429 on the 2FA step shows the retry-after text", async () => {
    await toTwoFactor({ then: [problem(429, "rate_limited", undefined, { "Retry-After": "300" })] });
    await act(async () => {
      typeCode("123456");
      submit2fa();
    });
    expect(screen.getByRole("alert")).toHaveTextContent("Too many attempts. Please try again in 5 min.");
    expect(where()).toBe(ACCOUNT_PATHS.signInTwoFactor);
  });

  test("the submit button stays disabled until a code is typed", async () => {
    await toTwoFactor();
    expect(screen.getByRole("button", { name: en.twoFactor.submit })).toBeDisabled();
    typeCode("1");
    expect(screen.getByRole("button", { name: en.twoFactor.submit })).toBeEnabled();
  });

  test("the recovery-code link carries the router state; posts {recoveryCode, loginChallenge}", async () => {
    await toTwoFactor({ then: [response(200, { status: "signed_in", next: NEXT })] });
    await act(async () => fireEvent.click(screen.getByRole("link", { name: en.twoFactor.useRecoveryCode })));
    expect(where()).toBe(ACCOUNT_PATHS.signInRecovery);
    expect(screen.getByRole("heading", { name: en.recoveryCode.title })).toBeInTheDocument();

    await act(async () => {
      fireEvent.change(input("recoveryCode"), { target: { value: " abcde-12345 " } });
      fireEvent.click(screen.getByRole("button", { name: en.recoveryCode.submit }));
    });
    const { url, init, body } = lastCall();
    expect(url).toBe(`${API_ORIGIN}/account/login/recovery`);
    expect(init.headers["X-CSRF"]).toBe("1");
    expect(body).toEqual({ recoveryCode: "abcde-12345", loginChallenge: CHALLENGE });
    expect(mockAssign).toHaveBeenCalledWith(NEXT);
  });

  test("recovery: invalid_recovery_code shows a message; two_factor_session_expired goes back to login", async () => {
    await toTwoFactor({ then: [problem(401, "invalid_recovery_code"), problem(401, "two_factor_session_expired")] });
    await act(async () => fireEvent.click(screen.getByRole("link", { name: en.twoFactor.useRecoveryCode })));
    const send = (v) => {
      fireEvent.change(input("recoveryCode"), { target: { value: v } });
      fireEvent.click(screen.getByRole("button", { name: en.recoveryCode.submit }));
    };
    await act(async () => send("bad-code"));
    expect(screen.getByRole("alert")).toHaveTextContent(en.errors.invalid_recovery_code);
    await act(async () => send("other-code"));
    expect(where()).toBe(`${ACCOUNT_PATHS.signIn}?login_challenge=${CHALLENGE}&returnPath=%2Ffilms`);
    expect(screen.getByRole("alert")).toHaveTextContent(en.errors.two_factor_session_expired);
  });

  test("recovery: a 429 shows the retry-after text", async () => {
    await toTwoFactor({ then: [problem(429, "rate_limited", undefined, { "Retry-After": "10" })] });
    await act(async () => fireEvent.click(screen.getByRole("link", { name: en.twoFactor.useRecoveryCode })));
    await act(async () => {
      fireEvent.change(input("recoveryCode"), { target: { value: "abcde-12345" } });
      fireEvent.click(screen.getByRole("button", { name: en.recoveryCode.submit }));
    });
    expect(screen.getByRole("alert")).toHaveTextContent("Too many attempts. Please try again in 10 s.");
  });
});

describe("opened without the password step", () => {
  test.each([ACCOUNT_PATHS.signInTwoFactor, ACCOUNT_PATHS.signInRecovery])("%s redirects to /account/login", async (path) => {
    global.fetch = jest.fn();
    await renderAt(path);
    expect(where()).toBe(ACCOUNT_PATHS.signIn);
    expect(screen.getByRole("heading", { name: en.login.title })).toBeInTheDocument();
    expect(global.fetch).not.toHaveBeenCalled();
  });
});

describe("helpers", () => {
  test.each([
    ["/library", "/library"],
    ["/films/abc-1", "/films/abc-1"],
    ["//evil.example", DEFAULT_RETURN_PATH],
    ["https://evil.example", DEFAULT_RETURN_PATH],
    ["/a?b=c", DEFAULT_RETURN_PATH],
    ["/a\\b", DEFAULT_RETURN_PATH],
    ["library", DEFAULT_RETURN_PATH],
    [null, DEFAULT_RETURN_PATH],
    [undefined, DEFAULT_RETURN_PATH],
  ])("safeReturnPath(%p) -> %p", (raw, expected) => {
    expect(safeReturnPath(raw)).toBe(expected);
  });

  test("signInUrl keeps the challenge and a non-default returnPath", () => {
    expect(signInUrl()).toBe(ACCOUNT_PATHS.signIn);
    expect(signInUrl({ loginChallenge: "a+b/c", returnPath: "/library" })).toBe(
      `${ACCOUNT_PATHS.signIn}?login_challenge=a%2Bb%2Fc`
    );
    expect(signInUrl({ returnPath: "/films" })).toBe(`${ACCOUNT_PATHS.signIn}?returnPath=%2Ffilms`);
  });

  test("normalizeCode strips spaces and hyphens; normalizeRecoveryCode keeps hyphens", () => {
    expect(normalizeCode(" 123-456 ")).toBe("123456");
    expect(normalizeRecoveryCode(" abcde-12345 ")).toBe("abcde-12345");
  });

  test("sign-in routes use the account chrome and are not email-link routes", () => {
    for (const p of [ACCOUNT_PATHS.signIn, ACCOUNT_PATHS.signInTwoFactor, ACCOUNT_PATHS.signInRecovery]) {
      expect(isAccountPath(p)).toBe(true);
      expect(isEmailLinkPath(p)).toBe(false);
    }
  });

  test("without an AccountLoginProvider, login falls back to the /login PKCE entry", async () => {
    // Exercised through the context default: render LoginScreen with no provider.
    const assignSpy = jest.fn();
    const { location } = window;
    delete window.location;
    window.location = { ...location, assign: assignSpy };
    try {
      global.fetch = replies(response(200, { status: "signed_in", next: null }));
      const i18n = await makeI18n();
      render(
        <I18nextProvider i18n={i18n}>
          <MemoryRouter initialEntries={[ACCOUNT_PATHS.signIn]}>
            <Routes>
              <Route path={ACCOUNT_PATHS.signIn} element={<LoginScreen />} />
            </Routes>
          </MemoryRouter>
        </I18nextProvider>
      );
      await act(async () => {
        fillLogin();
        submitLogin();
      });
      expect(assignSpy).toHaveBeenCalledWith(ACCOUNT_PATHS.login);
    } finally {
      window.location = location;
    }
  });
});
