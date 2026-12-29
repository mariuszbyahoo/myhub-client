import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import Hls from "hls.js";
import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "./Account/AuthContext";
import { authFetch } from "./Account/authSession";
import DOMPurify from "dompurify";
import { CircularProgress } from "@mui/material";
import ShopIcon from "@mui/icons-material/Shop";
import { LockOutlined } from "@mui/icons-material";
import BuyButton from "./Payments/BuyButton";
import Comments from "./Comments";
import QualitySelector from "./QualitySelector";
import { usePublicConfig } from "./Config/PublicConfigContext";
import { usePlaybackEngagement } from "./Engagement/usePlaybackEngagement";
import { formatTimestamp, resumeOffer } from "./Engagement/playbackTracker";
import EngagementButtons from "./Engagement/EngagementButtons";
import RelatedRail from "./Engagement/RelatedRail";
import { TileStats } from "./Library/MyHubCard";
import { t } from "i18next";
import { useTranslation } from "react-i18next";
import { formatDateTime } from "../localeDate";
import { ACCOUNT_PATHS } from "../account";
import runtimeConfig from "../runtimeConfig";

// KAN-166: the old SHOW_UP_NEXT rail (newest films, unrelated to the video, disabled) is replaced by
// <RelatedRail> fed from GET /Films/{id}/related.

// Keyed by the video id: following a Related link swaps /player/:id inside the same route, and every piece of
// per-video state (metadata, HLS attach, resume offer, engagement tracker, like/save) must start fresh.
const Player = () => {
  const { id } = useParams();
  return <PlayerPage key={id} />;
};

