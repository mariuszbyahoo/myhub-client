import { useEffect, useState } from "react";
import { Button } from "@mui/material";
import { useTranslation } from "react-i18next";
import { useAuth } from "../Account/AuthContext";
import { authFetch } from "../Account/authSession";
import runtimeConfig from "../../runtimeConfig";
import useContentCheckout from "./useContentCheckout";

// Minimal one-time purchase button. Looks up the active ContentPrice that unlocks the given
// video/collection; if one exists, offers a "buy" that starts a one-time checkout and redirects to
// Stripe. Renders nothing when the target isn't individually purchasable. No claim flow.
// targetType: 0 = Video, 1 = Collection (matches ContentTargetType).
const BuyButton = ({ targetType, targetId, label, className }) => {
  const { t } = useTranslation();
  const { authResolved } = useAuth();
  const [priceId, setPriceId] = useState(null);
  const { buy, redirecting, dialogs } = useContentCheckout({ resolvePriceId: () => priceId, label });

  useEffect(() => {
    let active = true;
    const loadPrice = async () => {
      try {
        const res = await authFetch(
          `https://${runtimeConfig.apiAddress}/ContentPrices/for?targetType=${targetType}&targetId=${targetId}`,
          { credentials: "include" }
        );
        if (active && res.ok) {
          const data = await res.json();
          setPriceId(data.stripePriceId);
        }
      } catch (err) {
        // No purchasable price (or network error) => the button simply won't render.
      }
    };
    if (targetId) {
      loadPrice();
    }
    return () => {
      active = false;
    };
  }, [targetType, targetId]);

  if (!priceId) {
    return null;
  }

  return (
    <>
      <Button
        variant="contained"
        color="primary"
        className={className}
        // Dead until the auth check has SETTLED. isAuthenticated is false during hydration, so a click
        // in that window would read a logged-in buyer as anonymous and bounce them to the register form
        // — and registration, unlike login, is not idempotent. authResolved is set in a finally block,
        // so it always flips; the button never stays stuck.
        disabled={redirecting || !authResolved}
        onClick={buy}
        style={{ margin: "0.5rem" }}
      >
        {label || t("PpBuyAccess")}
      </Button>
      {dialogs}
    </>
  );
};

export default BuyButton;
