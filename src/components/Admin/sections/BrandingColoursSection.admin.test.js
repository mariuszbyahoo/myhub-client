import { StrictMode } from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

// The admin palette editor (KAN-141). Load-bearing properties:
//   1. It shows the SAVED preset and overrides, and each row's EFFECTIVE value.
//   2. PUT /Settings replaces the whole model, so a save carries every other setting — and every other
//      branding field — through untouched. Asserted on the full PUT body.
//   3. Editing a token adds an override key; "reset to preset" deletes it (not an empty string).
//   4. The live preview reaches <body> through BrandingProvider, and Cancel / leaving restores the saved
//      branding — StrictMode's double mount included.
//   5. Low-contrast pairs warn; a 400 `code` becomes field copy; enums travel as NAMES (KAN-43).
jest.mock("../adminApi", () => ({
  __esModule: true,
  default: { getSettings: jest.fn(), updateSettings: jest.fn() },
}));
jest.mock("react-i18next", () => ({ useTranslation: () => ({ t: (k) => k }) }));

import adminApi from "../adminApi";
import BrandingColoursSection from "./BrandingColoursSection";
import BrandingProvider from "../../../branding/BrandingProvider";
import { PublicConfigProvider } from "../../Config/PublicConfigContext";
import { CANONICAL_TOKENS, isFontToken, THEME_PRESETS } from "../../../branding/presets";

const SAVED_BRANDING = {
  siteName: "Studio",
  logoUrl: "/brand/logo.svg",
  faviconUrl: null,
  ogImageUrl: null,
  heroImageUrl: "/brand/hero.jpg",
  themePreset: "Editorial",
  tokenOverrides: { "--c-gold": "#7c3aed" },
  layout: { nav: "Topbar", library: "Masonry", hero: "Compact", density: "Compact" },
  stringOverrides: { "Library": "Archive" },
};

// A realistic full settings model: the unrelated fields are what prove the save does not reset them.
const SETTINGS = {
  calendlyEnabled: false,
  commentsEnabled: true,
  coolingOffMode: "Required",
  coolingOffDays: 14,
  webAnalyticsMode: "Umami",
  webAnalyticsHost: "stats.example.com",
  webAnalyticsWebsiteId: "0b1f2c3d-4e5f-6a7b-8c9d-0e1f2a3b4c5d",
  webAnalyticsRequiresConsent: null,
  branding: SAVED_BRANDING,
};

/** The canonical tokens currently set inline on <body>, as a plain object. */
const appliedTokens = () => {
  const result = {};
  for (const name of CANONICAL_TOKENS) {
    const value = document.body.style.getPropertyValue(name);
    if (value) result[name] = value;
  }
  return result;
};

// Rendered under the real providers (public config through its `value` escape hatch), so the preview
// travels the production path to <body>. `show` lets a test unmount ONLY the section — "leaving" it.
const Tree = ({ show = true }) => (
  <PublicConfigProvider value={{ coolingOffMode: "None", branding: SAVED_BRANDING }}>
    <BrandingProvider>{show && <BrandingColoursSection />}</BrandingProvider>
  </PublicConfigProvider>
);

const renderSection = async ({ strict = false, settings = SETTINGS } = {}) => {
  adminApi.getSettings.mockResolvedValue(settings);
  const wrap = (show) => (strict ? <StrictMode><Tree show={show} /></StrictMode> : <Tree show={show} />);
  const view = render(wrap(true));
  await screen.findByRole("group", { name: "Preset" });
  return { ...view, leave: () => view.rerender(wrap(false)) };
};

const field = (name) => screen.getByLabelText(name, { selector: "input:not([type=color])" });
const presetButton = (name) => screen.getByRole("button", { name: new RegExp(`^${name}`) });
const saveButton = () => screen.getByRole("button", { name: "Save" });
const cancelButton = () => screen.getByRole("button", { name: "Cancel" });
const toggleAdvanced = () => fireEvent.click(screen.getByRole("checkbox", { name: /Advanced/ }));
const lastPutBody = () => adminApi.updateSettings.mock.calls.at(-1)[0];

