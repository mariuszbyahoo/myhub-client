import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useAuth } from "../Account/AuthContext";

// The viewer's subscription status, with the subscribe button while they have no full access.
const SubscriptionBand = ({ isAdmin, hasSubscription }) => {
  const { t } = useTranslation();
  const { isAuthenticated, isAwaitingForSubscription, subscriptionEndDateLocal } = useAuth();

  const status = () => {
    if (!isAuthenticated) return t("PpSubGuest");
    if (isAdmin) return t("MhAdminAccess");
    if (isAwaitingForSubscription) return t("PpSubAwaiting");
    if (subscriptionEndDateLocal) {
      return (
        <>
          {t("PpSubActive")} <strong>{subscriptionEndDateLocal.format("DD.MM.YYYY")}</strong>
        </>
      );
    }
    return t("PpSubInactive");
  };

  return (
    <div className="mh-sub-band">
      <span className="mh-sub-status">{status()}</span>
      {!isAdmin && !hasSubscription && (
        <Link className="mh-sub-btn" to="/subscribe">
          {t("PpSubscribe")}
        </Link>
      )}
    </div>
  );
};

export default SubscriptionBand;
