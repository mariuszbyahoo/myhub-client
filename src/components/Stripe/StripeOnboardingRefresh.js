import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Button, Typography } from "@mui/material";
import { useTranslation } from "react-i18next";
import { useAuth } from "../Account/AuthContext";
import { errorPath } from "../../account";
import { openStripeOnboarding } from "./onboardingLink";

// /admin/payments/onboarding-refresh (admin): Stripe sends the admin here when an onboarding link expired or
// was already used. The button gets a fresh link and goes straight back to Stripe. Opening the page requests
// nothing: anyone can link to it, and a request may create a Stripe account.
const StripeOnboardingRefresh = () => {
  // AuthContext exposes the role string, not an isAdmin flag (same test as AdminPanel).
  const { userRole } = useAuth();
  const isAdmin = String(userRole || "").toLowerCase() === "admin";
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [leaving, setLeaving] = useState(false);

  // ProtectedComponent renders its children once before it redirects a signed-in non-admin.
  if (!isAdmin) return null;

  const continueOnboarding = async () => {
    setLeaving(true);
    const result = await openStripeOnboarding();
    if (result.ok) return;
    setLeaving(false);
    // 401: the session ended, and AuthContext is already routing to /logout.
    if (result.status !== 401) navigate(errorPath(result.status));
  };

  return (
    <div style={{ textAlign: "center", padding: "2rem 1rem" }}>
      <Typography variant="h4" component="h1" gutterBottom>
        {t("StripeOnboardingExpiredTitle")}
      </Typography>
      <Typography gutterBottom>{t("StripeOnboardingExpiredBody")}</Typography>
      <Button variant="contained" disabled={leaving} onClick={continueOnboarding} style={{ marginTop: "1rem" }}>
        {t("ContinueStripeOnboarding")}
      </Button>
    </div>
  );
};

export default StripeOnboardingRefresh;
