import { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Dialog } from "@mui/material";
import { useAuth } from "../Account/AuthContext";
import { ACCOUNT_PATHS } from "../../account";
import { captionKey } from "./access";
import { layoutVariant } from "../Config/branding";
import { TileCaption } from "./MyHubCard";
import { authFetch } from "../Account/authSession";
import runtimeConfig from "../../runtimeConfig";
import useContentCheckout from "../Payments/useContentCheckout";

// The BUY / LOCK tile — rendered ONLY when the viewer LACKS access to a gated video (so never for an
// admin, a subscriber-with-access, or an owner; the library home decides via hasAccessTo). Same shell as
// every tile (.mh-card / .mh-poster / .mh-card-body). Two states, decided by whether a one-time price
// exists: hasOneTimePrice -> cart overlay + buy modal; no price -> subscription-only poster + lock (click
// routes to the player gate). Caption is the shared derived key — never hardcoded. Server still gates.
//
// `density` (branding layout, KAN-125): Compact moves title + caption onto the poster, as on MyHubCard.
const MyHubPremiumTile = ({ video, density }) => {
  const { t } = useTranslation();
  const { isAuthenticated, login } = useAuth();
  const location = useLocation();
  const [open, setOpen] = useState(false);
  // Resolve the Stripe price id ON DEMAND (not on mount) — the films join gives us the amount to show
  // but not the priceId needed for checkout. Only a confirmed purchase pays the /ContentPrices/for cost.
  const resolvePriceId = async () => {
    const res = await authFetch(
      `https://${runtimeConfig.apiAddress}/ContentPrices/for?targetType=0&targetId=${video.id}`,
      { credentials: "include" }
    );
    return res.ok ? (await res.json())?.stripePriceId : null;
  };
  const { buy, redirecting, dialogs } = useContentCheckout({ resolvePriceId });

  const caption = t(captionKey(video));
  const compact = layoutVariant("density", density) === "Compact";
  const captionBlock = <TileCaption video={video} caption={caption} overlay={compact} />;
  const buyable = !!video.hasOneTimePrice;
  // Amount+currency ride along on the films join (video.oneTimePrice) — no per-tile fetch. This is what
  // killed the anonymous 401 storm: browsing no longer hits /ContentPrices/for. The stripePriceId needed
  // to actually CHECK OUT is resolved once the buyer confirms (resolvePriceId), not on mount.

  // Subscription-only (no one-time price): poster + subdued lock; clicking routes to the player, whose gate
  // offers subscribe (or sign-in). At rest the poster is fully visible; on hover the lock BRIGHTENS (no cart
  // — nothing to buy per-tile). Same --mh-hover-t timing as the play fade + card lift.
  if (!buyable) {
    return (
      <div className={`mh-card sub-only${compact ? " mh-card-compact" : ""}`}>
        <Link to={`/player/${video.id}`} className="mh-poster locked">
          {video.thumbnailUrl && (
            <img
              className="mh-poster-img"
              src={video.thumbnailUrl}
              alt=""
              loading="lazy"
              onError={(e) => { e.currentTarget.style.display = "none"; }}
            />
          )}
          <span className="mh-prem-lock" aria-hidden="true">🔒</span>
          {compact && captionBlock}
        </Link>
        {!compact && captionBlock}
      </div>
    );
  }

  // Display amount straight from the prop (immutable, delivered by the films join). Currency-aware but
  // the store is pln; fall back to a bare number if some other currency shows up.
  const otp = video.oneTimePrice;
  const zl =
    otp && otp.amount != null
      ? (otp.currency || "").toLowerCase() === "pln" || !otp.currency
        ? `${(otp.amount / 100).toFixed(2)} zł`
        : `${(otp.amount / 100).toFixed(2)} ${(otp.currency || "").toUpperCase()}`
      : "";

  return (
    <div className={`mh-card buyable${compact ? " mh-card-compact" : ""}`}>
      {/* Whole poster is the buy trigger. At rest: poster + subdued lock + persistent gold price. On hover:
          the lock fades out and the cart band fades in (right 25%), price stays — all on --mh-hover-t. */}
      <button
        className="mh-poster buy"
        aria-label={t("PpBuyAccess")}
        onClick={(e) => { e.preventDefault(); e.stopPropagation(); setOpen(true); }}
      >
        {video.thumbnailUrl && (
          <img
            className="mh-poster-img"
            src={video.thumbnailUrl}
            alt=""
            loading="lazy"
            onError={(e) => { e.currentTarget.style.display = "none"; }}
          />
        )}
        <span className="mh-prem-lock" aria-hidden="true">🔒</span>
        <span className="mh-cart-band" aria-hidden="true">
          <span className="mh-cart-ico">🛒</span>
        </span>
        {zl && <span className="mh-cart-price">{zl}</span>}
        {compact && captionBlock}
      </button>
      {!compact && captionBlock}

      <Dialog open={open} onClose={() => setOpen(false)} PaperProps={{ className: "mh-modal" }}>
        {isAuthenticated ? (
          <>
            <div className="mh-modal-poster">
              <span className="mh-modal-badge">PREMIUM</span>
              <button className="mh-modal-close" aria-label="Close" onClick={() => setOpen(false)}>✕</button>
            </div>
            <div className="mh-modal-body">
              <div className="mh-modal-title">{video.name}</div>
              <div className="mh-modal-desc">{t("MhLifetimeNote")}</div>
              <div className="mh-price-box">
                <span className="lbl">{t("MhOneTimePrice")}</span>
                <span className="amt">{zl}</span>
              </div>
              <div className="mh-modal-benefits">
                <div className="mh-modal-benefit"><span className="ok" aria-hidden="true">✓</span>{t("MhBuyBenefit1")}</div>
                <div className="mh-modal-benefit"><span className="ok" aria-hidden="true">✓</span>{t("MhBuyBenefit2")}</div>
              </div>
              <button className="mh-modal-btn" disabled={redirecting} onClick={buy}>
                <span aria-hidden="true">🛒</span>{t("MhBuyCta")} {zl}
              </button>
              <div className="mh-secure"><span aria-hidden="true">🔒</span>{t("MhSecureStripe")}</div>
            </div>
          </>
        ) : (
          <div style={{ position: "relative" }}>
            <button className="mh-modal-close" aria-label="Close" onClick={() => setOpen(false)}>✕</button>
            <div className="mh-modal-body center">
              <div className="mh-pitch-icon" aria-hidden="true">🔓</div>
              <div className="mh-modal-title">{t("MhUnlockTitle")}</div>
              <div className="mh-modal-desc">{t("MhUnlockDesc")}</div>
              <div className="mh-pitch-box">
                <div className="mh-pitch-row"><span className="ico" aria-hidden="true">▶</span>{t("MhPitch1")}</div>
                <div className="mh-pitch-row"><span className="ico" aria-hidden="true">◈</span>{t("MhPitch2")}</div>
                <div className="mh-pitch-row"><span className="ico" aria-hidden="true">✓</span>{t("MhPitch3")}</div>
              </div>
              <button className="mh-modal-btn" style={{ marginBottom: 10 }} onClick={() => { window.location = ACCOUNT_PATHS.register; }}>
                {t("MhCreateAccount")}
              </button>
              <div className="mh-pitch-alt">
                {t("MhHaveAccount")}{" "}
                <span className="lnk" onClick={() => login(location.pathname)}>{t("MhSignIn")}</span>
              </div>
            </div>
          </div>
        )}
      </Dialog>
      {dialogs}
    </div>
  );
};

export default MyHubPremiumTile;
