import { useEffect, useRef } from "react";
import { createPlaybackTracker } from "./playbackTracker";
import { reportView, saveProgress } from "./engagementApi";

/**
 * Wires the player's <video> to the engagement API (KAN-165): a view after 10 s of real playback (anonymous
 * viewers too; the server decides whether it counts) and, for signed-in viewers only, progress saves.
 *
 * `active` must be true only while the <video> element is mounted. Leaving the player inside the SPA (no
 * pagehide) flushes the last position on unmount.
 */
export function usePlaybackEngagement(videoRef, { videoId, active, isAuthenticated }) {
  const authRef = useRef(isAuthenticated);
  authRef.current = isAuthenticated;
  const viewReportedFor = useRef(null); // once per page load, even if the tracker is re-created

  useEffect(() => {
    const media = videoRef.current;
    if (!active || !media || !videoId) return undefined;
    const tracker = createPlaybackTracker(media, {
      onView: () => {
        if (viewReportedFor.current === videoId) return;
        viewReportedFor.current = videoId;
        reportView(videoId);
      },
      onProgress: (position, { keepalive }) => {
        if (authRef.current) saveProgress(videoId, position, { keepalive });
      },
    });
    return () => {
      tracker.flush("unmount", { keepalive: true });
      tracker.destroy();
    };
  }, [videoRef, videoId, active]);
}
