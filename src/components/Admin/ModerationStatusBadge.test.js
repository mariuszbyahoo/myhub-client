import { act, render, screen, waitFor } from "@testing-library/react";

// The "AI Comment Mod." badge (KAN-34) — the second surface over the moderation status endpoint,
// sitting beside the Stripe status pill. Three properties are load-bearing:
//   1. The COLOUR follows `reason`, not `configured` — a rejected key is red despite configured:true,
//      and "provider unreachable" is NOT red.
//   2. It agrees with the Moderation tab's pill by construction; both derive from the same mapping.
//   3. It is admin-only surface, and nothing about the key itself is ever rendered.
const mockUseAuth = jest.fn();
jest.mock("../Account/AuthContext", () => ({ useAuth: () => mockUseAuth() }));
jest.mock("./adminApi", () => ({
  __esModule: true,
  default: { getModerationStatus: jest.fn() },
}));

import adminApi from "./adminApi";
import ModerationStatusBadge from "./ModerationStatusBadge";
import { MODERATION_BADGE_LABEL, moderationBadgeState, moderationPillState } from "./moderationStatus";

const STATUS = {
  active: { configured: true, status: "active", reason: null, model: "omni-moderation-latest" },
  noKey: { configured: false, status: "inactive", reason: "no-key", model: null },
  rejected: { configured: true, status: "inactive", reason: "key-rejected", model: null },
  unreachable: { configured: true, status: "inactive", reason: "unreachable", model: null },
};

const renderAsAdmin = async (status) => {
  mockUseAuth.mockReturnValue({ userRole: "admin" });
  adminApi.getModerationStatus.mockResolvedValue(status);
  const view = render(<ModerationStatusBadge />);
  await screen.findByRole("status"); // the first status read has landed
  return view;
};

const badge = () => screen.getByRole("status");

beforeEach(() => jest.clearAllMocks());

// ── colour mapping (pure) ──────────────────────────────────────────────────────────────────────────
describe("state -> colour", () => {
  test("nothing read yet -> no badge state at all (never a guessed one)", () => {
    expect(moderationBadgeState(null)).toBeNull();
  });

  test("configured and working -> green", () => {
    expect(moderationBadgeState(STATUS.active).tone).toBe("ok");
  });

  test("no key -> red, and the tooltip says comments publish without AI moderation", () => {
    const s = moderationBadgeState(STATUS.noKey);
    expect(s.tone).toBe("danger");
    expect(s.title).toMatch(/without AI moderation until a key is configured/i);
  });

  test("key-rejected -> red even though the server reports configured:true", () => {
    expect(STATUS.rejected.configured).toBe(true);
    expect(moderationBadgeState(STATUS.rejected).tone).toBe("danger");
  });

  test("unreachable -> NOT red; the key is fine and there is nothing to fix", () => {
    const s = moderationBadgeState(STATUS.unreachable);
    expect(s.tone).toBe("warn");
    expect(s.tone).not.toBe("danger");
    expect(s.title).toMatch(/key is fine/i);
  });

  test("our own API failing -> red, and says nothing is being screened", () => {
    const s = moderationBadgeState({ status: "unknown", reason: "Request failed (500)", model: null });
    expect(s.tone).toBe("danger");
    expect(s.title).toMatch(/could not be read/i);
  });

  test("agrees with the Moderation tab's pill in EVERY state — one mapping, two surfaces", () => {
    for (const s of Object.values(STATUS)) {
      expect(moderationBadgeState(s).tone).toBe(moderationPillState(s).tone);
    }
  });
});

// ── rendering ──────────────────────────────────────────────────────────────────────────────────────
describe("the badge", () => {
  test("renders the owner's exact label, green, when a key is configured and working", async () => {
    await renderAsAdmin(STATUS.active);
    expect(badge()).toHaveTextContent(MODERATION_BADGE_LABEL);
    expect(MODERATION_BADGE_LABEL).toBe("AI Comment Mod.");
    expect(badge()).toHaveAttribute("data-tone", "ok");
  });

  test("renders red with a hint when the instance has no LLM key", async () => {
    await renderAsAdmin(STATUS.noKey);
    expect(badge()).toHaveAttribute("data-tone", "danger");
    expect(badge()).toHaveAttribute("title", expect.stringMatching(/without AI moderation/i));
  });

  test("uses the SAME pill component as the Stripe status, not a lookalike", async () => {
    await renderAsAdmin(STATUS.noKey);
    expect(badge()).toHaveClass("mh-adm-pill"); // .danger/.warn are modifiers on this one class
  });

  test("shows nothing before the first read resolves — no guessed colour, not even briefly", async () => {
    mockUseAuth.mockReturnValue({ userRole: "admin" });
    let resolve;
    adminApi.getModerationStatus.mockReturnValue(new Promise((r) => { resolve = r; }));
    render(<ModerationStatusBadge />);
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    await act(async () => { resolve(STATUS.active); }); // and it appears once the probe lands
    expect(screen.getByRole("status")).toHaveAttribute("data-tone", "ok");
  });

  test("never renders the key, a prefix, a suffix or a length — only the label", async () => {
    // A server that (wrongly) leaked key material must not be echoed into the DOM by this badge.
    await renderAsAdmin({ ...STATUS.active, apiKey: "sk-live-supersecret", keyPrefix: "sk-live", keyLength: 51 });
    expect(badge()).toHaveTextContent(MODERATION_BADGE_LABEL);
    expect(document.body.innerHTML).not.toMatch(/sk-live/);
    expect(document.body.innerHTML).not.toMatch(/51/);
  });
});

// ── admin-only surface ─────────────────────────────────────────────────────────────────────────────
describe("visibility", () => {
  test("a signed-in NON-admin sees nothing, and no status call is made", async () => {
    mockUseAuth.mockReturnValue({ userRole: "user" });
    render(<ModerationStatusBadge />);
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    await waitFor(() => expect(adminApi.getModerationStatus).not.toHaveBeenCalled());
  });

  test("an anonymous visitor sees nothing, and no status call is made", async () => {
    mockUseAuth.mockReturnValue({ userRole: null });
    render(<ModerationStatusBadge />);
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    await waitFor(() => expect(adminApi.getModerationStatus).not.toHaveBeenCalled());
  });
});
