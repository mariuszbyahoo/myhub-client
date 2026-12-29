// playbackTracker.js: the framework-free half of the player's engagement hooks (KAN-165).
//
// It watches ONE media element and answers two questions:
//   * View: has the viewer ACTUALLY played >= 10 s of this video? Only real playback counts: the
//     currentTime delta between two consecutive `timeupdate`s while playing. A seek (scrubbing straight to
//     30 s), a pause or a buffering stall breaks the chain, so the jump itself is never counted. The view is
//     reported once per tracker (one tracker per page load).
//   * Progress: the position to save, every ~15 s of wall-clock time while playing, plus a flush on pause,
//     `ended`, the tab going hidden (`visibilitychange`) and `pagehide`. The last two are sent with
//     keepalive so the request survives the page being torn down.
//
// Progress is only written after this page has really played something: opening a video on a second
// device and closing it without pressing play must never overwrite the position saved on the first one
// with 0 (that would break cross-device resume). A flush that would repeat the last saved whole second is
// skipped.
//
// Everything that touches the network lives in the callbacks; the clock and the document/window are
// injectable, so the rules above are unit-tested against a fake media element.

export const VIEW_THRESHOLD_SECONDS = 10;
export const PROGRESS_INTERVAL_MS = 15 * 1000;
// A single timeupdate delta larger than this (scaled by playbackRate) is a jump, not playback. Browsers fire
// timeupdate every 15-250 ms, so real playback never comes close.
export const MAX_TICK_SECONDS = 2;

/**
 * @param media  an HTMLMediaElement (or anything with currentTime/paused/seeking/playbackRate + events)
 * @param opts.onView      () => void, called once when played seconds reach the threshold
 * @param opts.onProgress  (positionSeconds, { keepalive, reason }) => void
 * @returns { playedSeconds(), flush(reason, { keepalive }), destroy() }
 */
export function createPlaybackTracker(media, opts = {}) {
  const {
    onView = () => {},
    onProgress = () => {},
    now = () => Date.now(),
    viewThresholdSeconds = VIEW_THRESHOLD_SECONDS,
    progressIntervalMs = PROGRESS_INTERVAL_MS,
    doc = typeof document !== "undefined" ? document : null,
    win = typeof window !== "undefined" ? window : null,
  } = opts;

  let played = 0; // seconds of real playback accumulated on this page
  let lastTime = null; // currentTime at the previous counted tick; null = chain broken (re-anchor next tick)
  let viewReported = false;
  let hasPlayed = false; // playback really started at least once on this page
  let windowStart = null; // wall-clock start of the current ~15 s progress window
  let lastSentPosition = null; // whole seconds of the last progress sent

  const position = () => Number(media.currentTime) || 0;

  const send = (reason, keepalive) => {
    const pos = position();
    lastSentPosition = Math.floor(pos);
    windowStart = now();
    onProgress(pos, { keepalive, reason });
  };

  const flush = (reason, { keepalive = false } = {}) => {
    if (!hasPlayed) return;
    if (Math.floor(position()) === lastSentPosition) return;
    send(reason, keepalive);
  };

  const breakChain = () => {
    lastTime = null;
  };

  const onPlaying = () => {
    hasPlayed = true;
    lastTime = position();
    if (windowStart === null) windowStart = now();
  };

  const onTimeUpdate = () => {
    if (media.paused || media.seeking) {
      lastTime = null;
      return;
    }
    const current = position();
    if (lastTime === null) {
      // First tick after a seek/stall/resume: anchor only, count nothing.
      lastTime = current;
      return;
    }
    const delta = current - lastTime;
    lastTime = current;
    const rate = Math.max(1, Number(media.playbackRate) || 1);
    if (delta > 0 && delta <= MAX_TICK_SECONDS * rate) {
      played += delta;
      if (!viewReported && played >= viewThresholdSeconds) {
        viewReported = true;
        onView();
      }
    }

    if (hasPlayed) {
      if (windowStart === null) windowStart = now();
      else if (now() - windowStart >= progressIntervalMs) send("interval", false);
    }
  };

  const onPause = () => {
    breakChain();
    flush("pause");
  };
  const onEnded = () => {
    breakChain();
    flush("ended");
  };
  const onVisibility = () => {
    if (doc && doc.visibilityState === "hidden") flush("hidden", { keepalive: true });
  };
  const onPageHide = () => flush("pagehide", { keepalive: true });

  const mediaHandlers = {
    playing: onPlaying,
    timeupdate: onTimeUpdate,
    seeking: breakChain,
    seeked: breakChain,
    waiting: breakChain, // buffering
    emptied: breakChain,
    pause: onPause,
    ended: onEnded,
  };
  Object.entries(mediaHandlers).forEach(([e, h]) => media.addEventListener(e, h));
  if (doc) doc.addEventListener("visibilitychange", onVisibility);
  if (win) win.addEventListener("pagehide", onPageHide);

  return {
    playedSeconds: () => played,
    flush,
    destroy() {
      Object.entries(mediaHandlers).forEach(([e, h]) => media.removeEventListener(e, h));
      if (doc) doc.removeEventListener("visibilitychange", onVisibility);
      if (win) win.removeEventListener("pagehide", onPageHide);
    },
  };
}

// Server rule (KAN-162, IWatchProgressService): "in progress" = 5 % < position < 95 % of a known duration.
export const RESUME_MIN_RATIO = 0.05;
export const RESUME_MAX_RATIO = 0.95;

/** The position to offer "Resume from" for, or null when there is nothing to resume. */
export function resumeOffer(progressSeconds, durationSeconds) {
  const pos = Number(progressSeconds);
  const dur = Number(durationSeconds);
  if (progressSeconds == null || durationSeconds == null) return null;
  if (!Number.isFinite(pos) || !Number.isFinite(dur) || dur <= 0 || pos <= 0) return null;
  if (pos <= dur * RESUME_MIN_RATIO || pos >= dur * RESUME_MAX_RATIO) return null;
  return pos;
}

/** 83 -> "1:23", 3723 -> "1:02:03". */
export function formatTimestamp(totalSeconds) {
  const s = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
}
