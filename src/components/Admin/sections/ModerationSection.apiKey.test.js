import { render, screen, fireEvent, waitFor } from "@testing-library/react";

// The BYO-OpenAI-key panel (KAN-39). Two properties are load-bearing and easy to regress:
//   1. WRITE-ONLY — the field is never prefilled, and the typed key does not survive a successful save.
//   2. The four states map to the right COLOUR, in particular that "provider unreachable" is not red.
// Everything the pill shows comes from the status endpoint; nothing is inferred from a local write.
jest.mock("../adminApi", () => ({
  __esModule: true,
  default: {
    getModerationStatus: jest.fn(),
    getReports: jest.fn(),
    setModerationApiKey: jest.fn(),
    removeModerationApiKey: jest.fn(),
    deleteComment: jest.fn(),
    dismissReports: jest.fn(),
  },
}));

import adminApi from "../adminApi";
import ModerationSection, {
  moderationPillState,
  keySaveErrorMessage,
  KEY_SAVE_ERRORS,
} from "./ModerationSection";

const STATUS = {
  active: { configured: true, status: "active", reason: null, model: "omni-moderation-latest" },
  noKey: { configured: false, status: "inactive", reason: "no-key", model: null },
  rejected: { configured: true, status: "inactive", reason: "key-rejected", model: null },
  unreachable: { configured: true, status: "inactive", reason: "unreachable", model: null },
};

const renderWith = async (status) => {
  adminApi.getModerationStatus.mockResolvedValue(status);
  adminApi.getReports.mockResolvedValue([]);
  const view = render(<ModerationSection />);
  await screen.findByRole("status"); // the pill, i.e. the first status read has landed
  return view;
};

const keyField = () => screen.getByLabelText("New API key");
const pill = () => screen.getByRole("status");

beforeEach(() => jest.clearAllMocks());

// ── colour mapping (pure) ──────────────────────────────────────────────────────────────────────────
describe("state -> colour", () => {
  test("nothing read yet -> no pill state at all (never a guessed one)", () => {
    expect(moderationPillState(null)).toBeNull();
  });

  test("working -> green", () => {
    expect(moderationPillState(STATUS.active).tone).toBe("ok");
  });

  test("not configured -> red, and says comments publish unscreened until a key is set", () => {
    const s = moderationPillState(STATUS.noKey);
    expect(s.tone).toBe("danger");
    expect(s.hint).toMatch(/without AI moderation until a key is set/i);
  });

  test("key-rejected -> red, and says the key is PRESENT but rejected (not 'no key')", () => {
    const s = moderationPillState(STATUS.rejected);
    expect(s.tone).toBe("danger");
    expect(s.label).toMatch(/rejected/i);
    expect(s.hint).toMatch(/present/i);
    expect(s.hint).not.toMatch(/no API key/i);
  });

  test("unreachable -> NOT red; it is a provider problem, not a credential problem", () => {
    const s = moderationPillState(STATUS.unreachable);
    expect(s.tone).toBe("warn");
    expect(s.tone).not.toBe("danger");
    expect(s.hint).toMatch(/key is fine/i);
  });

  test("configured:true alone never implies green — a rejected key still reports configured", () => {
    expect(STATUS.rejected.configured).toBe(true);
    expect(moderationPillState(STATUS.rejected).tone).not.toBe("ok");
  });
});

// ── save failures ──────────────────────────────────────────────────────────────────────────────────
describe("save failure copy", () => {
  test("a rejected key reads as rejected, and says nothing was saved", () => {
    expect(keySaveErrorMessage({ code: "key-rejected" })).toBe(KEY_SAVE_ERRORS["key-rejected"]);
    expect(keySaveErrorMessage({ code: "key-rejected" })).toMatch(/not saved/i);
  });

  test("provider-unreachable is retryable and does NOT accuse the key", () => {
    const msg = keySaveErrorMessage({ code: "provider-unreachable" });
    expect(msg).toMatch(/try again/i);
    expect(msg).not.toMatch(/reject/i);
  });

  test("an unknown failure falls back to the server message, never to a blank alert", () => {
    expect(keySaveErrorMessage({ message: "Request failed (500)" })).toBe("Request failed (500)");
    expect(keySaveErrorMessage(undefined)).toBe("Could not save the key.");
  });
});

