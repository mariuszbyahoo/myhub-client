import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { fetchJson } from "../Helpers/fetchJson";
import { TileStats } from "../Library/MyHubCard";
import runtimeConfig from "../../runtimeConfig";

export const RELATED_TAKE = 8;

/**
 * KAN-166: the video page's "Related" rail, from GET /Films/{id}/related (KAN-163: same collection first, then
 * the rest, most viewed first). Replaces the old SHOW_UP_NEXT rail, which listed the newest films regardless
 * of the video. Hidden when the list is empty or the call fails. Gated videos stay listed (the server keeps
 * them); their player page shows the usual gate.
 */
const RelatedRail = ({ videoId }) => {
  const { t } = useTranslation();
  const [items, setItems] = useState([]);

  useEffect(() => {
    setItems([]);
    if (!videoId) return undefined;
    const controller = new AbortController();
    (async () => {
      try {
        const data = await fetchJson(
          `https://${runtimeConfig.apiAddress}/Films/${encodeURIComponent(videoId)}/related?take=${RELATED_TAKE}`,
          { signal: controller.signal }
        );
        if (!controller.signal.aborted) {
          setItems((Array.isArray(data) ? data : []).filter((v) => String(v.id) !== String(videoId)));
        }
      } catch {
        if (!controller.signal.aborted) setItems([]);
      }
    })();
    return () => controller.abort();
  }, [videoId]);

  if (items.length === 0) return null;

  return (
    <aside className="mh-player-next" data-testid="related-rail">
      <div className="mh-next-title">{t("MhRelated")}</div>
      <div className="mh-next-list">
        {items.map((v) => (
          <Link key={v.id} to={`/player/${v.id}`} className="mh-next-item">
            <div className="mh-next-thumb">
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
            <div className="mh-next-body">
              <div className="mh-next-name">{v.name}</div>
              <TileStats video={v} className="mh-next-date" />
            </div>
          </Link>
        ))}
      </div>
    </aside>
  );
};

export default RelatedRail;
