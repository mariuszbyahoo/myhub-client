import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import DisplayNameField from "../Account/DisplayNameField";
import { fetchJson } from "../Helpers/fetchJson";
import ListError from "../Helpers/ListError";
import { usePublicConfig } from "../Config/PublicConfigContext";
import SubscriptionContent from "../Library/SubscriptionContent";
import runtimeConfig from "../../runtimeConfig";

// Owned-content UI: lists the current user's lifetime one-time purchases (per-video and
// per-collection). Video entitlements link to the player. No claim flow.
// An instance that hides its courses (branding.layout.showCourses === false) sells the subscription only:
// the page then shows the subscription, and purchases only when the viewer has some.
const MyContentPage = () => {
  const [entitlements, setEntitlements] = useState([]);
  const [collectionNames, setCollectionNames] = useState({}); // targetId -> name
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(false);
    try {
      // Owned entitlements = the PRIMARY data (10 s timeout -> error+Retry, never a hung spinner).
      const data = await fetchJson(`https://${runtimeConfig.apiAddress}/Entitlements/mine`);
      setEntitlements(Array.isArray(data) ? data : []);
    } catch {
      setError(true);
      setLoading(false);
      return;
    }
    // Collection names for owned-collection labels/links = BEST EFFORT; a failure just leaves the generic
    // label, so it must not fail the whole page.
    try {
      const cols = await fetchJson(`https://${runtimeConfig.apiAddress}/Collections`);
      if (Array.isArray(cols)) setCollectionNames(Object.fromEntries(cols.map((c) => [String(c.id), c.name])));
    } catch {
      /* names are optional */
    }
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  const isCollection = (e) => e.targetType === 1 || e.targetType === "Collection";

  return (
    <MyHubMyContent
      entitlements={entitlements}
      collectionNames={collectionNames}
      loading={loading}
      error={error}
      onRetry={load}
      isCollection={isCollection}
    />
  );
};

// MyHub navy/gold variant — owned-purchases grid + info banner (mockup: myhub_mycontent.html).
// With the catalogue shown, a subscription is intentionally not listed here.
const MyHubMyContent = ({ entitlements, collectionNames = {}, loading, error, onRetry, isCollection }) => {
  const { t } = useTranslation();
  const [filter, setFilter] = useState("all");
  const { config, ready } = usePublicConfig();
  const { showCourses } = config.branding.layout;
  const busy = loading || !ready; // no purchase UI before we know whether this instance sells any
  const hasPurchases = entitlements.length > 0;
  const showPurchaseUi = ready && (showCourses || hasPurchases);
  const showSubscription = ready && !showCourses && !loading && filter !== "purchased";

  // With the catalogue shown, this screen sources ONLY one-time purchases (Entitlements/mine) — every item here is "purchased".
  // Subscription content is served elsewhere (the library), so the "Subscription" chip filters to the
  // empty state. "All" and "Purchased" show the same owned set.
  const visible = filter === "sub" ? [] : entitlements;

  return (
    <div>
      <h1 className="mh-page-title">{t("MhMyContent")}</h1>
      <div className="mh-page-sub">{t("MhMyContentSub")}</div>

      {/* The signed-in user's account area is the natural home for the public display name used as
          the author label on comments. */}
      <div style={{ margin: "16px 0 24px" }}>
        <DisplayNameField />
      </div>

      {showPurchaseUi && <div className="mh-chips">
        <button className={`mh-chip${filter === "all" ? " active" : ""}`} onClick={() => setFilter("all")}>{t("MhFilterAll")}</button>
        <button className={`mh-chip${filter === "purchased" ? " active" : ""}`} onClick={() => setFilter("purchased")}>{t("MhFilterPurchased")}</button>
        <button className={`mh-chip${filter === "sub" ? " active" : ""}`} onClick={() => setFilter("sub")}>{t("MhFilterSubscription")}</button>
      </div>}

      {busy ? (
        <div className="mh-empty">{t("PpLoading")}</div>
      ) : error ? (
        <ListError onRetry={onRetry} />
      ) : visible.length === 0 ? (
        showCourses && <div className="mh-empty">{t("MhMyContentEmpty")}</div>
      ) : (
        <div className="mh-owned-grid">
          {visible.map((e) => {
            const coll = isCollection(e);
            // A collection card shows its real name (from the catalogue) when known, and links to the
            // course page unless the instance hides its catalogue; a video card links to the player. Both are owned forever.
            const label = coll
              ? (collectionNames[String(e.targetId)] || t("MhCollection"))
              : t("MhTraining");
            const body = (
              <>
                <div className="mh-owned-poster">
                  <span className="mh-owned-badge owned">{t("MhOwnedBadge")}</span>
                  <span className="mh-owned-play" aria-hidden="true">▶</span>
                </div>
                <div className="mh-owned-body">
                  <div className="mh-owned-name">{label}</div>
                  <div className="mh-owned-note"><span aria-hidden="true">✓</span>{t("MhOwnedForever")}</div>
                </div>
              </>
            );
            if (coll && !showCourses) return <div key={e.id} className="mh-owned-card">{body}</div>;
            return coll ? (
              <Link key={e.id} to={`/collections/${e.targetId}`} className="mh-owned-card">{body}</Link>
            ) : (
              <Link key={e.id} to={`/player/${e.targetId}`} className="mh-owned-card">{body}</Link>
            );
          })}
        </div>
      )}

      {showSubscription && <SubscriptionContent />}

      {ready && showCourses && <div className="mh-info">
        <span className="mh-info-ico" aria-hidden="true">ℹ</span>
        <span className="mh-info-txt">{t("MhMyContentInfo")}</span>
      </div>}
    </div>
  );
};

export default MyContentPage;