// ── the field ──────────────────────────────────────────────────────────────────────────────────────
describe("the API key field", () => {
  test("is never prefilled — not with the key, not with dots, not with a suffix", async () => {
    await renderWith(STATUS.active); // configured:true, i.e. a key exists server-side
    expect(keyField()).toHaveValue("");
    expect(keyField()).toHaveAttribute("type", "password");
    expect(keyField()).toHaveAttribute("autocomplete", "off");
  });

  test("Save is dead while the field is empty (or only whitespace)", async () => {
    await renderWith(STATUS.noKey);
    const save = screen.getByRole("button", { name: "Save" });
    expect(save).toBeDisabled();
    fireEvent.change(keyField(), { target: { value: "   " } });
    expect(save).toBeDisabled();
    fireEvent.change(keyField(), { target: { value: "sk-live-abc" } });
    expect(save).toBeEnabled();
  });

  test("a successful save clears the input and refetches the status", async () => {
    await renderWith(STATUS.noKey);
    adminApi.setModerationApiKey.mockResolvedValue(null);
    adminApi.getModerationStatus.mockResolvedValue(STATUS.active); // what the refetch will see

    fireEvent.change(keyField(), { target: { value: "sk-live-abc" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await screen.findByText(/Key saved and verified/i);
    expect(adminApi.setModerationApiKey).toHaveBeenCalledWith("sk-live-abc");
    expect(keyField()).toHaveValue(""); // the typed key does not survive the request
    expect(adminApi.getModerationStatus).toHaveBeenCalledTimes(2); // mount + post-save refetch
    await waitFor(() => expect(pill()).toHaveAttribute("data-tone", "ok"));
  });

  test("a rejected key: inline error, field NOT cleared, pill left alone (no optimistic wipe)", async () => {
    await renderWith(STATUS.active);
    const rejection = Object.assign(new Error("Request failed (400)"), { status: 400, code: "key-rejected" });
    adminApi.setModerationApiKey.mockRejectedValue(rejection);

    fireEvent.change(keyField(), { target: { value: "sk-bad" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await screen.findByText(KEY_SAVE_ERRORS["key-rejected"]);
    expect(keyField()).toHaveValue("sk-bad"); // still there to be corrected
    expect(pill()).toHaveAttribute("data-tone", "ok"); // previous key still in force server-side
    expect(adminApi.getModerationStatus).toHaveBeenCalledTimes(1); // no refetch on failure
  });

  test("provider-unreachable on save is surfaced as its own retryable message", async () => {
    await renderWith(STATUS.active);
    adminApi.setModerationApiKey.mockRejectedValue(
      Object.assign(new Error("Request failed (503)"), { status: 503, code: "provider-unreachable" })
    );

    fireEvent.change(keyField(), { target: { value: "sk-maybe-fine" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await screen.findByText(KEY_SAVE_ERRORS["provider-unreachable"]);
    expect(screen.queryByText(KEY_SAVE_ERRORS["key-rejected"])).not.toBeInTheDocument();
  });
});

// ── Remove ─────────────────────────────────────────────────────────────────────────────────────────
describe("Remove", () => {
  test("hidden when the server reports no key at all", async () => {
    await renderWith(STATUS.noKey);
    expect(screen.queryByRole("button", { name: "Remove" })).not.toBeInTheDocument();
  });

  test("offered when a key is configured — including a rejected one, which still needs replacing", async () => {
    await renderWith(STATUS.rejected);
    expect(screen.getByRole("button", { name: "Remove" })).toBeInTheDocument();
  });

  test("confirms first, warns that moderation may stop, and only then fires the DELETE", async () => {
    await renderWith(STATUS.active);
    adminApi.removeModerationApiKey.mockResolvedValue(null);

    fireEvent.click(screen.getByRole("button", { name: "Remove" }));
    expect(adminApi.removeModerationApiKey).not.toHaveBeenCalled(); // nothing fired on the first click
    expect(screen.getByText(/moderation may stop working/i)).toBeInTheDocument();

    adminApi.getModerationStatus.mockResolvedValue(STATUS.noKey);
    fireEvent.click(screen.getByRole("button", { name: "Remove key" }));

    await screen.findByText(/Stored key removed/i);
    expect(adminApi.removeModerationApiKey).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(pill()).toHaveAttribute("data-tone", "danger"));
  });

  test("Cancel backs out without calling the API", async () => {
    await renderWith(STATUS.active);
    fireEvent.click(screen.getByRole("button", { name: "Remove" }));
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(adminApi.removeModerationApiKey).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Remove" })).toBeInTheDocument();
  });
});
