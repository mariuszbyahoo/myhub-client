import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { fetchJson } from "../Helpers/fetchJson";
import ListError from "../Helpers/ListError";
import runtimeConfig from "../../runtimeConfig";

// Customer course catalogue: every collection, linking to its course page. A collection is a group of
// videos sold as one unit (lifetime). Anonymous-readable — anyone can browse; checkout is gated on the
// course page. Reuses the shared MyHub tile shell for a consistent navy/gold look.
const toZl = (minor) => (minor == null ? "" : (minor / 100).toFixed(2));
const priceText = (c) =>
  c.hasOneTimePrice && c.oneTimePrice
    ? `${toZl(c.oneTimePrice.amount)} ${(c.oneTimePrice.currency || "pln").toUpperCase() === "PLN" ? "zł" : (c.oneTimePrice.currency || "").toUpperCase()}`
    : null;

const CollectionsCatalog = () => {
  const { t } = useTranslation();
  const [collections, setCollections] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(false);
    try {
      const data = await fetchJson(`https://${runtimeConfig.apiAddress}/Collections`);
      setCollections(Array.isArray(data) ? data : []);
    } catch {
      setError(true); // failed/timed out -> Retry, not an infinite spinner or a false "empty"
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  return (
    <div className="mh-lib">
      <h1 className="mh-page-title">{t("MhCourses")}</h1>
      <div className="mh-page-sub">{t("MhCoursesSub")}</div>

      {loading ? (
        <div className="mh-empty">{t("PpLoading")}</div>
      ) : error ? (
        <ListError onRetry={load} />
      ) : collections.length === 0 ? (
        <div className="mh-empty">{t("MhCoursesEmpty")}</div>
      ) : (
        <div className="mh-grid">
          {collections.map((c) => {
            const price = priceText(c);
            return (
              <Link key={c.id} to={`/collections/${c.id}`} className="mh-card buyable" style={{ textDecoration: "none" }}>
                <div className="mh-poster" style={{ display: "flex", alignItems: "center", justifyContent: "center" }}>
                  <span aria-hidden="true" style={{ fontSize: "2.5rem" }}>🎓</span>
                  {price && <span className="mh-cart-price">{price}</span>}
                </div>
                <div className="mh-card-body">
                  <div className="mh-card-name">{c.name}</div>
                  <div className="mh-card-sub">
                    {c.videoCount} {c.videoCount === 1 ? t("MhCourseVideo") : t("MhCourseVideos")}
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default CollectionsCatalog;
