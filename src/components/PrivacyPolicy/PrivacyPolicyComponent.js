import { useEffect, useState } from "react";
import { useAuth } from "../Account/AuthContext";
import DOMPurify from "dompurify";
import MyHubContentPage from "../MyHub/MyHubContentPage";
import { useTranslation } from "react-i18next";
import { hasUnfilledPlaceholders } from "../legalPlaceholders";
import { apiFetch } from "../Helpers/apiFetch";
import runtimeConfig from "../../runtimeConfig";

const PrivacyPolicyComponent = () => {
  const { t } = useTranslation();
  const [privacyPolicyHtml, setPrivacyPolicyHtml] = useState(undefined);
  const [isLoading, setIsLoading] = useState(true);
  const { userRole, isAuthenticated } = useAuth();
  useEffect(() => {
    fetchData();
  }, [userRole, isAuthenticated]);

  async function fetchData() {
    setIsLoading(true);
    const apiResponse = await apiFetch(
      `https://${runtimeConfig.apiAddress}/regulations/privacyPolicy`
    );
    if (apiResponse.ok && apiResponse.status === 200) {
      var jsonRes = await apiResponse.json();
      const sanitizedHTML = DOMPurify.sanitize(jsonRes.htmlContent);
      setPrivacyPolicyHtml(sanitizedHTML);
    } else if (apiResponse.status === 204) {
      setPrivacyPolicyHtml(undefined);
    } else {
      console.error("Unexpected error occured, contact vendor");
    }
    setIsLoading(false);
  }

  const unfilled = hasUnfilledPlaceholders(privacyPolicyHtml);

  const isAdmin =
    isAuthenticated && (userRole === "ADMIN" || userRole === "admin");
  return (
    <MyHubContentPage
      title={t("PrivacyPolicy")}
      html={unfilled ? undefined : privacyPolicyHtml}
      isLoading={isLoading}
      editRoute="/privacyPolicyEditor"
      isAdmin={isAdmin}
      fallback={<p>{t(unfilled ? "LegalSellerPending" : "PrivacyPolicyAdminPrompt")}</p>}
    />
  );
};

export default PrivacyPolicyComponent;
