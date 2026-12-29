import { render, screen, fireEvent, waitFor } from "@testing-library/react";

// The web-analytics admin editor (KAN-63). Four properties are load-bearing:
//   1. INERT BY DEFAULT — a fresh instance reads Off and shows nothing to configure.
//   2. The mode is compared against the enum NAME. An ordinal must read as Off, never as Umami
//      (KAN-43 shipped exactly this bug and it silently killed the cooling-off toggle).
//   3. A malformed host or website id never reaches the server; the complaint lands on the FIELD.
//   4. A server refusal carrying `code` becomes that field's copy, not the generic request-failed text.
jest.mock("../adminApi", () => ({
  __esModule: true,
  default: { getSettings: jest.fn(), updateSettings: jest.fn() },
}));
jest.mock("react-i18next", () => ({ useTranslation: () => ({ t: (k) => k }) }));

import adminApi from "../adminApi";
import WebAnalyticsSection from "./WebAnalyticsSection";
import {
  WEB_ANALYTICS_MODE,
  WEB_ANALYTICS_SAVE_ERRORS,
  isSavable,
  isValidHost,
  isValidWebsiteId,
  normalizeMode,
  validateHost,
  validateWebsiteId,
  webAnalyticsSaveError,
} from "../../Config/webAnalytics";

const GUID = "0b1f2c3d-4e5f-6a7b-8c9d-0e1f2a3b4c5d";

// A realistic full settings model: the section read-modify-writes, so the unrelated fields here are
// what proves it does not reset every other setting on the instance.
const SETTINGS = {
  calendlyEnabled: false,
  commentsEnabled: true,
  coolingOffMode: "None",
  coolingOffDays: 14,
  webAnalyticsMode: "None",
  webAnalyticsHost: null,
  webAnalyticsWebsiteId: null,
  webAnalyticsRequiresConsent: null,
};

const renderWith = async (overrides = {}) => {
  adminApi.getSettings.mockResolvedValue({ ...SETTINGS, ...overrides });
  const view = render(<WebAnalyticsSection />);
  await screen.findByLabelText("Mode"); // the first settings read has landed
  return view;
};

const modeSelect = () => screen.getByLabelText("Mode");
const hostField = () => screen.getByLabelText("Umami host");
const idField = () => screen.getByLabelText("Website ID");
const saveButton = () => screen.getByRole("button", { name: "Save" });
const chooseUmami = () => fireEvent.change(modeSelect(), { target: { value: "Umami" } });

// The INLINE error, read through the field's own aria-describedby. Scoped rather than a bare
// getByText because the same copy also reaches the toast — and "which field is it attached to" is
// exactly the property these tests exist to pin.
const helperTextOf = (field) => {
  const id = field.getAttribute("aria-describedby");
  return (id && document.getElementById(id)?.textContent) || "";
};

beforeEach(() => jest.clearAllMocks());

