import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useAuth } from "../Account/AuthContext";
import ConfirmationDialog from "../ConfirmationDialog";
import MyHubCard from "./MyHubCard";
import MyHubPremiumTile from "./MyHubPremiumTile";
import MarketingRow from "./MarketingRow";
import MyContentSection from "./MyContentSection";
import SubscriptionBand from "./SubscriptionBand";
import { useViewerCapabilities } from "./useViewerCapabilities";
import { useFeaturedShelf } from "./useFeaturedShelf";
import { useAuthFetch } from "../Helpers/useAuthFetch";
import { fetchJson } from "../Helpers/fetchJson";
import ListError from "../Helpers/ListError";
import LibraryItems from "./LibraryItems";
import { useBranding } from "../../branding/BrandingProvider";
import HomeRails from "../Engagement/HomeRails";
import runtimeConfig from "../../runtimeConfig";

// KAN-166: catalogue sort chips -> GET /blobs/films?sort= (KAN-164). "newest" is the server default.
export const SORT_OPTIONS = [
  { value: "newest", labelKey: "MhSortNewest" },
  { value: "views", labelKey: "MhSortMostViewed" },
  { value: "likes", labelKey: "MhSortMostLiked" },
];

// MyHub library — the single screen. Two sections: the curated "Polecane" shelf and the full "Biblioteka".
// Which TILE a video renders as is decided by the viewer's capability (useViewerCapabilities), not the
// tier: hasAccessTo -> playable card (admins also get the ★✎🗑 overlay); otherwise the buy/lock tile. All
// featured curation (star + arrows) lives in useFeaturedShelf. Server still gates playback.
const MyHubLibraryHome = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { isAuthenticated } = useAuth();
  const { isAdmin, hasSubscription, hasAccessTo, owns, ownedIds, ownedCollectionIds } = useViewerCapabilities();
  const authFetch = useAuthFetch();
  // Branding layout (KAN-125): `library` frames the full catalogue, `density` shapes every tile.
  const { library, density } = useBranding().branding.layout;
  const {
    featured, featuredLoaded, notice, busy, isFeatured, toggleFeatured, moveFeatured, dropFeatured, setNotice,
  } = useFeaturedShelf();

  const [films, setFilms] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false); // films fetch failed/timed out -> show Retry, not a hung spinner
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState("newest");
  const [deleteTarget, setDeleteTarget] = useState(null);

  // The films list is the incident fetch: with a 10 s timeout, a hung/unreachable origin resolves to an
  // error+Retry instead of "Loading…" forever. Reusable via the Retry button.
  const loadFilms = useCallback(async () => {
    setLoading(true);
    setError(false);
    try {
      const data = await fetchJson(
        `https://${runtimeConfig.apiAddress}/blobs/films?search=&pageNumber=1&pageSize=24&sort=${encodeURIComponent(sort)}`
      );
      setFilms(Array.isArray(data.films) ? data.films : []);
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }, [sort]);

  useEffect(() => { loadFilms(); }, [loadFilms]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return films;
    return films.filter((v) => (v.name || "").toLowerCase().includes(q));
  }, [films, query]);

  // Admin overlay actions.
  const editVideo = (v) => navigate(`/editor/${v.id}`);
  const askDelete = (v) => setDeleteTarget(v);
  const confirmDelete = async () => {
    const v = deleteTarget;
    setDeleteTarget(null);
    if (!v) return;
    setNotice("");
    const res = await authFetch(
      `https://${runtimeConfig.apiAddress}/blobs/deleteVideo?Id=${v.id}`,
      { method: "DELETE" }
    );
    if (res && (res.status === 204 || res.ok)) {
      setFilms((prev) => prev.filter((x) => String(x.id) !== String(v.id)));
      dropFeatured(v.id); // its FeaturedVideos row cascaded server-side; drop it locally too
    } else {
      setNotice(t("MhDeleteFailed"));
    }
  };

  // Mark a film as an /about promo. Mirrors the server rule: a buyable film is rejected (409). Marking
  // removes the film from the library (server anti-join) and from Featured, so drop it locally too.
  const togglePromo = async (v) => {
    setNotice("");
    const next = !v.isAboutPromo; // a library tile is never already promo (promo films are hidden)
    const res = await authFetch(
      `https://${runtimeConfig.apiAddress}/Films/${v.id}/promo`,
      { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ isPromo: next }) }
    );
    if (res && (res.status === 204 || res.ok)) {
      if (next) setFilms((prev) => prev.filter((x) => String(x.id) !== String(v.id)));
      dropFeatured(v.id); // marking removes it from Featured server-side; keep local state in sync
    } else if (res && res.status === 409) {
      setNotice(t("MhPromoBlockedPriced"));
    } else {
      setNotice(t("MhFeatureFailed"));
    }
  };

  // Capability-driven tile: playable when the viewer has access (admins get 📢★✎🗑); otherwise buy/lock.
  // `progress` (KAN-166): watched fraction for the continue-watching rail; only a playable card draws it.
  const renderTile = (v, keyPrefix = "", { progress } = {}) => {
    if (!hasAccessTo(v)) {
      return <MyHubPremiumTile key={`${keyPrefix}buy-${v.id}`} video={v} density={density} />;
    }
    return (
      <MyHubCard
        key={`${keyPrefix}${v.id}`}
        video={v}
        admin={isAdmin}
        featured={isFeatured(v)}
        isPromo={!!v.isAboutPromo}
        canBePromo={!v.hasOneTimePrice}
        owned={owns(v)}
        busy={busy}
        density={density}
        progress={progress}
        onToggleFeatured={toggleFeatured}
        onTogglePromo={togglePromo}
        onEdit={editVideo}
        onDelete={askDelete}
      />
    );
  };

  // Shelf tile + (admin) the reorder arrows beneath it.
  const renderShelfItem = (v, i) => {
    const tile = renderTile(v, "f-");
    if (!isAdmin) return tile;
    const move = (delta) => (e) => { e.preventDefault(); e.stopPropagation(); moveFeatured(i, delta); };
    return (
      <div className="mh-shelf-item" key={`f-item-${v.id}`}>
        {tile}
        <div className="mh-shelf-arrows">
          <button className="mh-arrow" disabled={busy || i === 0} onClick={move(-1)} aria-label={t("MhMoveLeft")} title={t("MhMoveLeft")}>◀</button>
          <button className="mh-arrow" disabled={busy || i === featured.length - 1} onClick={move(1)} aria-label={t("MhMoveRight")} title={t("MhMoveRight")}>▶</button>
        </div>
      </div>
    );
  };

  const renderGrid = (list) =>
    list.length === 0 ? (
      <div className="mh-empty">{t("PpLibraryEmpty")}</div>
    ) : (
      <LibraryItems variant={library} items={list} renderTile={renderTile} />
    );

  return (
    <div className="mh-lib">
      <div className="mh-lib-head">
        <h1 className="mh-lib-title">{t("PpLibrary")}</h1>
        <div className="mh-lib-tools">
          <input
            className="mh-search"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={`${t("Search")}…`}
            aria-label={t("Search")}
          />
          {isAdmin && (
            <Link className="mh-btn-upload" to="/films-upload">
              <span aria-hidden="true">⬆</span> {t("FilmUpload")}
            </Link>
          )}
        </div>
      </div>

      <SubscriptionBand isAdmin={isAdmin} hasSubscription={hasSubscription} />

      {notice && <div className="mh-notice">{notice}</div>}

      {/* Shelf: shown to anyone when it has items; shown to an ADMIN even when empty (with a hint), so a
          fresh admin discovers the feature. Hidden from anonymous/non-admins when empty. */}
      {(featured.length > 0 || (isAdmin && featuredLoaded)) && (
        <section className="mh-section">
          <h2 className="mh-section-title">{t("PpFeatured")}</h2>
          {featured.length === 0 ? (
            <div className="mh-empty">{t("MhFeaturedEmptyAdmin")}</div>
          ) : (
            <div className="mh-grid">{featured.map((v, i) => renderShelfItem(v, i))}</div>
          )}
        </section>
      )}

      {/* What the viewer has BOUGHT, above the general catalogue. Signed-in only — the mount guard means a
          logged-out visitor never renders it and never fires its fetches. */}
      {isAuthenticated && (
        <MyContentSection
          ownedVideoIds={ownedIds}
          ownedCollectionIds={ownedCollectionIds}
          renderTile={renderTile}
        />
      )}

      {/* KAN-166: "Continue watching" + "Your watchlist" rails. Signed-in only and each hidden when empty
          (HomeRails decides; it never fetches for an anonymous viewer). */}
      <HomeRails renderTile={renderTile} />

      {/* Single full catalogue, tier-aware (Premium slice is merged in here). A video can show up to three
          times: Polecane + Moje treści + Biblioteka. */}
      <section className="mh-section">
        <div className="mh-rail-head">
          <h2 className="mh-section-title">{t("PpLibrary")}</h2>
          <div className="mh-chips" role="group" aria-label={t("MhSortBy")}>
            {SORT_OPTIONS.map((o) => (
              <button
                key={o.value}
                type="button"
                className={`mh-chip${sort === o.value ? " is-on" : ""}`}
                aria-pressed={sort === o.value}
                onClick={() => setSort(o.value)}
              >
                {t(o.labelKey)}
              </button>
            ))}
          </div>
        </div>
        {loading ? (
          <div className="mh-empty">{t("PpLoading")}</div>
        ) : error ? (
          <ListError onRetry={loadFilms} />
        ) : (
          renderGrid(filtered)
        )}
      </section>

      {/* Admin-only third row: the promo/marketing-flagged films (hidden from the library above). Mounted
          ONLY behind the SAME isAdmin guard as the Film-upload button — for non-admins it never mounts, so
          its data fetch never fires (no request in the Network tab). */}
      {isAdmin && (
        <MarketingRow
          editVideo={editVideo}
          toggleFeatured={toggleFeatured}
          isFeatured={isFeatured}
          owns={owns}
          setNotice={setNotice}
          busy={busy}
        />
      )}

      <ConfirmationDialog
        open={!!deleteTarget}
        title={t("DeleteVideo")}
        message={`${t("AreYouSureWantToDeleteThisVideo")}?`}
        hasCancelOption={true}
        onConfirm={confirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};

export default MyHubLibraryHome;