const PlayerPage = () => {
  const [videoTitle, setVideoTitle] = useState("");
  const [videoDescription, setVideoDescription] = useState("");
  // Per-video comments switch from the metadata payload; the global half lives inside <Comments>.
  // Defaults to true so a pre-migration payload (no field) behaves as it always did.
  const [commentsEnabled, setCommentsEnabled] = useState(true);
  const [videoUrl, setVideoUrl] = useState("");
  const [uploadDate, setUploadDate] = useState("");
  const [thumbnailUrl, setThumbnailUrl] = useState("");
  const [collectionId, setCollectionId] = useState(null);
  // The live hls.js instance, exposed to the quality selector. Null on the native/Safari HLS path
  // (video.src) — the selector self-hides there since native gives no JS level control.
  const [hlsInstance, setHlsInstance] = useState(null);
  // Auto-hide the quality overlay in sync with the native controls. We can't read the native
  // controls' visibility, so we replicate their timing from pointer activity over the frame.
  const [controlsVisible, setControlsVisible] = useState(true);
  const [videoPaused, setVideoPaused] = useState(true); // starts paused (no autoplay)
  const [qselOpen, setQselOpen] = useState(false);      // quality dropdown open
  const [qselHover, setQselHover] = useState(false);    // pointer over the quality control
  const hideTimerRef = useRef(null);
  const [loading, setLoading] = useState(true);
  // VR (DeoVR handoff): a VR film is delivered to the DeoVR headset app, not the in-browser <video>.
  const [isVr, setIsVr] = useState(false);
  const [deovr, setDeovr] = useState(null); // { deeplinkUrl, deovrJsonUrl } from /deovr-launch, or null (no access)
  const [showDeoVRPrompt, setShowDeoVRPrompt] = useState(false);
  // KAN-165: saved position (seconds) to offer "Resume from mm:ss" for; null = no offer.
  const [resumeAt, setResumeAt] = useState(null);
  // KAN-166: counts + the viewer's own like/watchlist state from the metadata (KAN-164 fields).
  const [engagement, setEngagement] = useState(null);
  const isMobilePhone = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);

  const navigate = useNavigate();
  const params = useParams();
  const videoRef = useRef(null);
  const { isAuthenticated, authResolved, login } = useAuth();
  const { language } = useTranslation().i18n;
  const location = useLocation();
  // KAN-111: with payments off (PaymentMode=None) there is nothing to subscribe to or buy, so a refused
  // video offers a free account instead. Missing field (older backend) reads as enabled — see
  // normalizePaymentsEnabled. `configReady` holds the spinner so a payments-off instance never flashes
  // the subscribe gate while /Settings/public is still in flight.
  const { config, ready: configReady } = usePublicConfig();
  const paymentsEnabled = config.paymentsEnabled !== false;

  if (params.id === ":id") navigate("/library");

  // KAN-165: view after 10 s of real playback + progress saves (signed-in only). Active only while the
  // inline <video> is mounted (the same condition frameInner renders it under).
  const videoMounted = !loading && configReady && !(isVr && deovr) && !!videoUrl;
  usePlaybackEngagement(videoRef, { videoId: params.id, active: videoMounted, isAuthenticated });

  // Seek to the offered position (once the media knows its timeline) and start playing.
  const startAt = (seconds) => {
    setResumeAt(null);
    const video = videoRef.current;
    if (!video) return;
    const go = () => {
      video.currentTime = seconds;
      const p = video.play();
      if (p && typeof p.catch === "function") p.catch(() => {}); // autoplay refused: the user presses play
    };
    if (video.readyState >= 1) go();
    else video.addEventListener("loadedmetadata", go, { once: true });
  };

  useEffect(() => {
    fetchPlayerData();
  }, []);

  const handleShare = async () => {
    const url = window.location.href;
    try {
      if (navigator.share) await navigator.share({ title: videoTitle, url });
      else if (navigator.clipboard) await navigator.clipboard.writeText(url);
    } catch {
      // user dismissed the share sheet
    }
  };

  // Attach hls.js (or native HLS on Safari) once we have a protected master playlist URL.
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !videoUrl) return;

    let hls;
    const isHls = videoUrl.includes(".m3u8");

    // Engine selection: PREFER hls.js wherever it can run (MSE — Chrome, Firefox, Edge, Android,
    // desktop Safari) so the JS-driven ABR + quality selector are available. Fall back to NATIVE
    // HLS only where hls.js is unsupported (iOS / older Safari — Hls.isSupported() === false), where
    // the browser does ABR internally and exposes no JS level control, so the gear stays hidden.
    //
    // BUG FIX: the previous condition gated hls.js on `!video.canPlayType('.../mpegurl')`, i.e. it
    // used hls.js ONLY when the browser had no native HLS. Any browser reporting native HLS
    // (Chrome Android + several Chromium/Edge builds return "maybe") took the native path instead —
    // no hls instance, so <QualitySelector> got null and the gear never appeared even though hls.js
    // was fully available. Keying on Hls.isSupported() alone is the standard hls.js pattern and
    // guarantees an instance (and the gear) on every MSE-capable browser.
    if (isHls && Hls.isSupported()) {
      // Child variant/segment URIs already carry ?token=&exp= — the media Worker rewrites every
      // playlist body server-side (browsers/hls.js don't reliably propagate the query on playlist
      // sub-requests, so client-side xhrSetup re-appending was unreliable and is now gone).
      hls = new Hls({
        // COLD-START TUNING. Seed a CAUTIOUS default bandwidth estimate (~600 kbps) so the initial
        // auto level-pick lands on the LOWEST rung on a weak/unknown network: the first segment is
        // small and playback starts fast instead of opening on 1080p and grinding. hls.js then
        // measures real throughput from that first fetch and climbs within a segment or two.
        // Chosen over startLevel:0 deliberately — startLevel:0 would FORCE 480p even on a gigabit
        // link (a visible low-then-jump), whereas a low default estimate lets a fast link measure
        // high immediately and effectively start high. Cautious cold start, no penalty when fast.
        abrEwmaDefaultEstimate: 600000,
      });
      hls.loadSource(videoUrl);
      hls.attachMedia(video);
      // Expose the instance so the quality selector can read hls.levels + drive hls.currentLevel.
      setHlsInstance(hls);
    } else {
      // Native HLS (iOS / older Safari) or a non-HLS src: the Worker's rewritten playlists carry the
      // token on every child URI too. No hls.js instance -> the selector self-hides (native controls).
      setHlsInstance(null);
      video.src = videoUrl;
    }

    return () => {
      setHlsInstance(null);
      if (hls) hls.destroy();
    };
  }, [videoUrl]);

  // ── quality-overlay auto-hide (mirrors native <video controls> idle-hide) ─────────────────────
  // ~2.7s of no pointer activity WHILE PLAYING hides the overlay; any activity brings it back.
  // It is force-shown whenever the video is paused, the dropdown is open, or the pointer is over
  // the control itself — and the hide timer never runs in those states.
  const HIDE_MS = 2700;

  const clearHideTimer = useCallback(() => {
    if (hideTimerRef.current) {
      clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
  }, []);

  const scheduleHide = useCallback(() => {
    clearHideTimer();
    // Only auto-hide while actively playing and nothing is forcing visibility.
    if (!videoPaused && !qselOpen && !qselHover) {
      hideTimerRef.current = setTimeout(() => setControlsVisible(false), HIDE_MS);
    }
  }, [clearHideTimer, videoPaused, qselOpen, qselHover]);

  // Pointer/touch activity over the frame: reveal, then restart the idle timer.
  const bumpControls = useCallback(() => {
    setControlsVisible(true);
    scheduleHide();
  }, [scheduleHide]);

  // React to force-visible transitions: paused / dropdown-open / hovering the control keep it
  // shown and cancel the timer; returning to plain playback (re)starts the idle countdown.
  useEffect(() => {
    if (videoPaused || qselOpen || qselHover) {
      clearHideTimer();
      setControlsVisible(true);
    } else {
      scheduleHide();
    }
    return clearHideTimer;
  }, [videoPaused, qselOpen, qselHover, scheduleHide, clearHideTimer]);

  // The overlay is visible when the controls are showing OR any force-visible condition holds
  // (guards against a one-frame flicker before the effect above runs).
  const overlayVisible = controlsVisible || videoPaused || qselOpen || qselHover;

  async function fetchPlayerData() {
    setLoading(true);
    // Credentialed (KAN-165): for a signed-in viewer the metadata carries progressSeconds (KAN-164), which
    // drives the cross-device "Resume from" offer. Anonymous callers get the same payload as before.
    const apiResponse = await authFetch(
      `https://${runtimeConfig.apiAddress}/blobs/getMetadata?Id=${params.id}`
    );

    const blobResponseJson = await apiResponse.json();
    setUploadDate(blobResponseJson.createdOn);
    setVideoTitle(blobResponseJson.name);
    const sanitizedHTML = DOMPurify.sanitize(blobResponseJson.description);
    setVideoDescription(sanitizedHTML);

    setCollectionId(blobResponseJson.collectionId || null);
    setCommentsEnabled(blobResponseJson.commentsEnabled !== false);
    setEngagement({
      viewCount: blobResponseJson.viewCount,
      likeCount: blobResponseJson.likeCount,
      likedByMe: !!blobResponseJson.likedByMe,
      inWatchlist: !!blobResponseJson.inWatchlist,
    });

    // VR films (screenType/is3d present) are handed off to the DeoVR app rather than played inline —
    // the browser <video> can't render an equirectangular 360 frame. Fetch the server-signed launch.
    const vr = !!blobResponseJson.screenType || blobResponseJson.is3d != null;
    setIsVr(vr);
    if (vr) {
      setThumbnailUrl(blobResponseJson.thumbnailUrl || "");
      await fetchDeoVRLaunch();
      setLoading(false);
      return;
    }

    // Access is decided server-side (public OR subscription OR a per-video/collection entitlement).
    // ALWAYS ask — public (Free) videos return a token for anonymous visitors too; a 403 falls through
    // to the subscribe/buy box. (Gating this on isAuthenticated hid public videos from anonymous users.)
    const url = await fetchPlaybackUrl();
    if (url) {
      setVideoUrl(url);
      setResumeAt(resumeOffer(blobResponseJson.progressSeconds, blobResponseJson.durationSeconds));
    } else {
      // Public poster served ungated by the media Worker (thumbnails/{id}.jpg); the API resolves the
      // full URL (null when there is no thumbnail, in which case the gate falls back to the gradient).
      setThumbnailUrl(blobResponseJson.thumbnailUrl || "");
    }
    setLoading(false);
  }

  // VR: obtain a server-signed DeoVR launch (deeplink + tokenized descriptor URL). Same access gate as
  // 2D playback — a non-entitled caller gets 403 and falls through to the subscribe/buy box. The signed
  // R2/Worker URL lives inside the descriptor the DeoVR app fetches; no CDN URL is exposed to the client.
  async function fetchDeoVRLaunch() {
    try {
      // authFetch (KAN-155) refreshes once and retries once on a 401, but only for a browser that had a
      // session; an expired session is routed to login by AuthContext. Any remaining 401/403 -> gate.
      const res = await authFetch(
        `https://${runtimeConfig.apiAddress}/api/videos/${params.id}/deovr-launch`,
        { method: "GET" }
      );
      if (!res.ok) { setDeovr(null); return; } // 401/403 -> no access -> gate
      setDeovr(await res.json());
    } catch (error) {
      console.log("Failed to obtain DeoVR launch: ", error);
      setDeovr(null);
    }
  }

  // Hand the film off to the DeoVR app. VR headsets / desktop follow the deeplink directly; phones can't
  // launch it, so they get a prompt pointing at a headset / the DeoVR download.
  const openInDeoVR = () => {
    if (!deovr?.deeplinkUrl) return;
    if (isMobilePhone) {
      setShowDeoVRPrompt(true);
    } else {
      window.location.href = deovr.deeplinkUrl;
      setTimeout(() => setShowDeoVRPrompt(true), 2000);
    }
  };

  // Obtain a protected HLS playback URL (master.m3u8 + token) from the API. Access is the
  // subscription gate server-side: a non-subscriber receives 403 and sees the subscribe box.
  async function fetchPlaybackUrl() {
    try {
      // Since KAN-153 /Playback answers 401 to an ANONYMOUS visitor on a gated video too. authFetch
      // (KAN-155) refreshes + retries only when this browser had a session, and only a session that
      // really ended is routed to "Please login again" (by AuthContext). So a 401 that comes back here
      // means "no usable session": show the login/subscribe gate, never /logout (KAN-218 F2).
      const response = await authFetch(
        `https://${runtimeConfig.apiAddress}/Playback/${params.id}`,
        { method: "GET" }
      );
      if (response.ok) {
        const data = await response.json();
        return data.url;
      } else if (response.status === 401 || response.status === 403) {
        // No session, or not entitled for this content -> fall through to the gate.
        return "";
      } else {
        // A server error is not a session problem: it used to navigate to /logout, which showed
        // "Please login again" even to a visitor who was never logged in. Show the gate instead.
        console.log(`Failed to obtain playback URL: HTTP ${response.status}`);
      }
    } catch (error) {
      console.log("Failed to obtain playback URL: ", error);
    }
    return "";
  }

  // When playback isn't available to an authenticated user (403), offer one-time purchase options in
  // addition to subscribing. Each BuyButton renders only if the target is individually purchasable.
  // KAN-111: never with payments off — no price, no checkout link.
  const buyOptions =
    paymentsEnabled && !loading && !videoUrl && isAuthenticated ? (
      <div style={{ textAlign: "center", margin: "1rem" }}>
        <BuyButton targetType={0} targetId={params.id} label="Buy this video" />
        {collectionId && (
          <BuyButton
            targetType={1}
            targetId={collectionId}
            label="Buy the whole collection"
          />
        )}
      </div>
    ) : null;

  // MyHub: rebuilt to myhub_player.html — breadcrumb, 16/9 framed player, title/meta + share, a navy
  // description card, and an up-next rail (stacks under the player on tablet/phone). Same playback +
  // gating logic (HLS attach, 403 → subscribe/buy box); only presentation changed.
  // VR film with a granted launch -> a poster + "Open in DeoVR" CTA (the headset app plays it).
  const deoVRFrame = (
    <div
      className="mh-player-gate"
      style={thumbnailUrl ? { backgroundImage: `url(${thumbnailUrl})` } : undefined}
    >
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 14, background: "color-mix(in srgb, var(--c-surface-0) 72%, transparent)", padding: "22px 26px", borderRadius: 12, maxWidth: 380 }}>
        <span style={{ color: "#fff", fontSize: 15, textAlign: "center", lineHeight: 1.4 }}>{t("MhVrHint")}</span>
        <button type="button" onClick={openInDeoVR}
          style={{ background: "var(--c-gold)", color: "var(--c-on-gold)", border: "none", borderRadius: 8, padding: "10px 22px", fontWeight: 700, fontSize: 14, cursor: "pointer" }}>
          🥽 {t("MhOpenInDeoVR")}
        </button>
      </div>
    </div>
  );

  // KAN-111: the payments-off gate. An anonymous visitor is asked to create a free account (the
  // FreeForRegistered case) and may log in instead; a signed-in viewer who is still refused has nothing
  // to register or buy, so they get a plain "not available" message and no CTA at all. The CTAs stay
  // dead until auth settles: isAuthenticated reads false during hydration, and registration is not
  // idempotent.
  const registerGate = (
    <div
      className="mh-player-gate mh-player-gate-register"
      style={thumbnailUrl ? { backgroundImage: `url(${thumbnailUrl})` } : undefined}
    >
      <div className="mh-player-gate-card">
        <span className="mh-player-gate-msg">
          {isAuthenticated ? t("PpGateUnavailable") : t("PpGateRegisterToWatch")}
        </span>
        {!isAuthenticated && (
          <>
            <button
              type="button"
              className="mh-player-gate-cta"
              disabled={!authResolved}
              onClick={() => { window.location = ACCOUNT_PATHS.register; }}
            >
              {t("PpGateCreateFreeAccount")}
            </button>
            <button
              type="button"
              className="mh-player-gate-link"
              disabled={!authResolved}
              onClick={() => login(location.pathname)}
            >
              {t("PpGateHaveAccount")}
            </button>
          </>
        )}
      </div>
    </div>
  );

  const frameInner = loading || !configReady ? (
    <div className="mh-player-loading">
      <CircularProgress sx={{ color: "var(--c-gold)" }} />
    </div>
  ) : isVr && deovr ? (
    deoVRFrame
  ) : videoUrl ? (
    <video
      ref={videoRef}
      controls
      playsInline
      className="mh-player-video"
      onPlay={() => { setVideoPaused(false); setResumeAt(null); bumpControls(); }}
      onPause={() => setVideoPaused(true)}
    />
  ) : !paymentsEnabled ? (
    registerGate
  ) : (
    <div
      className="mh-player-gate"
      style={thumbnailUrl ? { backgroundImage: `url(${thumbnailUrl})` } : undefined}
      onClick={() =>
        isAuthenticated ? navigate("/subscribe") : login(location.pathname)
      }
    >
      <div className="mh-player-gate-ico">
        {isAuthenticated ? <ShopIcon /> : <LockOutlined />}
      </div>
    </div>
  );

  // SFW DeoVR prompt (phones can't launch the deeplink; desktop may not have DeoVR installed yet).
  const deoVRPromptOverlay = showDeoVRPrompt ? (
    <div style={{ position: "fixed", bottom: 0, left: 0, right: 0, zIndex: 9998, background: "#1a1a1a", color: "#fff", padding: "16px 24px", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16, boxSizing: "border-box" }}>
      <span style={{ flex: 1, fontSize: 14, lineHeight: 1.4 }}>
        {isMobilePhone ? t("MhVrPromptMobile") : t("MhVrPromptDesktop")}
      </span>
      <div style={{ display: "flex", gap: 8, flexShrink: 0 }}>
        <a href={isMobilePhone ? "https://www.meta.com/quest/" : "https://www.deovr.com/app"} target="_blank" rel="noopener noreferrer"
          style={{ background: "var(--c-gold)", color: "var(--c-on-gold)", padding: "8px 16px", borderRadius: 6, textDecoration: "none", fontWeight: 700, fontSize: 13, whiteSpace: "nowrap" }}>
          {isMobilePhone ? t("MhVrGetHeadset") : t("MhVrGetDeoVR")}
        </a>
        <button onClick={() => setShowDeoVRPrompt(false)}
          style={{ background: "transparent", color: "#fff", border: "1px solid #666", padding: "8px 16px", borderRadius: 6, fontSize: 13, cursor: "pointer", whiteSpace: "nowrap" }}>
          {t("MhDismiss")}
        </button>
      </div>
    </div>
  ) : null;

  return (
    <>
    <div className="mh-player">
      <div className="mh-player-main">
        <div className="mh-player-crumbs">
          <Link to="/library" className="mh-crumb-lnk">{t("PpLibrary")}</Link>
          <span aria-hidden="true">›</span>
          <span className="mh-crumb-cur">{videoTitle}</span>
        </div>
        <div
          className="mh-player-frame"
          onPointerMove={bumpControls}
          onPointerEnter={bumpControls}
          onTouchStart={bumpControls}
        >
          {frameInner}
          {/* KAN-165: resume offer for a video left in progress (on this or another device). Playing via the
              native controls dismisses it too. */}
          {videoMounted && resumeAt != null && (
            <div className="mh-player-gate mh-player-resume" data-testid="resume-offer">
              <div className="mh-player-gate-card">
                <span className="mh-player-gate-msg">{t("PpResumePrompt")}</span>
                <button type="button" className="mh-player-gate-cta" onClick={() => startAt(resumeAt)}>
                  {t("PpResumeFrom", { time: formatTimestamp(resumeAt) })}
                </button>
                <button type="button" className="mh-player-gate-link" onClick={() => startAt(0)}>
                  {t("PpStartOver")}
                </button>
              </div>
            </div>
          )}
          {/* Quality menu overlays the frame (top-right); fades in/out with the controls. Self-hides
              on native HLS or a single rung. */}
          {videoUrl && !isVr && (
            <QualitySelector
              hls={hlsInstance}
              visible={overlayVisible}
              onOpenChange={setQselOpen}
              onHoverChange={setQselHover}
            />
          )}
        </div>
        {buyOptions}
        <div className="mh-player-meta">
          <div>
            <div className="mh-player-title">{videoTitle}</div>
            {uploadDate && <div className="mh-player-date">{formatDateTime(uploadDate, language)}</div>}
            {engagement && <TileStats video={engagement} className="mh-player-date" />}
          </div>
          <div className="mh-player-actions">
            {engagement && (
              <EngagementButtons
                videoId={params.id}
                likedByMe={engagement.likedByMe}
                likeCount={engagement.likeCount}
                inWatchlist={engagement.inWatchlist}
              />
            )}
            <button type="button" className="mh-player-actbtn" onClick={handleShare}>
              <span aria-hidden="true">↗</span>{t("MhShare")}
            </button>
          </div>
        </div>
        {videoDescription && (
          <div
            className="mh-player-desc ql-editor"
            dangerouslySetInnerHTML={{ __html: videoDescription }}
          />
        )}
        <Comments videoId={params.id} commentsEnabled={commentsEnabled} />
      </div>
      <RelatedRail videoId={params.id} />
    </div>
    {deoVRPromptOverlay}
    </>
  );
};
export default Player;
