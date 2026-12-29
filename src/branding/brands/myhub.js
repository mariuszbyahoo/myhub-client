// MyHub brand descriptor (the sole brand). Importing this module pulls in myhub.css. Asset URLs are
// PUBLIC paths (served from /branding/, staged by scripts/stage-brand-assets.js) so the backend Razor
// auth pages can also reference the same logo cross-origin.
import "../myhub.css";

const myhub = {
  key: "myhub",
  siteName: "MyHub",
  logo: "/branding/myhub-logo-cutout.svg", // full lockup (icon + wordmark) for auth/header
  logoFallback: "/branding/myhub-logo-cutout.svg",
  icon: "/branding/myhub-icon-cutout.svg", // cutout icon only (left of the "MyHub" text)
  accent: "#f5b60a",
};

export default myhub;
