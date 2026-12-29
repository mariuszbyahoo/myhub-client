import React from "react";
import styles from "./Footer.module.css"; // Import your CSS module here
import { useTranslation } from "react-i18next";
import { useBranding } from "../branding/BrandingProvider";

const Footer = () => {
  const { t } = useTranslation();
  const { footer } = useBranding().branding;
  const classNames = `mh-footer ${styles.footer} ${styles.boxShadow}`;
  return (
    <footer className={classNames}>
      {footer?.cta && (
        <a href={footer.cta.url} className={styles.cta} target="_blank" rel="noopener noreferrer">
          {footer.cta.text}
        </a>
      )}
      <div className={styles.links}>
        <a href="/privacy-policy">{t("PrivacyPolicy")}</a>
        <a href="/regulations">{t("Regulations")}</a>
      </div>
    </footer>
  );
};

export default Footer;
