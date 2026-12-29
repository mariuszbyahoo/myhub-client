import { useCallback, useEffect, useRef, useState } from "react";
import Hls from "hls.js";
import { useTranslation } from "react-i18next";
import { useAuth } from "../Account/AuthContext";
import styles from "./PromoCarousel.module.css";
import { authFetch } from "../Account/authSession";
import runtimeConfig from "../../runtimeConfig";

// One promo player. Attaches hls.js (or native HLS on Safari) to the signed manifest URL — the same
// mechanism Player.js uses. The manifest is publicly playable (the access resolver grants promo films to
// anonymous callers), so no auth is needed here.
// Exported so the Section Engine's in-app VideoShowcase renderer reuses the SAME hls.js unit (no dup).
export const PromoPlayer = ({ promo }) => {
  const videoRef = useRef(null);
  useEffect(() => {
    const video = videoRef.current;
    const url = promo?.manifestUrl;
    if (!video || !url) return undefined;
    let hls;
    const isHls = url.includes(".m3u8");
    // Prefer hls.js wherever it can run (same fix as Player.js): keying on Hls.isSupported() alone,
    // not on the absence of native HLS, so dual-support browsers (Chrome Android, some Chromium/Edge)
    // use hls.js and get the cold-start tuning below instead of native ABR.
    if (isHls && Hls.isSupported()) {
      // Same cold-start tuning as the main Player: a cautious default bandwidth estimate so this
      // autoplay promo — the prospect-facing hero on /about and /showcase, often the FIRST video a
      // cold visitor loads — starts on the lowest rung on a weak network and ramps up, rather than
      // stalling on a high rung. See Player.js for the full rationale.
      // LANDING-HERO-WEIGHT: this is an EMBED player (marketing/hero), NOT the library /player/:id.
      // Cap its network cost — pin the FIRST segment to the lowest rung (startLevel:0), cap the rung to
      // the rendered element size (capLevelToPlayerSize — re-evaluates on resize/fullscreen, so quality
      // rises when the element grows), and hold only ~8 s of buffer ahead instead of deep-buffering a
      // whole 1080p walkthrough. The gear/full-quality path stays on Player.js only.
      // maxBufferLength is only hls.js's buffer TARGET/minimum; on a fast CDN the buffer otherwise grows
      // toward maxMaxBufferLength (600 s default), so a short promo buffers nearly whole. maxMaxBufferLength:8
      // is the HARD cap that actually holds ~8 s (proven on prod's fast CDN, where 8 s alone did not).
      hls = new Hls({
        abrEwmaDefaultEstimate: 600000,
        capLevelToPlayerSize: true,
        maxBufferLength: 8,
        maxMaxBufferLength: 8,
        startLevel: 0,
      });
      hls.loadSource(url);
      hls.attachMedia(video);
    } else {
      video.src = url;
    }
    return () => {
      if (hls) hls.destroy();
    };
  }, [promo?.manifestUrl]);

  return (
    <video
      ref={videoRef}
      className={styles.video}
      controls
      playsInline
      preload="metadata"
      poster={promo?.posterUrl || undefined}
    />
  );
};

// The /about hero carousel: a horizontally scrollable row of promo players fed by GET /About/promos.
// Zero promo films => renders NOTHING (the /about page stays text-only).
const PromoCarousel = () => {
  const { t } = useTranslation();
  const { userRole } = useAuth();
  const isAdmin = userRole === "admin" || userRole === "ADMIN";
  const [promos, setPromos] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await authFetch(`https://${runtimeConfig.apiAddress}/About/promos`, {
        credentials: "include",
      });
      if (res.ok) {
        const data = await res.json();
        setPromos(Array.isArray(data) ? data : []);
      }
    } catch {
      // no carousel on error — /about degrades to text-only
    } finally {
      setLoaded(true);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // Admin: unmark a promo (PUT /Films/{id}/promo {isPromo:false}) — the /about carousel is where a promo
  // tile normally lives, since promo films are hidden from the library.
  const unmark = async (metadataId) => {
    setBusy(true);
    try {
      await authFetch(`https://${runtimeConfig.apiAddress}/Films/${metadataId}/promo`, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ isPromo: false }),
      });
      await load();
    } finally {
      setBusy(false);
    }
  };

  // Admin: reorder (PUT /About/promos/order with the reordered metadataId list). Position is meaningful
  // only here, so the arrows live only on the carousel.
  const move = async (index, delta) => {
    const j = index + delta;
    if (j < 0 || j >= promos.length) return;
    const order = promos.map((p) => p.metadataId);
    [order[index], order[j]] = [order[j], order[index]];
    setBusy(true);
    try {
      const res = await authFetch(`https://${runtimeConfig.apiAddress}/About/promos/order`, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ orderedVideoIds: order }),
      });
      if (res.ok) await load();
    } finally {
      setBusy(false);
    }
  };

  if (!loaded || promos.length === 0) return null; // text-only hero when there are no promos

  return (
    <section className={styles.wrap} aria-label={t("AboutPromoTitle")}>
      <div className={styles.rail}>
        {promos.map((p, i) => (
          <div className={styles.item} key={p.metadataId}>
            <PromoPlayer promo={p} />
            {isAdmin && (
              <div className={styles.adminBar}>
                <button type="button" className={styles.adminBtn} disabled={busy || i === 0}
                  onClick={() => move(i, -1)} aria-label={t("MhMoveLeft")} title={t("MhMoveLeft")}>◀</button>
                <button type="button" className={styles.adminBtn} disabled={busy}
                  onClick={() => unmark(p.metadataId)} aria-label={t("MhUnpromo")} title={t("MhUnpromo")}>✕</button>
                <button type="button" className={styles.adminBtn} disabled={busy || i === promos.length - 1}
                  onClick={() => move(i, 1)} aria-label={t("MhMoveRight")} title={t("MhMoveRight")}>▶</button>
              </div>
            )}
          </div>
        ))}
      </div>
    </section>
  );
};

export default PromoCarousel;
