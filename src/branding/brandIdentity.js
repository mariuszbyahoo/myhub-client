import { useMemo } from "react";
import { usePublicConfig } from "../components/Config/PublicConfigContext";
import brand from "./brand";
import { useBranding } from "./BrandingProvider";

// WHO THIS SITE IS: name, logo, icon. The branding slice of GET /Settings/public answers it; ./brand (MyHub)
// is only the fallback for an instance that has not set the field.

/**
 * The slice's name and logo, each falling back to MyHub's. Pure.
 * An instance logo serves as the shell icon too, and never falls back to MyHub's picture when it fails to
 * load: consumers then show the site name.
 */
export function resolveBrandIdentity(branding) {
  const logo = branding?.logoUrl || null;
  return {
    siteName: branding?.siteName || brand.siteName,
    logo: logo || brand.logo,
    logoFallback: logo ? "" : brand.logoFallback,
    icon: logo || brand.icon,
  };
}

// Shown while the public config is still loading: nothing, rather than MyHub's name on somebody else's site.
const UNKNOWN = Object.freeze({ siteName: "", logo: "", logoFallback: "", icon: "" });

export function useBrandIdentity() {
  const { ready } = usePublicConfig();
  const { branding } = useBranding();
  return useMemo(() => (ready ? resolveBrandIdentity(branding) : UNKNOWN), [ready, branding]);
}

/**
 * Point the document's title and icons at the slice. nginx already writes them into the served shell when the
 * deploy configures it; this covers a site whose branding was set in the settings only. Fields the slice does
 * not set are left alone, so a default instance's <head> is never touched.
 */
export function applyBrandingHead(doc, branding) {
  if (branding?.siteName) doc.title = branding.siteName;
  const setLink = (rel, href) => {
    if (!href) return;
    let link = doc.head.querySelector(`link[rel="${rel}"]`);
    if (!link) {
      link = doc.createElement("link");
      link.rel = rel;
      doc.head.appendChild(link);
    }
    if (link.getAttribute("href") !== href) link.setAttribute("href", href);
  };
  setLink("icon", branding?.faviconUrl);
  setLink("apple-touch-icon", branding?.appleTouchIconUrl);
}
