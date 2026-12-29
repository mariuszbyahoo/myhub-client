import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import i18n from "../i18n";
import { PublicConfigProvider } from "./Config/PublicConfigContext";

// ─────────────────────────────────────────────────────────────────────────────────────────────────
// KAN-111 ACCEPTANCE: the playback gate follows the instance's PaymentMode (public config
// `paymentsEnabled`, KAN-132).
//   • payments off  -> a refused (403) video offers a free account; no subscribe/buy/price UI at all;
//   • payments on   -> the subscribe/buy gate exactly as before (and so for an older backend that sends
//                      no paymentsEnabled at all);
//   • a 401 is a stale stac cookie, not a refusal -> silent refresh-and-retry, never the gate.
// ─────────────────────────────────────────────────────────────────────────────────────────────────

let mockAuthState;
jest.mock("./Account/AuthContext", () => ({
  useAuth: () => mockAuthState,
}));

const mockNavigate = jest.fn();
jest.mock("react-router-dom", () => ({
  ...jest.requireActual("react-router-dom"),
  useNavigate: () => mockNavigate,
}));

// The player's own children are not under test; BuyButton is stubbed to a marker so "no price UI" is
// asserted on what Player chose to render, not on whether a price lookup happened to resolve.
jest.mock("hls.js", () => {
  const Hls = jest.fn(() => ({ loadSource: jest.fn(), attachMedia: jest.fn(), destroy: jest.fn() }));
  Hls.isSupported = () => false;
  return Hls;
});
jest.mock("./Comments", () => () => null);
jest.mock("./QualitySelector", () => () => null);
jest.mock("./Payments/BuyButton", () => ({ label }) => <button data-testid="buy-button">{label}</button>);

import Player from "./Player";
import { __resetForTests, onTokenResponse } from "./Account/authSession";

const S = (key) => i18n.t(key);
const PLAYBACK = "/Playback/v1";

/** Metadata for a plain 2D film in a collection (so the payments-on view offers both buy buttons). */
const METADATA = { name: "A film", description: "", createdOn: "2026-01-01T00:00:00Z", collectionId: "c1" };

/** `playback` is the sequence of statuses /Playback answers with, one per call. */
const mockApi = (playback) => {
  const statuses = [...playback];
  global.fetch = jest.fn((url) => {
    const reply = (status, body) =>
      Promise.resolve({ ok: status >= 200 && status < 300, status, json: async () => body });
    if (String(url).includes("/blobs/getMetadata")) return reply(200, METADATA);
    if (String(url).includes("/auth/token")) return reply(200, { access_token: "x", expires_in: 3600 });
    if (String(url).includes(PLAYBACK)) {
      const status = statuses.length > 1 ? statuses.shift() : statuses[0];
      return reply(status, status === 200 ? { url: "https://media.test/v1/master.m3u8" } : null);
    }
    return reply(200, { films: [] });
  });
};

const playbackCalls = () => global.fetch.mock.calls.filter(([url]) => String(url).includes(PLAYBACK));
const refreshCalls = () => global.fetch.mock.calls.filter(([url]) => String(url).includes("/auth/token"));

const renderPlayer = (publicConfig) =>
  render(
    <PublicConfigProvider value={publicConfig}>
      <MemoryRouter initialEntries={["/player/v1"]}>
        <Routes>
          <Route path="/player/:id" element={<Player />} />
        </Routes>
      </MemoryRouter>
    </PublicConfigProvider>
  );

/** Wait until the playback decision has been rendered (the spinner is gone). */
const settled = async (container) =>
  waitFor(() => expect(container.querySelector(".mh-player-loading")).toBeNull());

const originalLocation = window.location;

beforeEach(() => {
  __resetForTests();
  mockNavigate.mockReset();
  mockAuthState = {
    isAuthenticated: false,
    authResolved: true,
    login: jest.fn(),
  };
  // The register CTA assigns window.location (the IdP register page is not a SPA route); jsdom cannot
  // navigate, so location is replaced wholesale.
  delete window.location;
  window.location = { href: "" };
});

afterAll(() => {
  window.location = originalLocation;
});

describe("payments disabled (PaymentMode=None)", () => {
  test("an anonymous 403 shows the free-account CTA and no subscribe/buy/price UI", async () => {
    mockApi([403]);
    const { container } = renderPlayer({ paymentsEnabled: false });
    await settled(container);

    expect(screen.getByText(S("PpGateRegisterToWatch"))).toBeInTheDocument();
    expect(container.querySelector(".mh-player-gate-ico")).toBeNull();
    expect(screen.queryByTestId("ShopIcon")).toBeNull();
    expect(screen.queryByTestId("buy-button")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: S("PpGateCreateFreeAccount") }));
    expect(String(window.location)).toContain("/account/register");
    expect(mockNavigate).not.toHaveBeenCalledWith("/subscribe");

    fireEvent.click(screen.getByRole("button", { name: S("PpGateHaveAccount") }));
    expect(mockAuthState.login).toHaveBeenCalledWith("/player/v1");
  });

  test("a signed-in 403 gets no subscribe, no buy and no register CTA", async () => {
    mockAuthState.isAuthenticated = true;
    mockApi([403]);
    const { container } = renderPlayer({ paymentsEnabled: false });
    await settled(container);

    expect(screen.getByText(S("PpGateUnavailable"))).toBeInTheDocument();
    expect(screen.queryByTestId("buy-button")).toBeNull();
    expect(screen.queryByTestId("ShopIcon")).toBeNull();
    expect(screen.queryByRole("button", { name: S("PpGateCreateFreeAccount") })).toBeNull();

    fireEvent.click(container.querySelector(".mh-player-gate"));
    expect(mockNavigate).not.toHaveBeenCalledWith("/subscribe");
  });

  test("the CTAs are dead until the auth check settles", async () => {
    mockAuthState.authResolved = false;
    mockApi([403]);
    const { container } = renderPlayer({ paymentsEnabled: false });
    await settled(container);

    expect(screen.getByRole("button", { name: S("PpGateCreateFreeAccount") })).toBeDisabled();
  });
});

