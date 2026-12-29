import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import BuyButton from "../Payments/BuyButton";
import { authFetch } from "../Account/authSession";
import runtimeConfig from "../../runtimeConfig";

// Customer course page: one collection with its videos and a "Buy the whole course" CTA that reuses the
// existing <BuyButton targetType={1}> — a single purchase grants lifetime access to every video in the
// collection (the server resolves collection -> video). Anonymous-readable; BuyButton renders nothing
// when the course has no active price, so an un-priced/"coming soon" course still shows its videos.
const toZl = (minor) => (minor == null ? "" : (minor / 100).toFixed(2));

const CollectionPage = () => {
  const { t } = useTranslation();
  const { id } = useParams();
  const [collection, setCollection] = useState(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await authFetch(
          `https://${runtimeConfig.apiAddress}/Collections/${id}`,
          { credentials: "include" }
        );
        if (!active) return;
        if (res.status === 404) { setNotFound(true); }
        else if (res.ok) { setCollection(await res.json()); }
      } catch {
        // network error -> treat as not found below
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, [id]);

  if (loading) return <div className="mh-lib"><div className="mh-empty">{t("PpLoading")}</div></div>;
  if (notFound || !collection) {
    return (
      <div className="mh-lib">
        <div className="mh-empty">{t("MhCourseNotFound")}</div>
        <Link className="mh-sub-btn" to="/collections">{t("MhCoursesBack")}</Link>
      </div>
    );
  }

  const otp = collection.oneTimePrice;
  const priceText = collection.hasOneTimePrice && otp
    ? ((otp.currency || "pln").toLowerCase() === "pln"
        ? `${toZl(otp.amount)} zł`
        : `${toZl(otp.amount)} ${(otp.currency || "").toUpperCase()}`)
    : null;

  return (
    <div className="mh-lib">
      <div className="mh-lib-head">
        <h1 className="mh-lib-title">{collection.name}</h1>
      </div>
      {collection.description && <div className="mh-page-sub">{collection.description}</div>}

      {/* Buy-the-whole-course band. The price + lifetime note frame the CTA; BuyButton itself resolves the
          Stripe price and starts a mode=payment checkout for the collection (targetType=1). */}
      <div className="mh-sub-band" style={{ flexWrap: "wrap", gap: "0.75rem" }}>
        <span className="mh-sub-status">
          {priceText
            ? <>{t("MhCourseBuyPitch")} <strong>{priceText}</strong> — {t("MhOwnedForever")}</>
            : t("MhCourseNoPrice")}
        </span>
        <BuyButton targetType={1} targetId={collection.id} label={t("MhCourseBuyCta")} />
      </div>

      <section className="mh-section">
        <h2 className="mh-section-title">
          {t("MhCourseContents")} ({collection.videos.length})
        </h2>
        {collection.videos.length === 0 ? (
          <div className="mh-empty">{t("MhCourseNoVideos")}</div>
        ) : (
          <div className="mh-grid">
            {collection.videos.map((v) => (
              // The poster links to the player; the server gate decides playback (owner/sub/admin play,
              // others hit the gate). No client-side access check here — the server stays authoritative.
              <Link key={v.id} to={`/player/${v.id}`} className="mh-card" style={{ textDecoration: "none" }}>
                <div className="mh-poster">
                  {v.thumbnailUrl && (
                    <img
                      className="mh-poster-img"
                      src={v.thumbnailUrl}
                      alt=""
                      loading="lazy"
                      onError={(e) => { e.currentTarget.style.display = "none"; }}
                    />
                  )}
                </div>
                <div className="mh-card-body">
                  <div className="mh-card-name">{v.name}</div>
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};

export default CollectionPage;
