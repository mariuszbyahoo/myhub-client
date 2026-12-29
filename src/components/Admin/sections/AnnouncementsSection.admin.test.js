import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import i18n from "i18next";
import "../../../i18n";
import adminApi from "../adminApi";
import AnnouncementsSection, {
  ANNOUNCEMENT_SAVE_ERRORS,
  ANNOUNCEMENT_TRANSLATION_INCOMPLETE,
  announcementSaveErrorMessage,
  draftFromAnnouncement,
  incompleteTranslations,
  missingTranslationMessage,
  requestFromDraft,
  translationSummaryMessage,
} from "./AnnouncementsSection";
import { normalizeAdminAnnouncement } from "../../Announcements/announcements";

// The CRUD calls are stubbed: the editor's job is to decide WHAT to send and what to do with the
// refusal, and neither question is about HTTP. `resetMocks: true` in the CRA preset clears these before
// every test, so each one arms what it needs.
jest.mock("../adminApi", () => ({
  __esModule: true,
  default: {
    getAnnouncements: jest.fn(),
    createAnnouncement: jest.fn(),
    updateAnnouncement: jest.fn(),
    deleteAnnouncement: jest.fn(),
  },
}));

// The admin write path, tested where it is pure. Three things must hold: the wire body speaks enum
// NAMES, every datetime the admin typed is interpreted as UTC rather than as their own zone, and both
// text fields travel as the WHOLE per-language map (KAN-94) rather than as one language's string.

/** Both languages filled — the only shape the server will accept, so the default for these fixtures. */
const both = (text) => ({ pl: `${text} PL`, en: `${text} EN` });

describe("the request body speaks enum NAMES, never ordinals", () => {
  const draft = {
    id: null, source: "Admin", slug: " release-1 ", kind: "Maintenance", title: both("T"),
    bodyMarkdown: both("B"), publishFromUtc: "", expiresUtc: "", windowStartUtc: "", windowEndUtc: "",
    audience: "Everyone", severity: "Warning",
  };

  test("kind, severity and audience go out as strings", () => {
    const body = requestFromDraft(draft);
    expect(body.kind).toBe("Maintenance");
    expect(body.severity).toBe("Warning");
    expect(body.audience).toBe("Everyone");
  });

  test("no enum field is ever serialised as a number — this is the KAN-43 regression guard", () => {
    const body = requestFromDraft(draft);
    for (const field of ["kind", "severity", "audience"]) {
      expect(typeof body[field]).toBe("string");
      expect(Number.isFinite(Number(body[field]))).toBe(false);
    }
    // And the same guard over the serialised payload the server actually receives.
    expect(JSON.parse(JSON.stringify(body))).toMatchObject({
      kind: "Maintenance", severity: "Warning", audience: "Everyone",
    });
  });

  test("a blank slug becomes null, and a typed one is trimmed", () => {
    expect(requestFromDraft(draft).slug).toBe("release-1");
    expect(requestFromDraft({ ...draft, slug: "   " }).slug).toBeNull();
    expect(requestFromDraft({ ...draft, slug: "" }).slug).toBeNull();
  });
});

