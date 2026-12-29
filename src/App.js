import { Layout } from "./components/Layout";
import { Route, Routes } from "react-router-dom";
import AppRoutes from "./AppRoutes";
import { registerAppRoutes } from "./components/Pages/render/DocLink";
import { AuthProvider } from "./components/Account/AuthContext";
import { PublicConfigProvider } from "./components/Config/PublicConfigContext";
import { AnnouncementsProvider } from "./components/Announcements/AnnouncementsContext";
import AnnouncementModal from "./components/Announcements/AnnouncementModal";
import WebAnalyticsBeacon from "./components/Analytics/WebAnalyticsBeacon";
import BrandingProvider from "./branding/BrandingProvider";
import BrandThemeProvider from "./branding/BrandThemeProvider";
import StartLanguage from "./branding/startLanguage";
import "./i18n";

registerAppRoutes(AppRoutes); // links in page documents: paths the app has no route for are full page loads

function App() {
  return (
    // Outside AuthProvider: /Settings/public is anonymous, and the purchase copy must be correct
    // before anyone logs in.
    <PublicConfigProvider>
      {/* Also outside AuthProvider, and for a stronger reason than the copy above: most of the page
          views this beacon counts are by logged-out visitors, so an analytics tag that waited for auth
          would measure a different site than the one people visit. Renders nothing. */}
      <WebAnalyticsBeacon />
      {/* The instance's start language (English when unset). Renders nothing. */}
      <StartLanguage />
      {/* Outside AuthProvider for the same reason: the per-instance theme (KAN-117) has to apply to
          logged-out visitors. The ONE root-level branding mount — anything theme-aware reads its
          resolved tokens through useBranding() rather than mounting its own. */}
      <BrandingProvider>
        {/* The MUI theme built from those same resolved tokens (KAN-115): MUI components colour
            themselves from the JS theme, not from the --c-* variables. */}
        <BrandThemeProvider>
          <AuthProvider>
            {/* INSIDE AuthProvider, unlike the public config: /api/announcements/active is authenticated
                and must not be requested until auth has settled. A boot-time authenticated request that
                loses that race comes back 401, and a 401 there has historically tripped a full
                re-authorize loop. See the header note in AnnouncementsContext.js. */}
            <AnnouncementsProvider>
              <Layout>
                <Routes>
                  {AppRoutes.map((route, index) => {
                    const { element, requireAuth, ...rest } = route;
                    return <Route key={index} {...rest} element={element} />;
                  })}
                </Routes>
              </Layout>
              {/* The "MyHub news" popup. Renders nothing at all when the feed is empty — the normal case.
                  Mounted at app level so it is not tied to one brand shell or to a single route. */}
              <AnnouncementModal />
            </AnnouncementsProvider>
          </AuthProvider>
        </BrandThemeProvider>
      </BrandingProvider>
    </PublicConfigProvider>
  );
}

export default App;
