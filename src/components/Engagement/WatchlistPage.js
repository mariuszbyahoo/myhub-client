import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { fetchJson } from "../Helpers/fetchJson";
import ListError from "../Helpers/ListError";
import MyHubCard from "../Library/MyHubCard";
import MyHubPremiumTile from "../Library/MyHubPremiumTile";
import LibraryItems from "../Library/LibraryItems";
import { useViewerCapabilities } from "../Library/useViewerCapabilities";
import { useBranding } from "../../branding/BrandingProvider";
import runtimeConfig from "../../runtimeConfig";

export const WATCHLIST_PAGE_SIZE = 24;

/**
 * KAN-166: /watchlist — the signed-in viewer's saved videos, newest-added first, one server page at a time
 * (GET /me/watchlist?pageNumber&pageSize, the same paged shape as /blobs/films). The route is wrapped in
 * <ProtectedComponent>, so an anonymous visitor is sent to sign in. Tiles follow the library's capability rule:
 * playable card when the viewer has access, otherwise the buy/lock tile.
 */
const WatchlistPage = () => {
  const { t } = useTranslation();
  const { hasAccessTo, owns } = useViewerCapabilities();
  const { library, density } = useBranding().branding.layout;
  const [page, setPage] = useState(1);
  const [data, setData] = useState({ films: [], currentPage: 1, totalPages: 0, hasMore: false });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(false);
    try {
      const res = await fetchJson(
        `https://${runtimeConfig.apiAddress}/me/watchlist?pageNumber=${page}&pageSize=${WATCHLIST_PAGE_SIZE}`
      );
      setData({
        films: Array.isArray(res?.films) ? res.films : [],
        currentPage: res?.currentPage || page,
        totalPages: res?.totalPages || 0,
        hasMore: !!res?.hasMore,
      });
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }, [page]);

  useEffect(() => { load(); }, [load]);

  const renderTile = (v) =>
    hasAccessTo(v) ? (
      <MyHubCard key={v.id} video={v} owned={owns(v)} density={density} />
    ) : (
      <MyHubPremiumTile key={`buy-${v.id}`} video={v} density={density} />
    );

  const showPager = page > 1 || data.hasMore;

  return (
    <div className="mh-lib">
      <div className="mh-lib-head">
        <h1 className="mh-lib-title">{t("MhWatchlist")}</h1>
      </div>
      <section className="mh-section">
        {loading ? (
          <div className="mh-empty">{t("PpLoading")}</div>
        ) : error ? (
          <ListError onRetry={load} />
        ) : data.films.length === 0 ? (
          <div className="mh-empty">{t("MhWatchlistEmpty")}</div>
        ) : (
          <LibraryItems variant={library} items={data.films} renderTile={renderTile} />
        )}
      </section>
      {showPager && !error && (
        <nav className="mh-pager" aria-label={t("MhWatchlist")}>
          <button
            type="button"
            className="mh-chip"
            disabled={loading || page <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
          >
            ‹ {t("MhPrevPage")}
          </button>
          <span className="mh-pager-pos">
            {t("MhPageOf", { page: data.currentPage, total: Math.max(data.totalPages, data.currentPage) })}
          </span>
          <button
            type="button"
            className="mh-chip"
            disabled={loading || !data.hasMore}
            onClick={() => setPage((p) => p + 1)}
          >
            {t("MhNextPage")} ›
          </button>
        </nav>
      )}
    </div>
  );
};

export default WatchlistPage;