describe("datetimes are UTC in, UTC out", () => {
  test("what the admin typed is sent as that UTC instant, not shifted by their zone", () => {
    const body = requestFromDraft({
      slug: "", kind: "Maintenance", title: both("T"), bodyMarkdown: both("B"),
      publishFromUtc: "2026-08-10T09:00", expiresUtc: "",
      windowStartUtc: "2026-08-12T22:00", windowEndUtc: "2026-08-13T00:00",
      audience: "AdminOnly", severity: "Warning",
    });
    expect(body.publishFromUtc).toBe("2026-08-10T09:00:00.000Z");
    expect(body.windowStartUtc).toBe("2026-08-12T22:00:00.000Z");
    expect(body.windowEndUtc).toBe("2026-08-13T00:00:00.000Z");
  });

  test("blank datetimes are null — 'publish now' and 'never expires'", () => {
    const body = requestFromDraft({
      slug: "", kind: "Release", title: both("T"), bodyMarkdown: both("B"),
      publishFromUtc: "", expiresUtc: "", windowStartUtc: "", windowEndUtc: "",
      audience: "AdminOnly", severity: "Info",
    });
    expect(body.publishFromUtc).toBeNull();
    expect(body.expiresUtc).toBeNull();
    expect(body.windowStartUtc).toBeNull();
    expect(body.windowEndUtc).toBeNull();
  });

  test("loading a row into the form and saving it back does not drift the times", () => {
    const row = normalizeAdminAnnouncement({
      id: "a", slug: "s", kind: "Maintenance", title: both("T"), bodyMarkdown: both("B"),
      severity: "Warning", audience: "AdminOnly", source: "Admin",
      publishFromUtc: "2026-08-10T09:00:00Z",
      windowStartUtc: "2026-08-12T22:00:00Z",
      windowEndUtc: "2026-08-13T00:00:00Z",
      expiresUtc: null,
    });
    const body = requestFromDraft(draftFromAnnouncement(row));
    expect(body.publishFromUtc).toBe("2026-08-10T09:00:00.000Z");
    expect(body.windowStartUtc).toBe("2026-08-12T22:00:00.000Z");
    expect(body.windowEndUtc).toBe("2026-08-13T00:00:00.000Z");
    expect(body.expiresUtc).toBeNull();
  });
});

describe("seeded rows", () => {
  test("a seeded row keeps its Source, which is what the read-only slug keys off", () => {
    const draft = draftFromAnnouncement(
      normalizeAdminAnnouncement({
        id: "a", slug: "shipped-note", source: "Seeded", title: both("T"), bodyMarkdown: both("B"),
      })
    );
    expect(draft.source).toBe("Seeded");
    expect(draft.slug).toBe("shipped-note");
  });

  test("an admin-authored row is not treated as seeded", () => {
    const draft = draftFromAnnouncement(
      normalizeAdminAnnouncement({
        id: "a", slug: null, source: "Admin", title: both("T"), bodyMarkdown: both("B"),
      })
    );
    expect(draft.source).toBe("Admin");
    expect(draft.slug).toBe("");
  });
});

// ── KAN-95: both languages, or the write does not go out ───────────────────────────────────────────
describe("the wire body carries EVERY language, not the one on screen", () => {
  test("title and bodyMarkdown are per-language maps", () => {
    const body = requestFromDraft({
      slug: "", kind: "Release", title: { pl: "Tytul", en: "Title" },
      bodyMarkdown: { pl: "Tresc", en: "Body" },
      publishFromUtc: "", expiresUtc: "", windowStartUtc: "", windowEndUtc: "",
      audience: "AdminOnly", severity: "Info",
    });
    expect(body.title).toEqual({ pl: "Tytul", en: "Title" });
    expect(body.bodyMarkdown).toEqual({ pl: "Tresc", en: "Body" });
    // And the shape survives serialization — a Map or a class here would go out as `{}`.
    expect(JSON.parse(JSON.stringify(body)).title).toEqual({ pl: "Tytul", en: "Title" });
  });

  test("a language left BLANK is still sent, so the server can name it rather than say 'title-required'", () => {
    // Pruning the empty key would turn "the admin left Polish blank" into "there was never a Polish
    // box", and the server answers those two with different codes — only one of which can be rendered
    // next to a field.
    const body = requestFromDraft({
      slug: "", kind: "Release", title: { en: "Title" }, bodyMarkdown: { pl: "Tresc", en: "Body" },
      publishFromUtc: "", expiresUtc: "", windowStartUtc: "", windowEndUtc: "",
      audience: "AdminOnly", severity: "Info",
    });
    expect(body.title).toEqual({ pl: "", en: "Title" });
  });

  test("a row authored before a language existed opens with an empty box for it, not without one", () => {
    const draft = draftFromAnnouncement(
      normalizeAdminAnnouncement({ id: "a", title: { en: "Only English" }, bodyMarkdown: { en: "Body" } })
    );
    expect(draft.title).toEqual({ pl: "", en: "Only English" });
    expect(draft.bodyMarkdown).toEqual({ pl: "", en: "Body" });
  });
});

