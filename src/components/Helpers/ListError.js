import { useTranslation } from "react-i18next";

// Shared error state for a list that failed/timed out to load — a clear message + a Retry button, so a
// hung or failed API call never leaves an infinite spinner (the 2026-07-28 origin incident). onRetry
// re-runs the loader.
const ListError = ({ onRetry }) => {
  const { t } = useTranslation();
  return (
    <div className="mh-empty" role="alert">
      <div>{t("MhLoadFailed")}</div>
      <button type="button" className="mh-sub-btn" style={{ marginTop: 12 }} onClick={onRetry}>
        {t("MhRetry")}
      </button>
    </div>
  );
};

export default ListError;
