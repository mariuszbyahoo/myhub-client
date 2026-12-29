import { act, render, screen } from "@testing-library/react";
import i18n from "i18next";
import appI18n from "../../i18n";
import {
  DEFAULT_LANGUAGE,
  LANGUAGE_LABELS,
  SUPPORTED_LANGUAGES,
  languageLabel,
  normalizeLanguage,
  resolveLanguage,
  useCurrentLanguage,
} from "./language";

// The one place the SPA's current language is read as a VALUE rather than used to translate a string.
// Two things matter: the value is the bare ISO 639-1 code the API's `?lang=` accepts, and a component
// that reads it re-renders when the PL|EN switcher moves.

describe("the language list cannot drift from the translations that actually exist", () => {
  test("SUPPORTED_LANGUAGES is exactly the set of resource bundles in src/i18n.js", () => {
    // The failure this guards: adding a third language to i18n.js and forgetting this list would leave
    // the announcement editor with no box for it, while the server (whose SupportedLanguages is its own
    // setting) started refusing every save as incomplete — a deadlock with no error pointing at it.
    const bundled = Object.keys(appI18n.options.resources);
    expect([...SUPPORTED_LANGUAGES].sort()).toEqual([...bundled].sort());
  });

  test("the default language is one of them, and is what i18n.js falls back to", () => {
    expect(SUPPORTED_LANGUAGES).toContain(DEFAULT_LANGUAGE);
    expect(appI18n.options.fallbackLng).toContain(DEFAULT_LANGUAGE);
  });

  test("every supported language has a human-readable name", () => {
    for (const code of SUPPORTED_LANGUAGES) {
      expect(typeof LANGUAGE_LABELS[code]).toBe("string");
      expect(LANGUAGE_LABELS[code].length).toBeGreaterThan(0);
    }
  });
});

describe("a language code is narrowed to what the API accepts", () => {
  test("region tags are dropped — LanguagePolicy validates ^[a-z]{2}$ and would silently fall back", () => {
    expect(normalizeLanguage("en-GB")).toBe("en");
    expect(normalizeLanguage("PL")).toBe("pl");
    expect(normalizeLanguage("  pl_PL  ")).toBe("pl");
  });

  test("anything that is not a language code is empty, never a guess", () => {
    for (const raw of [null, undefined, "", "   ", 42, "1", "e"]) {
      expect(normalizeLanguage(raw)).toBe("");
    }
  });

  test("resolveLanguage never returns empty — an unsupported code becomes the default", () => {
    expect(resolveLanguage("pl")).toBe("pl");
    expect(resolveLanguage("de")).toBe(DEFAULT_LANGUAGE);
    expect(resolveLanguage(undefined)).toBe(DEFAULT_LANGUAGE);
    expect(resolveLanguage("de", "pl")).toBe("pl");
  });

  test("a label falls back to the code itself rather than to nothing", () => {
    expect(languageLabel("pl")).toBe("Polish");
    expect(languageLabel("de")).toBe("de");
  });
});

describe("useCurrentLanguage tracks the switcher rather than snapshotting it", () => {
  const Probe = () => <span data-testid="lang">{useCurrentLanguage()}</span>;

  beforeEach(async () => {
    await i18n.changeLanguage("en");
  });

  afterAll(async () => {
    await i18n.changeLanguage("en");
  });

  test("it reads the language the SPA booted in", async () => {
    render(<Probe />);
    expect(screen.getByTestId("lang")).toHaveTextContent("en");
  });

  test("changing the language RE-RENDERS the reader — the whole reason this is a hook", async () => {
    // Reading `i18n.language` inline (as MyHubShell does for its own highlight) is a snapshot: a
    // component that only did that would keep sending `lang=en` forever after the reader picked Polish.
    render(<Probe />);
    await act(async () => {
      await i18n.changeLanguage("pl");
    });
    expect(screen.getByTestId("lang")).toHaveTextContent("pl");
  });

  test("a region-tagged switch still yields the bare code a query string can carry", async () => {
    render(<Probe />);
    await act(async () => {
      await i18n.changeLanguage("pl-PL");
    });
    expect(screen.getByTestId("lang")).toHaveTextContent("pl");
  });

  test("it unsubscribes on unmount, so an unmounted tree cannot be updated", async () => {
    // `on`/`off` are i18next's public subscription API and pairing them is the whole contract. Asserted
    // on the HANDLER IDENTITY rather than on a listener count: an `off` called with a differently-bound
    // function looks like a clean unsubscribe and silently leaves the listener behind. (The count lives
    // on i18n.observers, whose shape is an implementation detail that has changed between versions.)
    const on = jest.spyOn(i18n, "on");
    const off = jest.spyOn(i18n, "off");
    try {
      const { unmount } = render(<Probe />);
      const [, handler] = on.mock.calls.find(([event]) => event === "languageChanged");
      expect(handler).toEqual(expect.any(Function));

      unmount();
      expect(off).toHaveBeenCalledWith("languageChanged", handler);
    } finally {
      on.mockRestore();
      off.mockRestore();
    }

    // And the switch that follows must not warn about a state update on an unmounted component.
    await act(async () => {
      await i18n.changeLanguage("pl");
    });
  });
});