describe("the translation refusal is read PER FIELD, not as one generic line", () => {
  const refusal = (missing) => ({
    status: 400,
    code: ANNOUNCEMENT_TRANSLATION_INCOMPLETE,
    message: "Request failed (400)",
    body: { code: ANNOUNCEMENT_TRANSLATION_INCOMPLETE, missing },
  });

  test("the (field, language) pairs the server named are what comes back", () => {
    expect(
      incompleteTranslations(refusal([
        { field: "title", language: "pl" },
        { field: "bodyMarkdown", language: "pl" },
      ]))
    ).toEqual([
      { field: "title", language: "pl" },
      { field: "bodyMarkdown", language: "pl" },
    ]);
  });

  test("any OTHER failure yields no pairs, so it keeps the single-line treatment", () => {
    expect(incompleteTranslations({ code: "slug-taken" })).toEqual([]);
    expect(incompleteTranslations({ code: ANNOUNCEMENT_TRANSLATION_INCOMPLETE })).toEqual([]);
    expect(incompleteTranslations(null)).toEqual([]);
  });

  test("a pair naming a field this panel does not render is DISCARDED, not shown against nothing", () => {
    // A server that grows a third localized text field must not make the form claim an error on a box
    // that does not exist here.
    expect(incompleteTranslations(refusal([
      { field: "summary", language: "pl" },
      { field: "title", language: "PL" },
      { field: "title", language: "" },
    ]))).toEqual([{ field: "title", language: "pl" }]);
  });

  test("the messages name the language AND the field — that is the whole point of the payload", () => {
    expect(missingTranslationMessage("title", "pl")).toMatch(/Polish title/);
    expect(missingTranslationMessage("bodyMarkdown", "en")).toMatch(/English body/);
    const summary = translationSummaryMessage([
      { field: "title", language: "pl" },
      { field: "bodyMarkdown", language: "en" },
    ]);
    expect(summary).toMatch(/Polish title/);
    expect(summary).toMatch(/English body/);
  });

  test("the code still has a fallback line for a server that sends it with no `missing` list", () => {
    // Not the generic "Could not save" — it at least names the rule that was broken.
    const message = announcementSaveErrorMessage({ code: ANNOUNCEMENT_TRANSLATION_INCOMPLETE });
    expect(message).toMatch(/language/i);
    expect(message).not.toMatch(/Could not save/);
  });
});

describe("refusal codes become copy an instance owner can act on", () => {
  test("every code the controller can return has a message", () => {
    for (const code of [
      "body-required", "title-required", "title-too-long", "body-markdown-required",
      "expires-before-publish", "window-ends-before-it-starts", "slug-taken", "slug-immutable",
      ANNOUNCEMENT_TRANSLATION_INCOMPLETE,
    ]) {
      expect(typeof ANNOUNCEMENT_SAVE_ERRORS[code]).toBe("string");
      expect(ANNOUNCEMENT_SAVE_ERRORS[code].length).toBeGreaterThan(0);
    }
  });

  test("slug-immutable explains WHY rather than just refusing", () => {
    expect(announcementSaveErrorMessage({ code: "slug-immutable" })).toMatch(/release note/i);
  });

  test("an unknown code falls back to the server's message, then to a generic line", () => {
    expect(announcementSaveErrorMessage({ code: "who-knows", message: "Boom" })).toBe("Boom");
    expect(announcementSaveErrorMessage({})).toMatch(/Could not save/);
    expect(announcementSaveErrorMessage(null)).toMatch(/Could not save/);
  });
});

// ─────────────────────────────────────────────────────────────────────────────────────────────────
// THE EDITOR ON SCREEN (KAN-95).
//
// The block above pins the pure decisions; these mount the section, because the three properties the
// ticket actually cares about are properties of the FORM: that there is a box per language, that Save
// stays out of reach until every one of them is filled, and that flipping the toggle does not throw
// away what was typed in the other language.
// ─────────────────────────────────────────────────────────────────────────────────────────────────

const BILINGUAL_ROW = {
  id: "11111111-1111-1111-1111-111111111111",
  slug: null,
  kind: "Release",
  severity: "Info",
  audience: "Everyone",
  source: "Admin",
  title: { en: "Platform update", pl: "Aktualizacja platformy" },
  bodyMarkdown: { en: "We shipped refunds.", pl: "Wdrozylismy zwroty." },
  publishFromUtc: "2026-08-06T17:45:55Z",
  expiresUtc: null,
  windowStartUtc: null,
  windowEndUtc: null,
};

