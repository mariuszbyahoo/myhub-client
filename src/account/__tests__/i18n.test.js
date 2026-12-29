import i18next from "i18next";
import en from "../i18n/en";
import pl from "../i18n/pl";
import { ACCOUNT_NS, registerAccountTranslations } from "../i18n";
import {
  ERROR_CODE_KEYS,
  PASSWORD_ERROR_KEYS,
  UNKNOWN_PASSWORD_ERROR_KEY,
  errorKeyFor,
  fieldErrorKeysFor,
  passwordErrorKeyFor,
} from "../errorCodes";

function flatten(obj, prefix = "") {
  return Object.entries(obj).flatMap(([k, v]) =>
    v && typeof v === "object" ? flatten(v, `${prefix}${k}.`) : [[`${prefix}${k}`, v]]
  );
}

const enKeys = flatten(en).map(([k]) => k).sort();
const plKeys = flatten(pl).map(([k]) => k).sort();

describe("account i18n", () => {
  test("en and pl have exactly the same keys", () => {
    expect(plKeys).toEqual(enKeys);
  });

  test("no empty strings", () => {
    for (const [key, value] of [...flatten(en), ...flatten(pl)]) {
      expect(typeof value).toBe("string");
      expect(value.trim()).not.toBe("");
      expect(key).toBeTruthy();
    }
  });

  test("every mapped error key exists", () => {
    const all = [...Object.values(ERROR_CODE_KEYS), ...Object.values(PASSWORD_ERROR_KEYS), UNKNOWN_PASSWORD_ERROR_KEY];
    for (const key of all) expect(enKeys).toContain(key);
  });

  test("the RR-API-11 catalogue is fully mapped", () => {
    const catalogue = [
      "invalid_credentials",
      "email_not_confirmed",
      "invalid_two_factor_code",
      "two_factor_session_expired",
      "invalid_recovery_code",
      "validation_failed",
      "disposable_email",
      "invalid_or_expired_link",
      "login_challenge_invalid",
      "csrf_failed",
      "rate_limited",
      "incorrect_password",
      "two_factor_not_enabled",
      "email_unchanged",
    ];
    for (const code of catalogue) expect(errorKeyFor(code)).toBe(`errors.${code}`);
  });

  test("unknown codes map to the generic message", () => {
    expect(errorKeyFor("something_new")).toBe("errors.unknown_error");
    expect(errorKeyFor("constructor")).toBe("errors.unknown_error");
    expect(errorKeyFor(undefined)).toBe("errors.unknown_error");
    expect(errorKeyFor({ code: "csrf_failed" })).toBe("errors.csrf_failed");
    expect(passwordErrorKeyFor("PasswordNew")).toBe(UNKNOWN_PASSWORD_ERROR_KEY);
  });

  test("field errors map password codes through the Identity map", () => {
    expect(fieldErrorKeysFor({ errors: { password: ["PasswordTooShort"], email: ["disposable_email"] } })).toEqual({
      password: ["errors.password.PasswordTooShort"],
      email: ["errors.disposable_email"],
    });
  });

  test("registerAccountTranslations makes the strings resolvable in both languages", async () => {
    const i18n = i18next.createInstance();
    await i18n.init({ lng: "en", fallbackLng: "en", resources: { en: { translation: {} }, pl: { translation: {} } } });
    registerAccountTranslations(i18n);
    expect(i18n.t("errors.invalid_credentials", { ns: ACCOUNT_NS })).toBe(en.errors.invalid_credentials);
    await i18n.changeLanguage("pl");
    expect(i18n.t("errors.invalid_credentials", { ns: ACCOUNT_NS })).toBe(pl.errors.invalid_credentials);
  });
});
