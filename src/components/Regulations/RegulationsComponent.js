import { useEffect, useState } from "react";
import { useAuth } from "../Account/AuthContext";
import DOMPurify from "dompurify";
import MyHubContentPage from "../MyHub/MyHubContentPage";
import { useTranslation } from "react-i18next";
import { hasUnfilledPlaceholders } from "../legalPlaceholders";
import { apiFetch } from "../Helpers/apiFetch";
import runtimeConfig from "../../runtimeConfig";

const RegulationsComponent = () => {
  const { t } = useTranslation();
  const [regulationsHtml, setRegulationsHtml] = useState(undefined);
  const [isLoading, setIsLoading] = useState(true);
  const { userRole, isAuthenticated } = useAuth();
  useEffect(() => {
    fetchData();
  }, [userRole, isAuthenticated]);

  async function fetchData() {
    setIsLoading(true);
    const apiResponse = await apiFetch(
      `https://${runtimeConfig.apiAddress}/regulations/regulations`
    );
    if (apiResponse.ok && apiResponse.status === 200) {
      var jsonRes = await apiResponse.json();
      const sanitizedHTML = DOMPurify.sanitize(jsonRes.htmlContent);
      setRegulationsHtml(sanitizedHTML);
    } else if (apiResponse.status === 204) {
      setRegulationsHtml(undefined);
    } else {
      console.error("Unexpected error occured, contact vendor");
    }
    setIsLoading(false);
  }

  const unfilled = hasUnfilledPlaceholders(regulationsHtml);

  const isAdmin =
    isAuthenticated && (userRole === "ADMIN" || userRole === "admin");
  return (
    <MyHubContentPage
      title={t("Regulations")}
      html={unfilled ? undefined : regulationsHtml}
      isLoading={isLoading}
      editRoute="/regulationsEditor"
      isAdmin={isAdmin}
      fallback={<p>{t(unfilled ? "LegalSellerPending" : "RegulationsAdminPrompt")}</p>}
    />
  );
};

export default RegulationsComponent;