// ── the enum contract (pure) ───────────────────────────────────────────────────────────────────────
// KAN-43 REGRESSION GUARD. The backend serialises WebAnalyticsMode by NAME; comparing against an
// ordinal matches nothing, so a live Umami instance would render as Off and the admin would "fix" it
// by saving Off over a working config.
describe("mode is compared against the NAME, never an ordinal", () => {
  test("the names are strings, and none of them is numeric", () => {
    for (const value of Object.values(WEB_ANALYTICS_MODE)) {
      expect(typeof value).toBe("string");
      expect(Number.isFinite(Number(value))).toBe(false);
    }
    expect(WEB_ANALYTICS_MODE.None).toBe("None");
    expect(WEB_ANALYTICS_MODE.Umami).toBe("Umami");
  });

  test("a NAME is accepted", () => {
    expect(normalizeMode("Umami")).toBe(WEB_ANALYTICS_MODE.Umami);
    expect(normalizeMode("None")).toBe(WEB_ANALYTICS_MODE.None);
  });

  test("an ORDINAL is not — 1 must fall back to Off, not resolve to Umami", () => {
    expect(normalizeMode(1)).toBe(WEB_ANALYTICS_MODE.None);
    expect(normalizeMode(1)).not.toBe(WEB_ANALYTICS_MODE.Umami);
    expect(normalizeMode(0)).toBe(WEB_ANALYTICS_MODE.None);
    // The ordinal-as-string spelling is no better a match than the number.
    expect(normalizeMode("1")).toBe(WEB_ANALYTICS_MODE.None);
  });

  test("garbage and absence also fall back to Off (the safe direction: no script)", () => {
    for (const raw of [null, undefined, "", "umami", "Plausible", {}, []]) {
      expect(normalizeMode(raw)).toBe(WEB_ANALYTICS_MODE.None);
    }
  });

  test("an ordinal from the server renders as Off, with nothing to configure", async () => {
    // The exact shape a backend that lost its [JsonConverter] would send for a LIVE Umami instance.
    await renderWith({ webAnalyticsMode: 1, webAnalyticsHost: "stats.example.com", webAnalyticsWebsiteId: GUID });
    expect(modeSelect()).toHaveValue("None");
    expect(screen.queryByLabelText("Umami host")).not.toBeInTheDocument();
  });
});

// ── host validation (pure) ─────────────────────────────────────────────────────────────────────────
// Mirrors WebAnalyticsPolicy.BareHostname. The rejections are a side effect of the shape, not a list
// of special cases, so this pins the cases an operator actually pastes.
describe("host must be a bare hostname", () => {
  test("accepts plain hosts, including a single label for a dev instance", () => {
    for (const host of ["stats.example.com", "umami.local", "localhost", "a", "my-stats.example.co.uk"]) {
      expect(isValidHost(host)).toBe(true);
    }
  });

  test("rejects a pasted URL, a path, a port, credentials and whitespace", () => {
    for (const host of [
      "https://stats.example.com",
      "stats.example.com/script.js",
      "stats.example.com:3000",
      "user@stats.example.com",
      "stats.example.com?x=1",
      "stats.example.com#f",
      " stats.example.com",
      "stats.example.com ",
      "stats example.com",
      "stats.example.com.", // legal FQDN, but a second spelling of the same host
      "-stats.example.com",
      "stats..example.com",
      "",
      "   ",
    ]) {
      expect(isValidHost(host)).toBe(false);
    }
  });

  test("rejects a non-string rather than throwing", () => {
    for (const host of [null, undefined, 42, {}]) expect(isValidHost(host)).toBe(false);
  });

  test("the field complains only about a value that is actually wrong", () => {
    // Blank in Umami is INCOMPLETE, not wrong — it blocks the save without being painted red.
    expect(validateHost(WEB_ANALYTICS_MODE.Umami, "")).toBeNull();
    expect(validateHost(WEB_ANALYTICS_MODE.Umami, "stats.example.com")).toBeNull();
    expect(validateHost(WEB_ANALYTICS_MODE.Umami, "https://stats.example.com")).toMatch(/bare hostname/i);
    // Off never complains: the value configures nothing in that mode.
    expect(validateHost(WEB_ANALYTICS_MODE.None, "https://nonsense")).toBeNull();
  });
});

