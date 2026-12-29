import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useAuth } from "../Account/AuthContext";
import { fetchJson } from "../Helpers/fetchJson";
import runtimeConfig from "../../runtimeConfig";

const apiBase = () => `https://${runtimeConfig.apiAddress}`;
export const RAIL_SIZE = 12;

/**
 * Loads one page of a per-user list for a home rail. Never fires for an anonymous viewer. A failure leaves
 * the list empty: a rail is an extra, so it hides rather than showing an error on the home page.
 */
function useRailItems(path, enabled) {
  const [items, setItems] = useState([]);
  useEffect(() => {
    if (!enabled) {
      setItems([]);
      return undefined;
    }
    const controller = new AbortController();
    (async () => {
      try {
        const data = await fetchJson(`${apiBase()}${path}`, { signal: controller.signal });
        if (!controller.signal.aborted) setItems(Array.isArray(data?.films) ? data.films : []);
      } catch {
        if (!controller.signal.aborted) setItems([]);
      }
    })();
    return () => controller.abort();
  }, [path, enabled]);
  return items;
}

/** Watched fraction (0..1) of a progress tile, or null when the duration is unknown. */
export function progressFraction(v) {
  const duration = Number(v?.durationSeconds);
  const position = Number(v?.positionSeconds ?? v?.progressSeconds);
  if (!duration || duration <= 0 || !Number.isFinite(position)) return null;
  return Math.min(1, Math.max(0, position / duration));
}

const Rail = ({ id, title, items, renderTile, action }) => (
  <section className="mh-section mh-rail" data-testid={`rail-${id}`}>
    <div className="mh-rail-head">
      <h2 className="mh-section-title">{title}</h2>
      {action}
    </div>
    <div className="mh-rail-track">{items.map((v) => renderTile(v))}</div>
  </section>
);

/**
 * KAN-166: the home page's per-user rails — "Continue watching" (GET /me/progress?inProgress=true, each tile
 * with a progress bar) and "Your watchlist" (GET /me/watchlist). Signed-in viewers only; a rail with nothing in
 * it is not rendered at all.
 *
 * `renderTile(video, keyPrefix, { progress })` is the library's capability-aware tile builder.
 */
const HomeRails = ({ renderTile }) => {
  const { t } = useTranslation();
  const { isAuthenticated } = useAuth();
  const progress = useRailItems(`/me/progress?inProgress=true&pageNumber=1&pageSize=${RAIL_SIZE}`, isAuthenticated);
  const watchlist = useRailItems(`/me/watchlist?pageNumber=1&pageSize=${RAIL_SIZE}`, isAuthenticated);

  if (!isAuthenticated) return null;

  return (
    <>
      {progress.length > 0 && (
        <Rail
          id="continue"
          title={t("MhContinueWatching")}
          items={progress}
          renderTile={(v) => renderTile(v, "cw-", { progress: progressFraction(v) })}
        />
      )}
      {watchlist.length > 0 && (
        <Rail
          id="watchlist"
          title={t("MhYourWatchlist")}
          items={watchlist}
          renderTile={(v) => renderTile(v, "wl-")}
          action={<Link className="mh-rail-more" to="/watchlist">{t("MhSeeAll")}</Link>}
        />
      )}
    </>
  );
};

export default HomeRails;