beforeEach(() => {
  adminApi.getSettings.mockReset();
  adminApi.updateSettings.mockReset();
  adminApi.updateSettings.mockImplementation(async (model) => model);
});

afterEach(() => {
  document.body.removeAttribute("style");
});

describe("BrandingColoursSection", () => {
  test("renders the saved preset and the effective value of each token", async () => {
    await renderSection();
    expect(presetButton("Editorial")).toHaveAttribute("aria-pressed", "true");
    expect(presetButton("MyHub")).toHaveAttribute("aria-pressed", "false");
    // Override wins; an untouched token shows the preset's value.
    expect(field("--c-gold")).toHaveValue("#7c3aed");
    expect(field("--c-primary")).toHaveValue(THEME_PRESETS.Editorial["--c-primary"]);
    expect(screen.getByRole("button", { name: "Reset --c-gold to preset" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Reset --c-primary to preset" })).toBeNull();
  });

  test("every preset in the registry is offered, each with a swatch strip", async () => {
    await renderSection();
    for (const name of Object.keys(THEME_PRESETS)) {
      expect(presetButton(name)).toBeInTheDocument();
      expect(screen.getByTestId(`swatch-${name}---c-gold`)).toBeInTheDocument();
    }
  });

  test("simple mode shows only the brand tokens; Advanced reveals the rest", async () => {
    await renderSection();
    expect(field("--c-primary")).toBeInTheDocument();
    expect(screen.queryByLabelText("--c-surface-0", { selector: "input:not([type=color])" })).toBeNull();
    toggleAdvanced();
    for (const name of CANONICAL_TOKENS.filter((n) => !isFontToken(n))) expect(field(name)).toBeInTheDocument();
  });

  test("changing the preset PUTs the full model with only the palette replaced", async () => {
    await renderSection();
    fireEvent.click(presetButton("HighContrast"));
    fireEvent.click(saveButton());
    await waitFor(() => expect(adminApi.updateSettings).toHaveBeenCalledTimes(1));
    expect(lastPutBody()).toEqual({
      ...SETTINGS,
      branding: { ...SAVED_BRANDING, themePreset: "HighContrast", tokenOverrides: { "--c-gold": "#7c3aed" } },
    });
    expect(await screen.findByText(/Saved\. The HighContrast palette/)).toBeInTheDocument();
    expect(document.querySelector(".mh-toast").dataset.variant).toBe("success");
  });

  test("editing a token adds an override; reset removes the key", async () => {
    await renderSection();
    fireEvent.change(field("--c-primary"), { target: { value: "#112233" } });
    fireEvent.click(saveButton());
    await waitFor(() => expect(adminApi.updateSettings).toHaveBeenCalledTimes(1));
    expect(lastPutBody().branding.tokenOverrides).toEqual({ "--c-gold": "#7c3aed", "--c-primary": "#112233" });
    await screen.findByText(/Saved\./); // the controls are disabled until the save settles

    fireEvent.click(screen.getByRole("button", { name: "Reset --c-gold to preset" }));
    expect(field("--c-gold")).toHaveValue(THEME_PRESETS.Editorial["--c-gold"]);
    fireEvent.click(saveButton());
    await waitFor(() => expect(adminApi.updateSettings).toHaveBeenCalledTimes(2));
    expect(lastPutBody().branding.tokenOverrides).toEqual({ "--c-primary": "#112233" });
    expect("--c-gold" in lastPutBody().branding.tokenOverrides).toBe(false);
  });

  test("the native colour picker writes the same override as the hex field", async () => {
    await renderSection();
    fireEvent.input(screen.getByLabelText("--c-primary picker"), { target: { value: "#abcdef" } });
    expect(field("--c-primary")).toHaveValue("#abcdef");
  });

  // KAN-144: Save stayed disabled after a picker edit on dev. These drive the colour INPUT element
  // itself, not only the hex text field — the KAN-141 tests passed while the bug was reported.
  describe("Save enablement (KAN-144)", () => {
    const picker = (name) => screen.getByLabelText(`${name} picker`);

    test("starts disabled with nothing edited", async () => {
      await renderSection();
      expect(saveButton()).toBeDisabled();
      expect(cancelButton()).toBeDisabled();
    });

    test("a picker change (input event) enables Save, previews, and the PUT carries the override", async () => {
      await renderSection();
      fireEvent.input(picker("--c-primary"), { target: { value: "#abcdef" } });
      expect(saveButton()).toBeEnabled();
      expect(appliedTokens()["--c-primary"]).toBe("#abcdef");
      fireEvent.click(saveButton());
      await waitFor(() => expect(adminApi.updateSettings).toHaveBeenCalledTimes(1));
      expect(lastPutBody().branding.tokenOverrides).toEqual({ "--c-gold": "#7c3aed", "--c-primary": "#abcdef" });
      expect(lastPutBody().branding.themePreset).toBe("Editorial");
    });

    test("a picker change (change event) enables Save", async () => {
      await renderSection();
      fireEvent.change(picker("--c-gold"), { target: { value: "#123456" } });
      expect(saveButton()).toBeEnabled();
    });

    test("a picker change on an Advanced token enables Save", async () => {
      await renderSection();
      toggleAdvanced();
      fireEvent.input(picker("--c-surface-1"), { target: { value: "#010203" } });
      expect(saveButton()).toBeEnabled();
    });

    test("a hex text-field change enables Save", async () => {
      await renderSection();
      fireEvent.change(field("--c-primary"), { target: { value: "#112233" } });
      expect(saveButton()).toBeEnabled();
    });

    test("changing a token and changing it back disables Save again", async () => {
      await renderSection();
      fireEvent.input(picker("--c-gold"), { target: { value: "#000000" } });
      expect(saveButton()).toBeEnabled();
      fireEvent.input(picker("--c-gold"), { target: { value: "#7c3aed" } });
      expect(saveButton()).toBeDisabled();
      // Typed back in a different case: still the saved colour.
      fireEvent.change(field("--c-gold"), { target: { value: "#7C3AED" } });
      expect(saveButton()).toBeDisabled();
    });

    test("editing an un-overridden token, then resetting it, disables Save again", async () => {
      await renderSection();
      fireEvent.input(picker("--c-primary"), { target: { value: "#abcdef" } });
      expect(saveButton()).toBeEnabled();
      fireEvent.click(screen.getByRole("button", { name: "Reset --c-primary to preset" }));
      expect(saveButton()).toBeDisabled();
    });

    test("reset to preset on a saved override enables Save, and the PUT drops the key", async () => {
      await renderSection();
      fireEvent.click(screen.getByRole("button", { name: "Reset --c-gold to preset" }));
      expect(saveButton()).toBeEnabled();
      fireEvent.click(saveButton());
      await waitFor(() => expect(adminApi.updateSettings).toHaveBeenCalledTimes(1));
      expect("--c-gold" in lastPutBody().branding.tokenOverrides).toBe(false);
    });

    test("a preset-only change still enables Save", async () => {
      await renderSection();
      fireEvent.click(presetButton("HighContrast"));
      expect(saveButton()).toBeEnabled();
    });

    test("after a successful save the picker edit is the new baseline", async () => {
      await renderSection();
      fireEvent.input(picker("--c-primary"), { target: { value: "#abcdef" } });
      fireEvent.click(saveButton());
      await screen.findByText(/Saved\./);
      expect(saveButton()).toBeDisabled();
      fireEvent.input(picker("--c-primary"), { target: { value: "#fedcba" } });
      expect(saveButton()).toBeEnabled();
    });
  });

  test("an invalid hex blocks saving and is never previewed", async () => {
    await renderSection();
    fireEvent.change(field("--c-primary"), { target: { value: "#12" } });
    expect(screen.getByText("Enter a hex colour such as #f5b60a.")).toBeInTheDocument();
    expect(saveButton()).toBeDisabled();
    expect(appliedTokens()["--c-primary"]).toBe(THEME_PRESETS.Editorial["--c-primary"]);
  });

  test("live preview recolours <body>; Cancel restores the saved branding", async () => {
    await renderSection();
    const saved = { ...THEME_PRESETS.Editorial, "--c-gold": "#7c3aed" };
    expect(appliedTokens()).toEqual(saved);

    fireEvent.click(presetButton("HighContrast"));
    fireEvent.change(field("--c-primary"), { target: { value: "#112233" } });
    expect(appliedTokens()).toEqual({ ...THEME_PRESETS.HighContrast, "--c-gold": "#7c3aed", "--c-primary": "#112233" });

    fireEvent.click(cancelButton());
    expect(appliedTokens()).toEqual(saved);
    expect(presetButton("Editorial")).toHaveAttribute("aria-pressed", "true");
    expect(adminApi.updateSettings).not.toHaveBeenCalled();
  });

  test("leaving the section reverts the preview, under StrictMode too", async () => {
    const { leave } = await renderSection({ strict: true });
    fireEvent.click(presetButton("HighContrast"));
    expect(appliedTokens()["--c-surface-0"]).toBe(THEME_PRESETS.HighContrast["--c-surface-0"]);
    leave();
    expect(appliedTokens()).toEqual({ ...THEME_PRESETS.Editorial, "--c-gold": "#7c3aed" });
  });

  test("a low-contrast pair shows an inline warning", async () => {
    await renderSection();
    expect(screen.queryByText(/Low contrast/)).toBeNull();
    toggleAdvanced();
    fireEvent.change(field("--c-text"), { target: { value: "#faf7f2" } }); // text = page colour
    expect(screen.getAllByText(/Low contrast: --c-text on --c-surface-0/).length).toBeGreaterThan(0);
    // Warn, don't block.
    expect(saveButton()).toBeEnabled();
  });

  test("a 400 with a branding code becomes field copy and a warning toast", async () => {
    await renderSection();
    const err = Object.assign(new Error("Request failed (400)"), { status: 400, code: "branding-token-invalid" });
    adminApi.updateSettings.mockRejectedValueOnce(err);
    fireEvent.change(field("--c-primary"), { target: { value: "#112233" } });
    fireEvent.click(saveButton());
    const alerts = await screen.findAllByText(/One of the colours is not a value the server accepts/);
    expect(alerts.length).toBe(2); // the inline copy and the toast
    expect(document.querySelector(".mh-toast").dataset.variant).toBe("warning");
    expect(screen.queryByText("Request failed (400)")).toBeNull();
  });

  test("an unknown-token 400 maps to its own copy", async () => {
    await renderSection();
    const err = Object.assign(new Error("Request failed (400)"), { status: 400, code: "branding-unknown-token" });
    adminApi.updateSettings.mockRejectedValueOnce(err);
    fireEvent.change(field("--c-primary"), { target: { value: "#112233" } });
    fireEvent.click(saveButton());
    expect((await screen.findAllByText(/names a colour token this server does not know/)).length).toBe(2);
  });

  test("enum and layout fields round-trip as NAMES (KAN-43 guard)", async () => {
    await renderSection();
    fireEvent.click(presetButton("MyHub"));
    fireEvent.click(saveButton());
    await waitFor(() => expect(adminApi.updateSettings).toHaveBeenCalledTimes(1));
    const body = lastPutBody();
    expect(body.coolingOffMode).toBe("Required");
    expect(body.webAnalyticsMode).toBe("Umami");
    expect(body.branding.layout).toEqual({ nav: "Topbar", library: "Masonry", hero: "Compact", density: "Compact" });
    expect(body.branding.themePreset).toBe("MyHub");
    // And through the JSON the request really sends: no ordinal sneaks in.
    expect(JSON.parse(JSON.stringify(body)).branding.layout.nav).toBe("Topbar");
  });
});
