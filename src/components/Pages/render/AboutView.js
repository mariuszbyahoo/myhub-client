import PageView from "./PageView";

// About, reclassified to an IN-APP CSR page (page-types phase 4): render the engine's published "about"
// doc through the shared <SectionRenderer>, inside the app shell (left nav kept). One component used by
// BOTH the /about SPA route and the anonymous bare-domain root (rendered in place, no redirect). URL stays
// /about (or "/") so existing links keep working.
export default function AboutView() {
  return <PageView slug="about" />;
}
