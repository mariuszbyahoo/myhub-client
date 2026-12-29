import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

const CancelComponent = () => {
  const { t } = useTranslation();

  return (
    <div className="mh-status-wrap">
      <div className="mh-status-card">
        <div className="mh-status-icon warn" aria-hidden="true">✕</div>
        <div className="mh-status-title">{t("MhPaymentCanceledTitle")}</div>
        <div className="mh-status-msg">{t("MhPaymentCanceledMsg")}</div>
        <div className="mh-info" style={{ textAlign: "left", margin: "20px 0 0" }}>
          <span className="mh-info-ico" aria-hidden="true">ℹ</span>
          <span className="mh-info-txt">{t("MhPaymentCanceledInfo")}</span>
        </div>
        <Link className="mh-status-btn" to="../subscribe">{t("MhTryAgain")}</Link>
        <Link className="mh-status-back" to="../library">{t("MhBackToLibrary")}</Link>
      </div>
    </div>
  );
};

export default CancelComponent;