// ── website id validation (pure) ───────────────────────────────────────────────────────────────────
describe("website id must be a canonical UUID", () => {
  test("accepts the hyphenated form in either case", () => {
    expect(isValidWebsiteId(GUID)).toBe(true);
    expect(isValidWebsiteId(GUID.toUpperCase())).toBe(true);
  });

  test("rejects the spellings Umami will not match", () => {
    for (const id of [
      GUID.replace(/-/g, ""),      // "N" form
      `{${GUID}}`,                  // braced
      `(${GUID})`,                  // parenthesised
      GUID.slice(0, -1),            // too short
      `${GUID}0`,                   // too long
      ` ${GUID}`,
      "not-a-guid",
      "",
    ]) {
      expect(isValidWebsiteId(id)).toBe(false);
    }
  });

  test("the field complains only about a value that is actually wrong", () => {
    expect(validateWebsiteId(WEB_ANALYTICS_MODE.Umami, "")).toBeNull();
    expect(validateWebsiteId(WEB_ANALYTICS_MODE.Umami, GUID)).toBeNull();
    expect(validateWebsiteId(WEB_ANALYTICS_MODE.Umami, "nope")).toMatch(/UUID/i);
    expect(validateWebsiteId(WEB_ANALYTICS_MODE.None, "nope")).toBeNull();
  });
});

// ── savability (pure) ──────────────────────────────────────────────────────────────────────────────
// Mirrors WebAnalyticsPolicy.Validate: Off always saves, Umami needs BOTH values.
describe("when a save is allowed at all", () => {
  test("Off saves regardless of what the fields hold", () => {
    expect(isSavable(WEB_ANALYTICS_MODE.None, "", "")).toBe(true);
    expect(isSavable(WEB_ANALYTICS_MODE.None, "https://junk", "junk")).toBe(true);
  });

  test("Umami needs a valid host AND a valid id", () => {
    expect(isSavable(WEB_ANALYTICS_MODE.Umami, "stats.example.com", GUID)).toBe(true);
    expect(isSavable(WEB_ANALYTICS_MODE.Umami, "", GUID)).toBe(false);
    expect(isSavable(WEB_ANALYTICS_MODE.Umami, "stats.example.com", "")).toBe(false);
    expect(isSavable(WEB_ANALYTICS_MODE.Umami, "https://stats.example.com", GUID)).toBe(false);
    expect(isSavable(WEB_ANALYTICS_MODE.Umami, "stats.example.com", "nope")).toBe(false);
  });
});

// ── server refusals (pure) ─────────────────────────────────────────────────────────────────────────
describe("a server refusal lands on its own field", () => {
  test("both WebAnalyticsPolicy codes map to a field and readable copy", () => {
    expect(webAnalyticsSaveError({ code: "web-analytics-host-invalid" }).field).toBe("host");
    expect(webAnalyticsSaveError({ code: "web-analytics-websiteid-invalid" }).field).toBe("websiteId");
    for (const mapped of Object.values(WEB_ANALYTICS_SAVE_ERRORS)) {
      expect(mapped.message.length).toBeGreaterThan(0);
      expect(mapped.message).toMatch(/Nothing was saved/i);
    }
  });

  test("an unmapped failure keeps the server's message rather than being swallowed", () => {
    const fallback = webAnalyticsSaveError({ message: "Request failed (500)" });
    expect(fallback.field).toBeNull();
    expect(fallback.message).toBe("Request failed (500)");
    expect(webAnalyticsSaveError(undefined).message).toMatch(/Could not save/i);
  });
});

