import { useCallback, useState } from "react";
import { useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useAuth } from "../Account/AuthContext";
import { setInWatchlist, setLike } from "./engagementApi";
import { formatCount } from "./formatCount";
import { useOptimisticToggle } from "./useOptimisticToggle";

/**
 * KAN-166: the video page's Like and Save (watchlist) buttons.
 *
 * Signed in: each button flips optimistically and rolls back if the API call fails (a short notice says so).
 * Anonymous: pressing either one opens a sign-in prompt instead — liking is a registered-user feature, not an
 * error. The buttons stay inert until auth has resolved, so a signed-in viewer never sees the prompt flash.
 */
const EngagementButtons = ({ videoId, likedByMe, likeCount, inWatchlist }) => {
  const { t } = useTranslation();
  const { isAuthenticated, authResolved, login } = useAuth();
  const location = useLocation();
  const [prompt, setPrompt] = useState(false);
  const [failed, setFailed] = useState(false);

  const onError = useCallback(() => setFailed(true), []);
  const likeRequest = useCallback(
    async (next) => {
      setFailed(false);
      const res = await setLike(videoId, next);
      return { on: res.liked, count: res.likeCount };
    },
    [videoId]
  );
  const saveRequest = useCallback(
    async (next) => {
      setFailed(false);
      await setInWatchlist(videoId, next);
      return { on: next };
    },
    [videoId]
  );

  const like = useOptimisticToggle({ on: likedByMe, count: likeCount ?? 0 }, likeRequest, { onError });
  const save = useOptimisticToggle({ on: inWatchlist }, saveRequest, { onError });

  const guarded = (action) => () => {
    if (!authResolved) return;
    if (!isAuthenticated) {
      setPrompt(true);
      return;
    }
    action();
  };

  return (
    <>
      <button
        type="button"
        className={`mh-player-actbtn${like.on ? " is-on" : ""}`}
        aria-pressed={like.on}
        disabled={like.pending}
        onClick={guarded(like.toggle)}
        data-testid="like-button"
      >
        <span aria-hidden="true">{like.on ? "♥" : "♡"}</span>
        {like.on ? t("MhLiked") : t("MhLike")}
        <span className="mh-engage-count" data-testid="like-count">{formatCount(like.count)}</span>
      </button>
      <button
        type="button"
        className={`mh-player-actbtn${save.on ? " is-on" : ""}`}
        aria-pressed={save.on}
        disabled={save.pending}
        onClick={guarded(save.toggle)}
        data-testid="save-button"
      >
        <span aria-hidden="true">{save.on ? "✓" : "+"}</span>
        {save.on ? t("MhSaved") : t("MhSave")}
      </button>
      {failed && (
        <div className="mh-engage-note" role="status">{t("MhEngageFailed")}</div>
      )}
      {prompt && !isAuthenticated && (
        <div className="mh-engage-prompt" role="dialog" aria-label={t("MhEngageLoginPrompt")} data-testid="login-prompt">
          <span>{t("MhEngageLoginPrompt")}</span>
          <button type="button" className="mh-player-gate-cta" onClick={() => login(location.pathname)}>
            {t("MhSignIn")}
          </button>
          <button type="button" className="mh-player-gate-link" onClick={() => setPrompt(false)}>
            {t("MhDismiss")}
          </button>
        </div>
      )}
    </>
  );
};

export default EngagementButtons;
