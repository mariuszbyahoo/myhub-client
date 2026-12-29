// Central branding seam. MyHub is the sole brand (navy/gold); its values come from ./activeBrand
// (which imports myhub.css). A few text/colour values still accept a per-deployment REACT_APP_BRAND_*
// override.
import active from "./activeBrand";

const brand = {
  key: active.key,
  siteName: process.env.REACT_APP_BRAND_SITE_NAME || active.siteName,
  logo: process.env.REACT_APP_BRAND_LOGO || active.logo,
  logoFallback: process.env.REACT_APP_BRAND_LOGO_FALLBACK || active.logoFallback,
  icon: active.icon,
  accent: process.env.REACT_APP_BRAND_ACCENT || active.accent,
};

export default brand;