describe("payments enabled — the subscribe/buy gate is unchanged", () => {
  // The exact pre-KAN-111 gate markup: a clickable .mh-player-gate holding only the icon badge.
  const expectLegacyGate = (container, icon) => {
    const gate = container.querySelector(".mh-player-gate");
    expect(gate.className).toBe("mh-player-gate");
    expect(gate.children).toHaveLength(1);
    expect(gate.firstChild.className).toBe("mh-player-gate-ico");
    expect(screen.getByTestId(icon)).toBeInTheDocument();
    expect(screen.queryByText(S("PpGateRegisterToWatch"))).toBeNull();
    expect(screen.queryByText(S("PpGateUnavailable"))).toBeNull();
    return gate;
  };

  test("a signed-in 403 shows the shop gate and both buy options, clicking through to /subscribe", async () => {
    mockAuthState.isAuthenticated = true;
    mockApi([403]);
    const { container } = renderPlayer({ paymentsEnabled: true });
    await settled(container);

    const gate = expectLegacyGate(container, "ShopIcon");
    expect(screen.getAllByTestId("buy-button").map((b) => b.textContent)).toEqual([
      "Buy this video",
      "Buy the whole collection",
    ]);
    fireEvent.click(gate);
    expect(mockNavigate).toHaveBeenCalledWith("/subscribe");
  });

  test("an anonymous 403 shows the lock gate that sends the visitor to log in", async () => {
    mockApi([403]);
    const { container } = renderPlayer({ paymentsEnabled: true });
    await settled(container);

    fireEvent.click(expectLegacyGate(container, "LockOutlinedIcon"));
    expect(mockAuthState.login).toHaveBeenCalledWith("/player/v1");
    expect(screen.queryByTestId("buy-button")).toBeNull();
  });

  test("an older backend with no paymentsEnabled field renders the same payments-on gate", async () => {
    mockAuthState.isAuthenticated = true;
    mockApi([403]);
    const { container } = renderPlayer({ coolingOffMode: "None" });
    await settled(container);

    expectLegacyGate(container, "ShopIcon");
    expect(screen.getAllByTestId("buy-button")).toHaveLength(2);
  });
});

describe("401 — stale stac cookie", () => {
  test("silently refreshes and retries, and never becomes a registration prompt", async () => {
    mockAuthState.isAuthenticated = true;
    onTokenResponse({ expires_in: 3600 }); // this browser has a session (KAN-155)
    mockApi([401, 200]);
    const { container } = renderPlayer({ paymentsEnabled: false });
    await settled(container);

    expect(refreshCalls()).toHaveLength(1);
    expect(playbackCalls()).toHaveLength(2);
    expect(container.querySelector("video")).not.toBeNull();
    expect(container.querySelector(".mh-player-gate")).toBeNull();
    expect(screen.queryByText(S("PpGateRegisterToWatch"))).toBeNull();
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  // KAN-218 F2 / KAN-153: /Playback answers 401 to an ANONYMOUS visitor on a gated video. With no
  // session there is nothing to refresh: show the gate, never "Please login again" (/logout).
  test("an anonymous 401 (no session) shows the gate: no refresh, no /logout", async () => {
    mockApi([401]);
    const { container } = renderPlayer({ paymentsEnabled: false });
    await settled(container);

    expect(refreshCalls()).toHaveLength(0);
    expect(playbackCalls()).toHaveLength(1);
    expect(screen.getByText(S("PpGateRegisterToWatch"))).toBeInTheDocument();
    expect(mockNavigate).not.toHaveBeenCalledWith("/logout");
  });

  test("a 5xx from /Playback shows the gate instead of /logout", async () => {
    mockApi([500]);
    const { container } = renderPlayer({ paymentsEnabled: false });
    await settled(container);

    expect(mockNavigate).not.toHaveBeenCalledWith("/logout");
    expect(container.querySelector("video")).toBeNull();
  });
});

describe("strings", () => {
  test.each(["PpGateRegisterToWatch", "PpGateCreateFreeAccount", "PpGateHaveAccount", "PpGateUnavailable"])(
    "%s resolves in en and pl",
    (key) => {
      const en = i18n.getFixedT("en")(key);
      const pl = i18n.getFixedT("pl")(key);
      expect(en).not.toBe(key);
      expect(pl).not.toBe(key);
      expect(pl).not.toBe(en);
    }
  );
});
