import AnnouncementsSection from "./sections/AnnouncementsSection";
import BrandingColoursSection from "./sections/BrandingColoursSection";
import CommentsSection from "./sections/CommentsSection";
import CoolingOffSection from "./sections/CoolingOffSection";
import ModerationSection from "./sections/ModerationSection";
import CollectionsSection from "./sections/CollectionsSection";
import WebAnalyticsSection from "./sections/WebAnalyticsSection";
import PagesAdmin from "../Pages/PagesAdmin";
import UsersList from "../UsersList";

// ─────────────────────────────────────────────────────────────────────────────────────────────────
// THE ADMIN SECTION REGISTRY.
//
// The panel renders whatever is in this array; it knows nothing about any individual tool. To add an
// admin feature: write a component, add one entry here, done.
//
//   { id, label, icon, Component }
//
// Every section receives `onClose` so it can dismiss the panel; sections that don't need it ignore
// the prop.
//
// WHAT BELONGS HERE: tools that render correctly EMBEDDED in the tab panel — no router navigation of
// their own, no self-owned modal, and a flow layout rather than a fixed full-page one.
//   • Pages (PagesAdmin) — centered max-width:900px column, list⇄editor swap in place.
//   • Users (UsersList)  — plain flow list; its only navigate() is the /logout auth bail.
//
// WHAT DOES NOT: Film upload and Stripe live on their own SIDEBAR entries + routes
// (/films-upload, /stripeProductsDashboard). Film upload navigates the router itself (cancel/expiry)
// and runs long uploads; the Stripe dashboard opens its own MUI <Modal>s, which don't nest cleanly
// inside this one. They are full-page tools, so they stay full-page rather than being proxied
// through a launch card.
// ─────────────────────────────────────────────────────────────────────────────────────────────────
export const ADMIN_SECTIONS = [
  // "MyHub news" (KAN-56): CRUD over the announcement popup's feed. First tab because a maintenance
  // warning is usually authored under time pressure.
  { id: "announcements", label: "MyHub news", icon: "📣", Component: AnnouncementsSection },
  { id: "collections", label: "Collections", icon: "🎓", Component: CollectionsSection },
  // "Colours" (KAN-141): the palette half of branding — preset + token overrides, with live preview.
  // Site name, assets and layout join it under KAN-124.
  { id: "colours", label: "Colours", icon: "🎨", Component: BrandingColoursSection },
  { id: "comments", label: "Comments", icon: "💬", Component: CommentsSection },
  { id: "cooling-off", label: "Cooling-off", icon: "⏳", Component: CoolingOffSection },
  { id: "moderation", label: "Moderation", icon: "🚩", Component: ModerationSection },
  { id: "pages", label: "Pages", icon: "📄", Component: PagesAdmin },
  { id: "users", label: "Users", icon: "👥", Component: UsersList },
  // "Web analytics" (KAN-63): the opt-in Umami config. Last, and last for a reason — it is set once
  // at provisioning time and then never touched, unlike the tools above it.
  { id: "web-analytics", label: "Web analytics", icon: "📈", Component: WebAnalyticsSection },
];

export default ADMIN_SECTIONS;
