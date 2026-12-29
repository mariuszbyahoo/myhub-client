import { StrictMode } from "react";
import { act, render } from "@testing-library/react";
import { MemoryRouter, useNavigate } from "react-router-dom";
import WebAnalyticsBeacon, { BEACON_ELEMENT_ID, umamiBeaconSpec } from "./WebAnalyticsBeacon";
import { PublicConfigProvider } from "../Config/PublicConfigContext";

// KAN-65. The acceptance criterion for the whole ticket is one sentence: the script tag is present IFF
// the instance is enabled. Everything below is that sentence from a different angle — because the
// failure this guards is silent in both directions. A missing tag counts nothing and nobody notices
// for weeks; a tag on an instance that did not ask for one ships a third-party script to visitors.

const UMAMI = Object.freeze({
  mode: "Umami",
  host: "stats.example.com",
  websiteId: "0b1f2c3d-4e5f-6a7b-8c9d-0e1f2a3b4c5d",
  requiresConsent: false,
  enabled: true,
});

/** Every injected tag currently in the head — an ARRAY, so "exactly one" is assertable. */
const injectedTags = () => Array.from(document.head.querySelectorAll(`#${BEACON_ELEMENT_ID}`));

/**
 * Renders the beacon under a real PublicConfigProvider, using its `value` escape hatch so nothing is
 * fetched. `value` goes through normalizePublicConfig, exactly as a real response would — so these
 * tests exercise the normalisation and the injection together, which is how they run in production.
 */
const mount = (webAnalytics, { strict = false, path = "/library", extra = null } = {}) => {
  const tree = (
    <MemoryRouter initialEntries={[path]}>
      <PublicConfigProvider value={{ coolingOffMode: "None", webAnalytics }}>
        <WebAnalyticsBeacon />
        {extra}
      </PublicConfigProvider>
    </MemoryRouter>
  );
  return render(strict ? <StrictMode>{tree}</StrictMode> : tree);
};

afterEach(() => {
  document.head.querySelectorAll(`#${BEACON_ELEMENT_ID}`).forEach((node) => node.remove());
});

describe("what the beacon decides to inject", () => {
  test("a fully configured, enabled Umami gets Umami's standard tag", () => {
    mount(UMAMI);

    const tags = injectedTags();
    expect(tags).toHaveLength(1);
    expect(tags[0].tagName).toBe("SCRIPT");
    expect(tags[0].getAttribute("src")).toBe("https://stats.example.com/script.js");
    expect(tags[0].getAttribute("data-website-id")).toBe(UMAMI.websiteId);
    expect(tags[0].defer).toBe(true);
  });

  test("mode None injects nothing — the default every instance ships with", () => {
    mount({ ...UMAMI, mode: "None", enabled: false });
    expect(injectedTags()).toHaveLength(0);
  });

  test("nothing at all is injected when the config is absent or unparsable", () => {
    mount(undefined);
    expect(injectedTags()).toHaveLength(0);
  });
});

describe("the server's `enabled` flag is the gate", () => {
  test("enabled:false withholds the tag even when host and websiteId are both present", () => {
    mount({ ...UMAMI, enabled: false });
    expect(injectedTags()).toHaveLength(0);
  });

  // WebAnalyticsPolicy.IsEnabled already requires both values, so these bodies should be unreachable
  // through the controller. They are NOT unreachable in general: the settings blob is jsonb that
  // provisioning writes directly and an operator can hand-edit. A tag built from one of them would
  // request https://undefined/script.js, or send page views with no website id for Umami to file them
  // under — both worse than counting nothing.
  test("a missing host injects nothing, even if the server claims enabled", () => {
    mount({ ...UMAMI, host: null });
    expect(injectedTags()).toHaveLength(0);
    mount({ ...UMAMI, host: "   " });
    expect(injectedTags()).toHaveLength(0);
  });

  test("a missing websiteId injects nothing, even if the server claims enabled", () => {
    mount({ ...UMAMI, websiteId: null });
    expect(injectedTags()).toHaveLength(0);
    mount({ ...UMAMI, websiteId: "" });
    expect(injectedTags()).toHaveLength(0);
  });

  test("an enabled slice whose mode is not Umami gets no UMAMI tag", () => {
    // Guards the day a second provider is added: gating on `enabled` alone would emit Umami's tag for
    // whatever else set the flag.
    mount({ ...UMAMI, mode: "Plausible" });
    expect(injectedTags()).toHaveLength(0);
  });
});

