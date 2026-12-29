import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import AdminTileOverlay from "./AdminTileOverlay";
import { captionKey } from "./access";
import { layoutVariant } from "../Config/branding";
import { formatCount } from "../Engagement/formatCount";

/**
 * KAN-166: "1.2k views · 34 likes" in compact form. Rendered only when the payload carries the counts (an
 * older backend without them shows nothing rather than "0 views").
 */
export const TileStats = ({ video, className = "mh-card-stats" }) => {
  const { t } = useTranslation();
  const hasViews = video.viewCount != null;
  const hasLikes = video.likeCount != null;
  if (!hasViews && !hasLikes) return null;
  return (
    <div className={className} data-testid="tile-stats">
      {hasViews && <span>{t("MhViewsCount", { n: formatCount(video.viewCount) })}</span>}
      {hasViews && hasLikes && <span aria-hidden="true"> · </span>}
      {hasLikes && <span>{t("MhLikesCount", { n: formatCount(video.likeCount) })}</span>}
    </div>
  );
};

/**
 * Title + derived caption, shared by every tile. Comfortable: the body block below the poster. Compact
 * (`overlay`): the same two lines laid over the poster's bottom edge — the caller renders it INSIDE the
 * poster element instead of after it.
 */
export const TileCaption = ({ video, caption, overlay }) => {
  const { t } = useTranslation();
  return (
    <div className={overlay ? "mh-card-overlay" : "mh-card-body"}>
      <div className="mh-card-name">{video.name}</div>
      <div className="mh-card-sub">{caption ?? t(captionKey(video))}</div>
      <TileStats video={video} />
    </div>
  );
};

// The PLAYABLE tile — shown whenever the viewer HAS access (Free, or a gated video they can watch:
// admin, subscriber-with-access, or owner). Same shell as every tile: an unobstructed 16:9 poster with a
// centred play hint (fades on hover), then title + derived caption BELOW. Admins get the ★✎🗑 overlay
// (never a cart); a one-time owner (non-admin) gets a KUPIONE badge. Access is enforced server-side.
//
// `density` (branding layout, KAN-125): Comfortable is the composition above. Compact drops the body
// block and lays title + caption over the poster's bottom edge (TileCaption), so a tile is poster-high
// and the grid packs tighter. An unknown density renders Comfortable.
//
// `progress` (KAN-166, continue-watching rail): watched fraction 0..1 drawn as a bar along the poster's bottom
// edge; null/undefined draws nothing.
const MyHubCard = ({ video, admin, featured, isPromo, canBePromo, owned, onToggleFeatured, onTogglePromo, onEdit, onDelete, busy, density, progress }) => {
  const { t } = useTranslation();
  const compact = layoutVariant("density", density) === "Compact";
  const caption = <TileCaption video={video} overlay={compact} />;
  return (
    <div className={compact ? "mh-card mh-card-compact" : "mh-card"}>
      {admin && (
        <AdminTileOverlay
          video={video}
          featured={featured}
          isPromo={isPromo}
          canBePromo={canBePromo}
          busy={busy}
          onToggleFeatured={onToggleFeatured}
          onTogglePromo={onTogglePromo}
          onEdit={onEdit}
          onDelete={onDelete}
        />
      )}
      <Link to={`/player/${video.id}`} className="mh-poster">
        {video.thumbnailUrl && (
          <img
            className="mh-poster-img"
            src={video.thumbnailUrl}
            alt=""
            loading="lazy"
            onError={(e) => { e.currentTarget.style.display = "none"; }}
          />
        )}
        {!admin && owned && <span className="mh-badge">{t("MhOwnedBadge")}</span>}
        <span className="mh-play">▶</span>
        {compact && caption}
        {progress != null && (
          <span
            className="mh-progress"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(progress * 100)}
            aria-label={t("MhWatchedPercent", { percent: Math.round(progress * 100) })}
          >
            <span className="mh-progress-fill" style={{ width: `${progress * 100}%` }} />
          </span>
        )}
      </Link>
      {!compact && caption}
    </div>
  );
};

export default MyHubCard;