const box = (field, language) => screen.getByTestId(`announcement-${field}-${language}`);
const saveButton = () => screen.getByRole("button", { name: /^Save/ });
const type = (field, language, text) => fireEvent.change(box(field, language), { target: { value: text } });
const switchTo = (label) => fireEvent.click(screen.getByRole("button", { name: label }));

/** Mount the section with `rows` in the list, and settle the load inside act(). */
const renderSection = async (rows = []) => {
  adminApi.getAnnouncements.mockResolvedValue(rows);
  await act(async () => {
    render(<AnnouncementsSection />);
  });
};

const openNewForm = async () => {
  await renderSection([]);
  fireEvent.click(screen.getByRole("button", { name: "New announcement" }));
};

describe("the editor asks for every language", () => {
  beforeEach(async () => {
    // The panel's own language decides which translation the form OPENS on, so it has to be pinned —
    // and it is a module singleton, so a test that moves it would otherwise leak into the next one.
    await i18n.changeLanguage("en");
  });

  afterAll(async () => {
    await i18n.changeLanguage("en");
  });

  test("there is a title and a body box for the language on screen, and a toggle to reach the other", async () => {
    await openNewForm();

    expect(box("title", "en")).toBeInTheDocument();
    expect(box("bodyMarkdown", "en")).toBeInTheDocument();
    // The toggle is form-scoped: both languages are offered, and neither is the app's own switcher.
    expect(screen.getByRole("button", { name: "Polish" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "English" })).toBeInTheDocument();

    switchTo("Polish");
    expect(box("title", "pl")).toBeInTheDocument();
    expect(box("bodyMarkdown", "pl")).toBeInTheDocument();
  });

  test("Save is BLOCKED while Polish is empty, even with both English boxes filled", async () => {
    await openNewForm();
    expect(saveButton()).toBeDisabled();

    type("title", "en", "Platform update");
    type("bodyMarkdown", "en", "We shipped refunds.");
    // The half-translated state the server refuses. The panel must not need a round trip to know that.
    expect(saveButton()).toBeDisabled();
    // ...and it must SAY which language it is still waiting for, or a disabled button is just broken.
    const todo = screen.getByTestId("announcement-translation-todo");
    expect(todo).toHaveTextContent(/Polish title/);
    expect(todo).toHaveTextContent(/Polish body/);

    switchTo("Polish");
    type("title", "pl", "Aktualizacja platformy");
    expect(saveButton()).toBeDisabled(); // the Polish body is still missing
    type("bodyMarkdown", "pl", "Wdrozylismy zwroty.");

    expect(saveButton()).toBeEnabled();
    expect(screen.queryByTestId("announcement-translation-todo")).toBeNull();
  });

  test("the write that finally goes out carries BOTH languages", async () => {
    adminApi.createAnnouncement.mockResolvedValue({});
    await openNewForm();

    type("title", "en", "Platform update");
    type("bodyMarkdown", "en", "We shipped refunds.");
    switchTo("Polish");
    type("title", "pl", "Aktualizacja platformy");
    type("bodyMarkdown", "pl", "Wdrozylismy zwroty.");

    await act(async () => {
      fireEvent.click(saveButton());
    });

    await waitFor(() => expect(adminApi.createAnnouncement).toHaveBeenCalledTimes(1));
    const [body] = adminApi.createAnnouncement.mock.calls[0];
    expect(body.title).toEqual({ en: "Platform update", pl: "Aktualizacja platformy" });
    expect(body.bodyMarkdown).toEqual({ en: "We shipped refunds.", pl: "Wdrozylismy zwroty." });
  });

  test("flipping PL|EN does NOT discard unsaved edits in the other language", async () => {
    // The draft holds every translation at once and the toggle only decides which one is bound to the
    // input. If it were ever implemented as "read the box, swap the box", this is what would be lost.
    await openNewForm();

    type("title", "en", "English in progress");
    switchTo("Polish");
    expect(box("title", "pl")).toHaveValue("");
    type("title", "pl", "Polski w toku");

    switchTo("English");
    expect(box("title", "en")).toHaveValue("English in progress");
    switchTo("Polish");
    expect(box("title", "pl")).toHaveValue("Polski w toku");
  });

  test("editing an existing row loads both translations into their own boxes", async () => {
    await renderSection([BILINGUAL_ROW]);
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));

    expect(box("title", "en")).toHaveValue("Platform update");
    switchTo("Polish");
    expect(box("title", "pl")).toHaveValue("Aktualizacja platformy");
    expect(box("bodyMarkdown", "pl")).toHaveValue("Wdrozylismy zwroty.");
  });
});