describe("consent", () => {
  // Deliberately NOT satisfied by the existing accept-only cookie notice (ConsentContext) — see the
  // note in WebAnalyticsBeacon.js. Until a real grant/deny signal exists, true means no beacon.
  test("requiresConsent:true withholds injection — there is no consent signal in the SPA yet", () => {
    mount({ ...UMAMI, requiresConsent: true });
    expect(injectedTags()).toHaveLength(0);
  });

  test("the tri-state null means the provider's default, and Umami's is cookieless: it injects", () => {
    mount({ ...UMAMI, requiresConsent: null });
    expect(injectedTags()).toHaveLength(1);
  });
});

describe("idempotency", () => {
  test("a re-render does not add a second tag", () => {
    const { rerender } = mount(UMAMI);
    rerender(
      <MemoryRouter initialEntries={["/library"]}>
        <PublicConfigProvider value={{ coolingOffMode: "None", webAnalytics: UMAMI }}>
          <WebAnalyticsBeacon />
        </PublicConfigProvider>
      </MemoryRouter>
    );
    expect(injectedTags()).toHaveLength(1);
  });

  // StrictMode double-invokes effects in development. Without the getElementById guard this renders
  // two identical tags and Umami counts every page view twice — a bug that is invisible in the UI and
  // only shows up as quietly doubled numbers in the dashboard.
  test("a StrictMode double-mount does not add a second tag", () => {
    mount(UMAMI, { strict: true });
    expect(injectedTags()).toHaveLength(1);
  });

  test("mounting a second beacon alongside an existing tag is still exactly one tag", () => {
    mount(UMAMI);
    mount(UMAMI);
    expect(injectedTags()).toHaveLength(1);
  });
});

// RR-LW-03 (razor-removal design §2.6): email-link routes carry a one-time code in the query string, so
// the beacon must not load there — not even for a fully enabled instance.
describe("email-link routes", () => {
  test.each([
    "/account/confirm-email?userId=u1&code=secret",
    "/account/confirm-email",
    "/account/reset-password?code=secret",
    "/account/confirm-email-change?userId=u1&email=a%40b.c&code=secret",
  ])("nothing is injected on %s", (path) => {
    mount(UMAMI, { path });
    expect(injectedTags()).toHaveLength(0);
  });

  test("other account routes keep the beacon", () => {
    mount(UMAMI, { path: "/account/register" });
    expect(injectedTags()).toHaveLength(1);
  });

  test("leaving the email-link route for an ordinary one loads the beacon there", () => {
    let go;
    const Nav = () => {
      go = useNavigate();
      return null;
    };
    mount(UMAMI, { path: "/account/confirm-email?userId=u1&code=secret", extra: <Nav /> });
    expect(injectedTags()).toHaveLength(0);
    act(() => go("/library"));
    expect(injectedTags()).toHaveLength(1);
  });
});

// The pure half, asserted directly: it is what decides "inject or not", and it is cheaper to pin the
// decision here than to infer it from the DOM every time.
describe("umamiBeaconSpec", () => {
  test("builds the script URL from the bare host", () => {
    expect(umamiBeaconSpec(UMAMI)).toEqual({
      src: "https://stats.example.com/script.js",
      websiteId: UMAMI.websiteId,
    });
  });

  test("returns null for every off case", () => {
    expect(umamiBeaconSpec(undefined)).toBeNull();
    expect(umamiBeaconSpec(null)).toBeNull();
    expect(umamiBeaconSpec({})).toBeNull();
    expect(umamiBeaconSpec({ ...UMAMI, enabled: false })).toBeNull();
    expect(umamiBeaconSpec({ ...UMAMI, mode: "None" })).toBeNull();
    expect(umamiBeaconSpec({ ...UMAMI, host: null })).toBeNull();
    expect(umamiBeaconSpec({ ...UMAMI, websiteId: null })).toBeNull();
    expect(umamiBeaconSpec({ ...UMAMI, requiresConsent: true })).toBeNull();
  });
});
