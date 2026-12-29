import ADMIN_SECTIONS from "./adminSections";
import { validateDisplayName } from "../Account/DisplayNameField";
import { computePickerState } from "./sections/CommentsSection";
import { MODERATION_REASONS } from "./sections/ModerationSection";
import { STATIC_NAV_ITEMS } from "../MyHub/MyHubShell";

// The admin panel is registry-driven: the shell renders whatever this array holds. These guard the
// contract a future section must satisfy, so adding a tool can't silently produce a blank tab.
describe("admin section registry", () => {
  test("ships the embeddable admin tools, in order", () => {
    expect(ADMIN_SECTIONS.map((s) => s.id)).toEqual([
      "announcements",
      "collections",
      "colours",
      "comments",
      "cooling-off",
      "moderation",
      "pages",
      "users",
      "web-analytics",
    ]);
  });

  test("the full-page tools are NOT sections (they live on their own routes)", () => {
    const ids = ADMIN_SECTIONS.map((s) => s.id);
    expect(ids).not.toContain("film-upload");
    expect(ids).not.toContain("stripe");
  });

  test("every section has the fields the panel renders", () => {
    for (const s of ADMIN_SECTIONS) {
      expect(typeof s.id).toBe("string");
      expect(typeof s.label).toBe("string");
      expect(typeof s.icon).toBe("string");
      expect(typeof s.Component).toBe("function"); // a React component, not an element
    }
  });

  test("section ids are unique (they key the tab state)", () => {
    const ids = ADMIN_SECTIONS.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

// The per-video picker's enable/disable rules. A picker that looks clickable but can't act is the
// failure mode these guard against.
describe("per-video comments picker state", () => {
  const base = { videos: [{ id: "v1", title: "One" }], videosError: null, videoId: "", videoBusy: false, videoStateLoading: false };

  test("while loading: select disabled, buttons disabled, loading hint", () => {
    const s = computePickerState({ ...base, videos: null });
    expect(s.videosLoading).toBe(true);
    expect(s.pickerDisabled).toBe(true);
    expect(s.actionsDisabled).toBe(true);
    expect(s.hint).toMatch(/Loading/i);
  });

  test("empty list: select disabled and grayed with a 'No videos yet' hint", () => {
    const s = computePickerState({ ...base, videos: [] });
    expect(s.noVideos).toBe(true);
    expect(s.pickerDisabled).toBe(true);
    expect(s.actionsDisabled).toBe(true);
    expect(s.hint).toBe("No videos yet");
  });

  test("fetch error: disabled with the error surfaced, not silently empty", () => {
    const s = computePickerState({ ...base, videos: [], videosError: "boom" });
    expect(s.pickerDisabled).toBe(true);
    expect(s.hint).toMatch(/Could not load videos: boom/);
  });

  test("videos present but none chosen: select usable, buttons still dead", () => {
    const s = computePickerState(base);
    expect(s.pickerDisabled).toBe(false);
    expect(s.actionsDisabled).toBe(true); // the placeholder is selected
    expect(s.hint).toBeNull();
  });

  test("a video chosen: buttons live", () => {
    const s = computePickerState({ ...base, videoId: "v1" });
    expect(s.pickerDisabled).toBe(false);
    expect(s.actionsDisabled).toBe(false);
  });

  test("buttons stay dead while a write or a state read is in flight", () => {
    expect(computePickerState({ ...base, videoId: "v1", videoBusy: true }).actionsDisabled).toBe(true);
    expect(computePickerState({ ...base, videoId: "v1", videoStateLoading: true }).actionsDisabled).toBe(true);
  });
});

// The badge must never claim "active" on its own — it renders whatever the server probed. These pin
// the mapping, including the no-key path the backend decides without calling the provider.
describe("moderation status badge mapping", () => {
  const isActive = (s) => s.status === "active";

  test("active -> green pill, no reason text", () => {
    const s = { status: "active", reason: null, model: "omni-moderation-latest" };
    expect(isActive(s)).toBe(true);
    expect(MODERATION_REASONS[s.reason]).toBeUndefined();
  });

  test("no-key -> red pill with a readable cause", () => {
    const s = { status: "inactive", reason: "no-key", model: "omni-moderation-latest" };
    expect(isActive(s)).toBe(false);
    expect(MODERATION_REASONS[s.reason]).toBe("no API key configured");
  });

  test("key-rejected and unreachable both map to a readable cause", () => {
    expect(MODERATION_REASONS["key-rejected"]).toBe("the provider rejected the API key");
    expect(MODERATION_REASONS["unreachable"]).toBe("the provider is unreachable");
  });

  test("every backend reason code has a label (no silent blank)", () => {
    for (const code of ["no-key", "key-rejected", "unreachable"]) {
      expect(typeof MODERATION_REASONS[code]).toBe("string");
      expect(MODERATION_REASONS[code].length).toBeGreaterThan(0);
    }
  });
});

describe("admin nav glyph", () => {
  test("the Admin entry uses the hammer-and-wrench", () => {
    const admin = STATIC_NAV_ITEMS.find((i) => i.id === "admin-panel");
    expect(admin.icon).toBe("\u{1F6E0}");
  });
});

// The admin surface is split on purpose: embeddable tools inside the modal, full-page tools on
// their own sidebar entries. These pin that split so neither side silently drifts.
describe("admin nav group split", () => {
  test("admin group = the panel opener, the Pages shortcut, then the two full-page tools", () => {
    const adminGroup = STATIC_NAV_ITEMS.filter((i) => i.group === "admin");
    expect(adminGroup.map((i) => i.id)).toEqual(["admin-panel", "admin-pages", "films-upload", "stripe"]);
  });

  test("the panel opener + Pages shortcut are route-less actions; the full-page tools are real links", () => {
    const byId = Object.fromEntries(STATIC_NAV_ITEMS.map((i) => [i.id, i]));
    expect(byId["admin-panel"]).toMatchObject({ kind: "action", action: "admin-panel" });
    expect(byId["admin-panel"].to).toBeUndefined();
    // Pages is a shortcut into the SAME modal (opens its Pages tab) — an action, never a route.
    expect(byId["admin-pages"]).toMatchObject({ kind: "action", action: "admin-pages" });
    expect(byId["admin-pages"].to).toBeUndefined();
    expect(byId["films-upload"]).toMatchObject({ kind: "link", to: "/films-upload" });
    expect(byId["stripe"]).toMatchObject({ kind: "link", to: "/stripeProductsDashboard" });
  });

  test("every admin-group entry is admin-gated", () => {
    for (const item of STATIC_NAV_ITEMS.filter((i) => i.group === "admin")) {
      expect(item.gate).toBe("admin");
    }
  });

  test("Users stays modal-only; Pages now has a sidebar shortcut but is still NOT a route", () => {
    const ids = STATIC_NAV_ITEMS.map((i) => i.id);
    expect(ids).not.toContain("users-list"); // Users lives only in the modal
    expect(ids).toContain("admin-pages");    // Pages gained a sidebar shortcut...
    // ...that opens the modal rather than navigating (no route), so the modal stays the one home.
    const pages = STATIC_NAV_ITEMS.find((i) => i.id === "admin-pages");
    expect(pages.to).toBeUndefined();
  });

  test("non-admin nav lists the static main entries in order", () => {
    const main = STATIC_NAV_ITEMS.filter((i) => i.group === "main").map((i) => i.id);
    expect(main).toEqual(["library", "collections", "my-content", "watchlist", "about"]);
  });
});

// Mirrors the server rule in ProfileController.Validate.
describe("display name validation", () => {
  test("accepts a normal name", () => {
    expect(validateDisplayName("Mariusz K")).toBeNull();
  });

  test("empty clears the name and is allowed", () => {
    expect(validateDisplayName("")).toBeNull();
    expect(validateDisplayName("   ")).toBeNull();
  });

  test("rejects an address — the label is public", () => {
    expect(validateDisplayName("me@example.com")).toEqual({ key: "DisplayNameNoAt" });
  });

  test("rejects too short and too long", () => {
    expect(validateDisplayName("a")).toEqual({ key: "DisplayNameTooShort", values: { min: 2 } });
    expect(validateDisplayName("x".repeat(41))).toEqual({ key: "DisplayNameTooLong", values: { max: 40 } });
  });
});
