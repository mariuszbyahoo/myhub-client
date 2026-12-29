import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../Account/AuthContext";
import DOMPurify from "dompurify";
import MyHubContentPage from "../MyHub/MyHubContentPage";
import PromoCarousel from "./PromoCarousel";
import { t } from "i18next";
import { apiFetch } from "../Helpers/apiFetch";
import runtimeConfig from "../../runtimeConfig";

const AboutComponent = () => {
  const { userRole, isAuthenticated } = useAuth();
  const [aboutContent, setAboutContent] = useState("");
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    async function fetchAboutData() {
      setIsLoading(true);
      try {
        const apiResponse = await apiFetch(
          `https://${runtimeConfig.apiAddress}/About`
        );
        const aboutResponseJson = await apiResponse.json();
        const sanitizedHTML = DOMPurify.sanitize(aboutResponseJson.innerHTML); // Replace 'yourHtmlField' with your actual JSON field
        setAboutContent(sanitizedHTML);
      } catch (error) {
        console.error(error);
      }
      setIsLoading(false);
    }
    fetchAboutData();
  }, []);

  const isAdmin =
    isAuthenticated && (userRole === "ADMIN" || userRole === "admin");
  return (
    <>
      {/* Promo carousel above the sales copy — renders nothing when there are no promo films. */}
      <PromoCarousel />
      <MyHubContentPage
        title={t("About")}
        html={aboutContent}
        isLoading={isLoading}
        editRoute="/aboutEditor"
        isAdmin={isAdmin}
        hideTitle
        editIconOnly
        fallback={
          <p>
            Login using admin account to add here some brief explanation of your
            content for new viewers.
          </p>
        }
      />
    </>
  );
};

export default AboutComponent;
