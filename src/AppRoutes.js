import { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { ErrorBoundary } from "react-error-boundary";
import { useAuth } from "./components/Account/AuthContext";
import FilmUpload from "./components/FilmUpload";
import Player from "./components/Player";
import SignInLandingComponent from "./components/Account/SignInLandingComponent";
import ProtectedComponent from "./components/Routes/ProtectedComponent";
import AuthErrorComponent from "./components/Account/AuthError";
import FilmEditor from "./components/FilmEditor";
import LogoutComponent from "./components/Account/LogoutComponent";
import UsersList from "./components/UsersList";
import StripeOnboardingReturn from "./components/Stripe/StripeOnboardingReturn";
import StripeOnboardingRefresh from "./components/Stripe/StripeOnboardingRefresh";
import { LEGACY_STRIPE_ONBOARDING_REFRESH_PATH, STRIPE_ONBOARDING_REFRESH_PATH } from "./components/Stripe/onboardingLink";
import StripeProductsDashboardComponent from "./components/Stripe//Dashboard/StripeProductsDashboard";
import SubscribeComponent from "./components/Stripe/Subscribe/SubscribeComponent";
import SuccessComponent from "./components/Stripe/Subscribe/SuccessComponent";
import CancelComponent from "./components/Stripe/Subscribe/CancelComponent";
import AboutEditorComponent from "./components/About/AboutEditorComponent";
import RegulationsComponent from "./components/Regulations/RegulationsComponent";
import PrivacyPolicyComponent from "./components/PrivacyPolicy/PrivacyPolicyComponent";
import RegulationsEditorComponent from "./components/Regulations/RegulationsEditorComponent";
import PrivacyPolicyEditorComponent from "./components/PrivacyPolicy/PrivacyPolicyEditorComponent";
import MyContentPage from "./components/Payments/MyContentPage";
import CollectionsCatalog from "./components/Collections/CollectionsCatalog";
import CollectionPage from "./components/Collections/CollectionPage";
import CoursesRoute from "./components/Collections/CoursesRoute";
import LibraryHome from "./components/Library/LibraryHome";
import WatchlistPage from "./components/Engagement/WatchlistPage";
import PagesAdmin from "./components/Pages/PagesAdmin";
import PageViewRoute from "./components/Pages/render/PageViewRoute";
import AboutView from "./components/Pages/render/AboutView";
import LoginLanding from "./components/Account/LoginLanding";
import accountRoutes from "./components/Account/accountRoutes";

function fallbackRender({ error, resetErrorBoundary }) {
  return (
    <div role="alert">
      <p>Something went wrong:</p>
      <pre style={{ color: "red" }}>{error.message}</pre>
    </div>
  );
}

// Full-page (hard) redirect: leaves the SPA via window.location so the target is served by the
// engine/Traefik server-side, NOT soft-navigated inside React Router. Used for the root -> /about
// hop (the hub is engine-rendered) — a React Router <Navigate> would keep the user in the SPA.
function HardRedirect({ to }) {
  useEffect(() => {
    window.location.replace(to);
  }, [to]);
  return null;
}

// Auth-aware root (page-types phase 4). While auth resolves we render nothing (no flash). Once resolved:
// an AUTHENTICATED visitor soft-navigates into the app home (/library); an ANONYMOUS visitor RENDERS the
// About view IN PLACE — the URL stays the bare domain, NO redirect, no full-page reload (About is now an
// in-app CSR page). /showcase stays a standalone MarketingSsr flyer, reachable only by direct link.
function RootRedirect() {
  const { isAuthenticated, authResolved } = useAuth();
  const navigate = useNavigate();
  useEffect(() => {
    if (authResolved && isAuthenticated) navigate("/library", { replace: true });
  }, [authResolved, isAuthenticated, navigate]);
  if (!authResolved || isAuthenticated) return null; // resolving, or navigating to /library
  return <AboutView />;                               // anonymous -> About rendered in place at "/"
}

const AppRoutes = [
  {
    // Root is auth-aware: authenticated -> app home (/library) via in-SPA nav; anonymous -> About
    // rendered IN PLACE (no redirect, URL stays "/"). /showcase remains engine-served (MarketingSsr).
    index: true,
    element: <RootRedirect />,
  },
  {
    // Login entry for the engine hub (/about "Log in" links here). Kicks off the PKCE login() on mount
    // — the marketing page can't start it itself (the PKCE cookie names are SPA-build-only).
    path: "/login",
    element: (
      <ErrorBoundary
        fallbackRender={fallbackRender}
        onReset={(details) => {
          console.log("ErrorBoundary onReset: ", details);
        }}
      >
        <LoginLanding />
      </ErrorBoundary>
    ),
  },
  {
    // The library (MyHubLibraryHome for myhub) kept reachable at an explicit path so the redirect above
    // doesn't orphan it.
    path: "/library",
    element: (
      <ErrorBoundary
        fallbackRender={fallbackRender}
        onReset={(details) => {
          console.log("ErrorBoundary onReset: ", details);
        }}
      >
        <LibraryHome />
      </ErrorBoundary>
    ),
  },
  {
    // About, reclassified to an IN-APP CSR page (phase 4): the SPA renders it inside the shell (left nav
    // kept), reusing the Section Engine doc via <AboutView>. URL stays /about so existing links work. The
    // Traefik marketing /about route is removed out-of-band, so a hard load of /about falls through to the
    // SPA (deploy this build FIRST, then remove the Traefik route — never leave /about with no handler).
    path: "/about",
    element: (
      <ErrorBoundary
        fallbackRender={fallbackRender}
        onReset={(details) => {
          console.log("ErrorBoundary onReset: ", details);
        }}
      >
        <AboutView />
      </ErrorBoundary>
    ),
  },
  {
    // In-app CSR Section Engine page (page-types redesign). Anonymous-reachable; renders inside the app
    // shell via <Layout>. Flat /p/:slug for un-categorized pages; PageView resolves by slug and redirects
    // to the canonical URL when needed (phase 5).
    path: "/p/:slug",
    element: (
      <ErrorBoundary
        fallbackRender={fallbackRender}
        onReset={(details) => {
          console.log("ErrorBoundary onReset: ", details);
        }}
      >
        <PageViewRoute />
      </ErrorBoundary>
    ),
  },
  {
    // Category-nested in-app page (phase 5): /p/:category/:slug. Slug is globally unique, so PageView still
    // resolves by slug; the category segment is structural. A wrong/absent segment is corrected by the
    // canonical redirect in PageView.
    path: "/p/:category/:slug",
    element: (
      <ErrorBoundary
        fallbackRender={fallbackRender}
        onReset={(details) => {
          console.log("ErrorBoundary onReset: ", details);
        }}
      >
        <PageViewRoute />
      </ErrorBoundary>
    ),
  },
  {
    path: "/regulations",
    element: (
      <ErrorBoundary
        fallbackRender={fallbackRender}
        onReset={(details) => {
          console.log("ErrorBoundary onReset: ", details);
        }}
      >
        <RegulationsComponent />
      </ErrorBoundary>
    ),
  },
  {
    path: "/regulationsEditor",
    element: (
      <ErrorBoundary
        fallbackRender={fallbackRender}
        onReset={(details) => {
          console.log("ErrorBoundary onReset: ", details);
        }}
      >
        <ProtectedComponent accessFor="ADMIN">
          <RegulationsEditorComponent />
        </ProtectedComponent>
      </ErrorBoundary>
    ),
  },
  {
    path: "/privacy-policy",
    element: (
      <ErrorBoundary
        fallbackRender={fallbackRender}
        onReset={(details) => {
          console.log("ErrorBoundary onReset: ", details);
        }}
      >
        <PrivacyPolicyComponent />
      </ErrorBoundary>
    ),
  },
  {
    path: "/privacyPolicyEditor",
    element: (
      <ErrorBoundary
        fallbackRender={fallbackRender}
        onReset={(details) => {
          console.log("ErrorBoundary onReset: ", details);
        }}
      >
        <ProtectedComponent accessFor="ADMIN">
          <PrivacyPolicyEditorComponent />
        </ProtectedComponent>
      </ErrorBoundary>
    ),
  },
  {
    // Section Engine admin editor (L3b) — drives the live /admin/pages backend. Admin-gated.
    path: "/admin/pages",
    element: (
      <ErrorBoundary
        fallbackRender={fallbackRender}
        onReset={(details) => {
          console.log("ErrorBoundary onReset: ", details);
        }}
      >
        <ProtectedComponent accessFor="ADMIN">
          <PagesAdmin />
        </ProtectedComponent>
      </ErrorBoundary>
    ),
  },
  {
    path: "/aboutEditor",
    element: (
      <ErrorBoundary
        fallbackRender={fallbackRender}
        onReset={(details) => {
          console.log("ErrorBoundary onReset: ", details);
        }}
      >
        <ProtectedComponent accessFor="ADMIN">
          <AboutEditorComponent />
        </ProtectedComponent>
      </ErrorBoundary>
    ),
  },
  // ONE post-purchase screen, reached by two paths. Stripe's success_url is built server-side
  // (StripePaymentProviderBase: /success for an immediate subscription, /ordersuccess for a deferred
  // order and for every one-time content purchase), so both URLs stay live — existing Stripe
  // redirects and bookmarked links must not 404. Neither carries a cooling-off flag any more:
  // SuccessComponent decides from the instance's mode and the buyer's own entitlement data. Before
  // KAN-29 the promise was a property of which URL you landed on, which meant a one-time content
  // purchase on an instance with cooling-off OFF still promised a 14-day withdrawal window.
  {
    path: "/success",
    element: (
      <ErrorBoundary
        fallbackRender={fallbackRender}
        onReset={(details) => {
          console.log("ErrorBoundary onReset: ", details);
        }}
      >
        <SuccessComponent />
      </ErrorBoundary>
    ),
  },
  {
    path: "/ordersuccess",
    element: (
      <ErrorBoundary
        fallbackRender={fallbackRender}
        onReset={(details) => {
          console.log("ErrorBoundary onReset: ", details);
        }}
      >
        <SuccessComponent />
      </ErrorBoundary>
    ),
  },
  {
    path: "/cancel",
    element: (
      <ErrorBoundary
        fallbackRender={fallbackRender}
        onReset={(details) => {
          console.log("ErrorBoundary onReset: ", details);
        }}
      >
        <ProtectedComponent>
          <CancelComponent />
        </ProtectedComponent>
      </ErrorBoundary>
    ),
  },
  {
    path: "/subscribe",
    element: (
      <ErrorBoundary
        fallbackRender={fallbackRender}
        onReset={(details) => {
          console.log("ErrorBoundary onReset: ", details);
        }}
      >
        <SubscribeComponent />
      </ErrorBoundary>
    ),
  },
  {
    path: "/stripeOnboardingReturn",
    element: (
      <ErrorBoundary
        fallbackRender={fallbackRender}
        onReset={(details) => {
          console.log("ErrorBoundary onReset: ", details);
        }}
      >
        <ProtectedComponent accessFor="ADMIN">
          <StripeOnboardingReturn />
        </ProtectedComponent>
      </ErrorBoundary>
    ),
  },
  {
    path: "/stripeProductsDashboard",
    element: (
      <ErrorBoundary
        fallbackRender={fallbackRender}
        onReset={(details) => {
          console.log("ErrorBoundary onReset: ", details);
        }}
      >
        <ProtectedComponent accessFor="ADMIN">
          <StripeProductsDashboardComponent />
        </ProtectedComponent>
      </ErrorBoundary>
    ),
  },
  {
    path: "/users-list",
    element: (
      <ErrorBoundary
        fallbackRender={fallbackRender}
        onReset={(details) => {
          console.log("ErrorBoundary onReset: ", details);
        }}
      >
        <ProtectedComponent accessFor="ADMIN">
          <UsersList />
        </ProtectedComponent>
      </ErrorBoundary>
    ),
  },
  {
    path: "/player/:id",
    element: (
      <ErrorBoundary
        fallbackRender={fallbackRender}
        onReset={(details) => {
          console.log("ErrorBoundary onReset: ", details);
        }}
      >
        <Player />
      </ErrorBoundary>
    ),
  },
  {
    // KAN-166: the signed-in viewer's saved videos (paged). Anonymous -> sign in.
    path: "/watchlist",
    element: (
      <ErrorBoundary
        fallbackRender={fallbackRender}
        onReset={(details) => {
          console.log("ErrorBoundary onReset: ", details);
        }}
      >
        <ProtectedComponent>
          <WatchlistPage />
        </ProtectedComponent>
      </ErrorBoundary>
    ),
  },
  {
    path: "/my-content",
    element: (
      <ErrorBoundary
        fallbackRender={fallbackRender}
        onReset={(details) => {
          console.log("ErrorBoundary onReset: ", details);
        }}
      >
        <MyContentPage />
      </ErrorBoundary>
    ),
  },
  {
    // Public course catalogue: collections sold as a unit. Anyone can browse; checkout is gated.
    path: "/collections",
    element: (
      <ErrorBoundary
        fallbackRender={fallbackRender}
        onReset={(details) => {
          console.log("ErrorBoundary onReset: ", details);
        }}
      >
        <CoursesRoute>
          <CollectionsCatalog />
        </CoursesRoute>
      </ErrorBoundary>
    ),
  },
  {
    // A single course: its videos + "Buy the whole course" CTA (<BuyButton targetType={1}>).
    path: "/collections/:id",
    element: (
      <ErrorBoundary
        fallbackRender={fallbackRender}
        onReset={(details) => {
          console.log("ErrorBoundary onReset: ", details);
        }}
      >
        <CoursesRoute>
          <CollectionPage />
        </CoursesRoute>
      </ErrorBoundary>
    ),
  },
  {
    path: "/editor/:id",
    element: (
      <ErrorBoundary
        fallbackRender={fallbackRender}
        onReset={(details) => {
          console.log("ErrorBoundary onReset: ", details);
        }}
      >
        <ProtectedComponent accessFor="ADMIN">
          <FilmEditor />
        </ProtectedComponent>
      </ErrorBoundary>
    ),
  },
  {
    path: "/films-upload",
    element: (
      <ErrorBoundary
        fallbackRender={fallbackRender}
        onReset={(details) => {
          console.log("ErrorBoundary onReset: ", details);
        }}
      >
        <ProtectedComponent accessFor="ADMIN">
          <FilmUpload />
        </ProtectedComponent>
      </ErrorBoundary>
    ),
  },
  {
    path: "/logout",
    element: (
      <ErrorBoundary
        fallbackRender={fallbackRender}
        onReset={(details) => {
          console.log("ErrorBoundary onReset: ", details);
        }}
      >
        <LogoutComponent />
      </ErrorBoundary>
    ),
  },
  {
    path: "sign-in-landing",
    element: (
      <ErrorBoundary
        fallbackRender={fallbackRender}
        onReset={(details) => {
          console.log("ErrorBoundary onReset: ", details);
        }}
      >
        <SignInLandingComponent />
      </ErrorBoundary>
    ),
  },
  {
    path: "auth-error",
    element: <AuthErrorComponent />,
  },
  ...[STRIPE_ONBOARDING_REFRESH_PATH, LEGACY_STRIPE_ONBOARDING_REFRESH_PATH].map((path) => ({
    path,
    element: (
      <ErrorBoundary fallbackRender={fallbackRender}>
        <ProtectedComponent accessFor="ADMIN">
          <StripeOnboardingRefresh />
        </ProtectedComponent>
      </ErrorBoundary>
    ),
  })),
  // /account/* and /error screens.
  ...accountRoutes(),
];

export default AppRoutes;