// ── the rendered section ───────────────────────────────────────────────────────────────────────────
describe("the section", () => {
  test("a fresh instance reads Off, with host and website id hidden", async () => {
    await renderWith();
    expect(modeSelect()).toHaveValue("None");
    expect(screen.queryByLabelText("Umami host")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Website ID")).not.toBeInTheDocument();
    // Off is a complete configuration, so it is savable as-is.
    expect(saveButton()).toBeEnabled();
  });

  test("selecting Umami reveals both fields", async () => {
    await renderWith();
    chooseUmami();
    expect(hostField()).toBeInTheDocument();
    expect(idField()).toBeInTheDocument();
    // ...and blocks the save until they are filled in, without painting them red.
    expect(saveButton()).toBeDisabled();
    expect(screen.queryByText(/bare hostname only/i)).not.toBeInTheDocument();
  });

  test("an existing Umami config loads into the fields", async () => {
    await renderWith({ webAnalyticsMode: "Umami", webAnalyticsHost: "stats.example.com", webAnalyticsWebsiteId: GUID });
    expect(modeSelect()).toHaveValue("Umami");
    expect(hostField()).toHaveValue("stats.example.com");
    expect(idField()).toHaveValue(GUID);
  });

  test("an invalid host blocks the save with an inline error — nothing is sent", async () => {
    await renderWith();
    chooseUmami();
    fireEvent.change(hostField(), { target: { value: "https://stats.example.com" } });
    fireEvent.change(idField(), { target: { value: GUID } });

    expect(screen.getByText(/bare hostname only/i)).toBeInTheDocument();
    expect(saveButton()).toBeDisabled();
    fireEvent.click(saveButton());
    expect(adminApi.updateSettings).not.toHaveBeenCalled();
  });

  test("an invalid website id blocks the save with an inline error — nothing is sent", async () => {
    await renderWith();
    chooseUmami();
    fireEvent.change(hostField(), { target: { value: "stats.example.com" } });
    fireEvent.change(idField(), { target: { value: "not-a-guid" } });

    expect(screen.getByText(/UUID/i)).toBeInTheDocument();
    expect(saveButton()).toBeDisabled();
    fireEvent.click(saveButton());
    expect(adminApi.updateSettings).not.toHaveBeenCalled();
  });

  test("a valid save PUTs the whole model with the mode as a NAME, and toasts success", async () => {
    await renderWith();
    adminApi.updateSettings.mockResolvedValue({
      ...SETTINGS, webAnalyticsMode: "Umami", webAnalyticsHost: "stats.example.com", webAnalyticsWebsiteId: GUID,
    });

    chooseUmami();
    fireEvent.change(hostField(), { target: { value: "  stats.example.com  " } }); // trimmed on the way out
    fireEvent.change(idField(), { target: { value: GUID } });
    expect(saveButton()).toBeEnabled();
    fireEvent.click(saveButton());

    await waitFor(() => expect(adminApi.updateSettings).toHaveBeenCalledTimes(1));
    const body = adminApi.updateSettings.mock.calls[0][0];
    expect(body).toEqual({
      ...SETTINGS,
      webAnalyticsMode: "Umami",
      webAnalyticsHost: "stats.example.com",
      webAnalyticsWebsiteId: GUID,
    });
    // The read-modify-write carried every unrelated setting through untouched, including the
    // tri-state consent flag this editor deliberately does not own.
    expect(body.commentsEnabled).toBe(true);
    expect(body.coolingOffDays).toBe(14);
    expect(body.webAnalyticsRequiresConsent).toBeNull();
    // The wire value is the NAME, both as a JS value and once serialised.
    expect(typeof body.webAnalyticsMode).toBe("string");
    expect(JSON.parse(JSON.stringify(body)).webAnalyticsMode).toBe("Umami");

    const toast = await screen.findByRole("status");
    expect(toast).toHaveClass("mh-toast", "success");
    expect(toast).toHaveTextContent(/stats\.example\.com/);
  });

  test("saving Off sends the name None and says nothing is loaded", async () => {
    await renderWith({ webAnalyticsMode: "Umami", webAnalyticsHost: "stats.example.com", webAnalyticsWebsiteId: GUID });
    adminApi.updateSettings.mockResolvedValue({ ...SETTINGS });

    fireEvent.change(modeSelect(), { target: { value: "None" } });
    fireEvent.click(saveButton());

    await waitFor(() => expect(adminApi.updateSettings).toHaveBeenCalledTimes(1));
    const body = adminApi.updateSettings.mock.calls[0][0];
    expect(body.webAnalyticsMode).toBe("None");
    // The values are kept, not wiped: turning it back on must not make the admin retype them.
    expect(body.webAnalyticsHost).toBe("stats.example.com");
    const toast = await screen.findByRole("status");
    expect(toast).toHaveTextContent(/no analytics script is loaded/i);
  });

  test("a 400 carrying web-analytics-host-invalid becomes the host field's copy, not the generic text", async () => {
    await renderWith();
    adminApi.updateSettings.mockRejectedValue(
      Object.assign(new Error("Request failed (400)"), { status: 400, code: "web-analytics-host-invalid" })
    );

    chooseUmami();
    fireEvent.change(hostField(), { target: { value: "stats.example.com" } }); // passes client-side
    fireEvent.change(idField(), { target: { value: GUID } });
    fireEvent.click(saveButton());

    // The error is attached to the HOST field, and the generic request-failed text is nowhere.
    const expected = WEB_ANALYTICS_SAVE_ERRORS["web-analytics-host-invalid"].message;
    await waitFor(() => expect(helperTextOf(hostField())).toBe(expected));
    expect(hostField()).toHaveAttribute("aria-invalid", "true");
    expect(screen.queryByText("Request failed (400)")).not.toBeInTheDocument();
    // The failure toast is the rusty warning tone, and it persists (role=alert) until dismissed.
    const toast = await screen.findByRole("alert");
    expect(toast).toHaveClass("mh-toast", "warning");
    expect(toast).not.toHaveClass("success");
  });

  test("a 400 carrying web-analytics-websiteid-invalid lands on the id field, not the host", async () => {
    await renderWith();
    adminApi.updateSettings.mockRejectedValue(
      Object.assign(new Error("Request failed (400)"), { status: 400, code: "web-analytics-websiteid-invalid" })
    );

    chooseUmami();
    fireEvent.change(hostField(), { target: { value: "stats.example.com" } });
    fireEvent.change(idField(), { target: { value: GUID } });
    fireEvent.click(saveButton());

    const expected = WEB_ANALYTICS_SAVE_ERRORS["web-analytics-websiteid-invalid"].message;
    await waitFor(() => expect(helperTextOf(idField())).toBe(expected));
    expect(idField()).toHaveAttribute("aria-invalid", "true");
    // The host field is untouched — it was not what the server complained about.
    expect(helperTextOf(hostField())).not.toBe(expected);
    expect(hostField()).toHaveAttribute("aria-invalid", "false");
  });

  test("editing after a refusal clears the stale server complaint", async () => {
    await renderWith();
    adminApi.updateSettings.mockRejectedValue(
      Object.assign(new Error("Request failed (400)"), { status: 400, code: "web-analytics-host-invalid" })
    );

    chooseUmami();
    fireEvent.change(hostField(), { target: { value: "stats.example.com" } });
    fireEvent.change(idField(), { target: { value: GUID } });
    fireEvent.click(saveButton());
    const expected = WEB_ANALYTICS_SAVE_ERRORS["web-analytics-host-invalid"].message;
    await waitFor(() => expect(helperTextOf(hostField())).toBe(expected));

    fireEvent.change(hostField(), { target: { value: "analytics.example.com" } });
    expect(helperTextOf(hostField())).not.toBe(expected);
    expect(hostField()).toHaveAttribute("aria-invalid", "false");
    // ...and the toast that carried it is gone too, so nothing on screen still describes the old attempt.
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  test("an unmapped failure still surfaces the server's message", async () => {
    await renderWith();
    adminApi.updateSettings.mockRejectedValue(
      Object.assign(new Error("Request failed (500)"), { status: 500, code: null })
    );

    fireEvent.click(saveButton()); // Off is savable, so this reaches the API
    const toast = await screen.findByRole("alert");
    expect(toast).toHaveTextContent("Request failed (500)");
  });

  test("a failed settings read is reported rather than rendering an empty editor", async () => {
    adminApi.getSettings.mockRejectedValue(new Error("Request failed (503)"));
    render(<WebAnalyticsSection />);
    expect(await screen.findByText("Request failed (503)")).toBeInTheDocument();
  });
});
