import { ACCOUNT_PATHS } from "../../../account";
import { usePublicConfig } from "../../Config/PublicConfigContext";
import { isUnsafe, resolveLink } from "../../../linkRules";
import DocLink from "./DocLink";

/** Where a section's button goes: the same answers as the API's CtaLinkResolver. `mode` is the enum's name. */
export function resolveCta(cta, paymentsEnabled) {
  switch (cta.mode) {
    case "Register":
      return { href: ACCOUNT_PATHS.register, external: false };
    case "Subscribe":
      // With payments off there is nothing to subscribe to.
      return { href: paymentsEnabled ? "/subscribe" : ACCOUNT_PATHS.register, external: false };
    case "ScrollToSection":
      return { href: `#${cta.sectionAnchor || ""}`, external: false };
    default:
      // A draft older than the link rules may hold a target that is neither a link nor unsafe: leave it as typed.
      return resolveLink(cta.target)
        ?? (cta.target && !isUnsafe(cta.target) ? { href: cta.target, external: true } : { href: "#", external: false });
  }
}

export default function CtaButton({ cta }) {
  const { config } = usePublicConfig();
  if (!cta || !cta.label) return null;
  return <DocLink className="pt-btn" link={resolveCta(cta, config?.paymentsEnabled === true)}>{cta.label}</DocLink>;
}

/** The same call to action drawn as a text link: the secondary action next to a button. */
export function CtaLink({ cta }) {
  const { config } = usePublicConfig();
  if (!cta || !cta.label) return null;
  return <DocLink className="pt-ui pt-linkbtn" link={resolveCta(cta, config?.paymentsEnabled === true)}>{cta.label}</DocLink>;
}
