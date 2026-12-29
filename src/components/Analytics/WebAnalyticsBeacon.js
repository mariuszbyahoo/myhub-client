import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { isEmailLinkPath } from "../../account";
import { usePublicConfig } from "../Config/PublicConfigContext";

// ─────────────────────────────────────────────────────────────────────────────────────────────────
// THE WEB-ANALYTICS BEACON (KAN-65, milestone B of the Umami epic).
//
// WHY THIS IS A REACT COMPONENT AND NOT A LINE IN index.html: the SPA is built by CRA and served as
// static files by nginx. The served index.html is a BUILD artifact — one file baked at image-build
// time and shared by every instance — and nothing rewrites it at container start. The host and website
// id are per-instance settings, so the only moment they are knowable is at runtime, after
// GET /Settings/public has answered. Runtime document.head injection is therefore the mechanism, not
// a workaround for one.
//
// WHAT IT EMITS: Umami's standard tag, and nothing else.
//     <script defer src="https://{host}/script.js" data-website-id="{websiteId}"></script>
// Page views only. No custom events are emitted anywhere in the SPA — this is a passive beacon.
// ─────────────────────────────────────────────────────────────────────────────────────────────────

/**
 * The id the injected tag carries. Stable and unique so the "did we already inject?" question is
 * answered by the DOM itself rather than by React state, which does not survive the provider
 * re-rendering or a StrictMode double-mount.
 */
export const BEACON_ELEMENT_ID = "umami-analytics";

/**
 * The pure half: what should be in document.head for this config, if anything. Separated from the
 * effect so the "present iff enabled" rule — the whole acceptance criterion of this ticket — is
 * testable without a DOM or a render.
 *
 * Returns null for "inject nothing", which is the answer for every case except a fully configured,
 * server-enabled Umami with no outstanding consent requirement.
 */
export function umamiBeaconSpec(webAnalytics) {
  // `enabled` is the ONE flag the SPA gates on, and it is computed server-side by
  // WebAnalyticsPolicy.IsEnabled (provider selected AND both of its values present). Strict === true:
  // a backend older than KAN-62 sends no webAnalytics slice at all.
  if (webAnalytics?.enabled !== true) return null;

  // Checked SEPARATELY from `enabled` rather than trusted through it. Today the backend only sets
  // enabled for Umami, so this is redundant — but the design reserves GA4 and Plausible, and the day
  // a second provider sets the same flag, gating on `enabled` alone would emit an UMAMI tag for it.
  // This function knows how to build exactly one provider's tag and says so.
  if (webAnalytics.mode !== "Umami") return null;

  // CONSENT. Tri-state: null means "the provider's own default", and Umami's is false because it is
  // cookieless and stores nothing on the visitor's device — so the common path injects freely and only
  // an operator's explicit `true` withholds.
  //
  // `true` means the beacon simply never loads. Silence is the only honest reading of "consent is
  // required and none was given", and no consent signal this check could accept exists yet.
  //
  // NOT wired to components/ConsentContext/ConsentContext.js, which does exist. That is an ACCEPT-ONLY
  // cookie notice: it has no decline path, so it records that a banner was dismissed rather than that a
  // choice was made, and it is scoped to cookies while Umami sets none. Treating a dismissed cookie
  // notice as analytics consent would be a legal claim this code is not entitled to make. Wiring it up
  // is also mechanically blocked today — ConsentProvider is mounted inside Layout, well below this
  // component, which has to sit outside AuthProvider to see logged-out visitors. A future consent
  // ticket owns both halves: a real grant/deny signal, and lifting it to app root.
  if (webAnalytics.requiresConsent === true) return null;

  // Defensive, not redundant with `enabled`: the settings blob is jsonb an operator can hand-edit and
  // provisioning writes directly, so "enabled with a blank host" is reachable without ever passing
  // through the controller's validation. A tag built from it would point at https://undefined/script.js.
  //
  // Only PRESENCE is checked here. The SHAPE of a host (bare hostname, no scheme/path/port) is owned
  // by WebAnalyticsPolicy server-side and re-implementing that regex in a third place would create
  // one more copy to drift.
  const { host, websiteId } = webAnalytics;
  if (!host || !websiteId) return null;

  return { src: `https://${host}/script.js`, websiteId };
}

/**
 * Mounts the beacon. Renders nothing — it exists purely for its effect, which is why it sits at app
 * root next to the providers rather than inside any screen.
 *
 * It must live OUTSIDE AuthProvider: the overwhelming majority of page views this counts are by
 * logged-out visitors, and a beacon that only fires for authenticated users measures the wrong site.
 */
const WebAnalyticsBeacon = () => {
  const { config } = usePublicConfig();
  const { pathname } = useLocation();
  const spec = umamiBeaconSpec(config?.webAnalytics);

  // Depend on the two PRIMITIVES rather than on `spec`, which is a fresh object on every render and
  // would re-run this effect forever.
  const src = spec?.src ?? null;
  const websiteId = spec?.websiteId ?? null;

  // EMAIL-LINK ROUTES (razor-removal design §2.6): /account/confirm-email and friends carry a one-time code
  // in their query string. The beacon is not loaded while one of them is on screen, so a visitor arriving
  // from an email link sends no page view at all. If the visitor later navigates to another route, the
  // beacon loads there as usual (by then the screen has already stripped the code from the URL).
  const onEmailLinkRoute = isEmailLinkPath(pathname);

  useEffect(() => {
    if (!src || !websiteId || onEmailLinkRoute) return;

    // The idempotency guard, and it reads the DOM on purpose. React StrictMode double-invokes effects
    // in development, and the public-config provider re-renders when the fetch resolves; both would
    // otherwise leave two identical tags in the head, which makes Umami count every view twice.
    if (document.getElementById(BEACON_ELEMENT_ID)) return;

    const script = document.createElement("script");
    script.id = BEACON_ELEMENT_ID;
    script.defer = true;
    script.src = src;
    script.setAttribute("data-website-id", websiteId);
    document.head.appendChild(script);

    // DELIBERATELY NO CLEANUP. Removing the node on unmount would not unload the analytics runtime it
    // already started, so it buys nothing — and under StrictMode's mount/unmount/remount it would tear
    // the tag down and re-add it, which is exactly the double-injection this guard exists to prevent.
    // The component unmounts only when the whole app does.
  }, [src, websiteId, onEmailLinkRoute]);

  return null;
};

export default WebAnalyticsBeacon;