describe("a server translation refusal lands on the FIELD, not above the form", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("en");
  });

  afterAll(async () => {
    await i18n.changeLanguage("en");
  });

  /** The 400 the API returns when a configured language is empty — code AND the pairs it names. */
  const refusal = () => {
    const err = new Error("Request failed (400)");
    err.status = 400;
    err.code = ANNOUNCEMENT_TRANSLATION_INCOMPLETE;
    err.body = {
      code: ANNOUNCEMENT_TRANSLATION_INCOMPLETE,
      missing: [{ field: "title", language: "pl" }],
    };
    return err;
  };

  test("the pairs are named, and the generic line is NOT what the admin reads", async () => {
    // Reachable even with the button's own rule satisfied: another admin can add a language to the
    // instance settings between this page loading and this save going out.
    adminApi.createAnnouncement.mockRejectedValue(refusal());
    await openNewForm();

    type("title", "en", "Platform update");
    type("bodyMarkdown", "en", "We shipped refunds.");
    switchTo("Polish");
    type("title", "pl", "Aktualizacja platformy");
    type("bodyMarkdown", "pl", "Wdrozylismy zwroty.");

    await act(async () => {
      fireEvent.click(saveButton());
    });

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(/Polish title/);
    expect(alert).not.toHaveTextContent(/Could not save/);
    // The raw slug never reaches the screen — it is not admin-readable copy.
    expect(alert).not.toHaveTextContent(ANNOUNCEMENT_TRANSLATION_INCOMPLETE);
  });

  test("the named box is marked in error, with the message under it", async () => {
    adminApi.createAnnouncement.mockRejectedValue(refusal());
    await openNewForm();

    type("title", "en", "Platform update");
    type("bodyMarkdown", "en", "We shipped refunds.");
    switchTo("Polish");
    type("title", "pl", "Aktualizacja platformy");
    type("bodyMarkdown", "pl", "Wdrozylismy zwroty.");

    await act(async () => {
      fireEvent.click(saveButton());
    });
    await screen.findByRole("alert");

    // Still on Polish, which is the language the server named.
    expect(box("title", "pl")).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByText(/The Polish title is still empty/)).toBeInTheDocument();
    // The body was not named, so it is not marked.
    expect(box("bodyMarkdown", "pl")).toHaveAttribute("aria-invalid", "false");
  });

  test("a refusal that is NOT about translations keeps its own single line", async () => {
    const err = new Error("Request failed (409)");
    err.status = 409;
    err.code = "slug-taken";
    adminApi.createAnnouncement.mockRejectedValue(err);
    await openNewForm();

    type("title", "en", "Platform update");
    type("bodyMarkdown", "en", "We shipped refunds.");
    switchTo("Polish");
    type("title", "pl", "Aktualizacja platformy");
    type("bodyMarkdown", "pl", "Wdrozylismy zwroty.");

    await act(async () => {
      fireEvent.click(saveButton());
    });

    expect(await screen.findByRole("alert")).toHaveTextContent(ANNOUNCEMENT_SAVE_ERRORS["slug-taken"]);
  });
});

describe("the management list shows the panel's own language", () => {
  afterAll(async () => {
    await i18n.changeLanguage("en");
  });

  test("a row's headline follows the admin's language, and is never rendered as an object", async () => {
    await i18n.changeLanguage("en");
    await renderSection([BILINGUAL_ROW]);
    expect(screen.getByText("Platform update")).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/\[object Object\]/);

    await act(async () => {
      await i18n.changeLanguage("pl");
    });
    expect(screen.getByText("Aktualizacja platformy")).toBeInTheDocument();
  });
});
