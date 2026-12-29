import { useTranslation } from "react-i18next";

// Admin-only tile controls, grouped top-right (the corner a cart would use — but an admin never sees a
// cart, so it's free): ★ featured toggle, ✎ edit, 🗑 delete. Every button preventDefault+stopPropagation
// so clicking an icon never triggers the poster link (never starts playback / opens the player behind a
// dialog). Uses the shared .mh-card-actions / .mh-card-act styling (myhub.css). Rendered only for admins.
const AdminTileOverlay = ({ video, featured, isPromo, canBePromo, onToggleFeatured, onTogglePromo, onEdit, onDelete, busy }) => {
  const { t } = useTranslation();
  const stop = (fn) => (e) => {
    e.preventDefault();
    e.stopPropagation();
    fn();
  };
  // Mark is disabled for buyable films (mirrors the server 409 rule); a tooltip says why. Unmark is always
  // available on a promo tile. Only rendered when a handler is supplied.
  const promoDisabled = !isPromo && canBePromo === false;
  const promoTitle = isPromo
    ? t("MhUnpromo")
    : promoDisabled
    ? t("MhPromoBlockedPriced")
    : t("MhPromo");
  return (
    <div className="mh-card-actions">
      {onTogglePromo && (
        <button
          type="button"
          className={`mh-card-act promo${isPromo ? " on" : ""}`}
          disabled={busy || promoDisabled}
          onClick={stop(() => onTogglePromo(video))}
          aria-pressed={!!isPromo}
          aria-label={promoTitle}
          title={promoTitle}
        >
          📢
        </button>
      )}
      <button
        type="button"
        className={`mh-card-act star${featured ? " on" : ""}`}
        disabled={busy}
        onClick={stop(() => onToggleFeatured(video))}
        aria-pressed={featured}
        aria-label={featured ? t("MhUnfeature") : t("MhFeature")}
        title={featured ? t("MhUnfeature") : t("MhFeature")}
      >
        {featured ? "★" : "☆"}
      </button>
      <button
        type="button"
        className="mh-card-act"
        onClick={stop(() => onEdit(video))}
        aria-label={t("MhEdit")}
        title={t("MhEdit")}
      >
        ✎
      </button>
      <button
        type="button"
        className="mh-card-act del"
        onClick={stop(() => onDelete(video))}
        aria-label={t("DeleteVideo")}
        title={t("DeleteVideo")}
      >
        🗑
      </button>
    </div>
  );
};

export default AdminTileOverlay;
