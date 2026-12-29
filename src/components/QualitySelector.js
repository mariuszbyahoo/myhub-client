import { useEffect, useRef, useState } from "react";
import Hls from "hls.js";

// Gear/quality menu for an hls.js player. Given a LIVE Hls instance, it lists "Auto" + each
// rendition (highest first) and lets the viewer pin one (hls.currentLevel = index) or return to
// adaptive (hls.currentLevel = -1). It is a pure UI over hls.js state — it never fetches or signs.
//
// Renders NOTHING when:
//   • hls is null — the native/Safari HLS path (video.src) gives no JS level control, so there's no
//     custom menu to show (native controls stay), and
//   • there are fewer than 2 levels — a source-capped single rendition has nothing to choose.
//
// Reused by the main Player and (optionally) the promo PromoPlayer, so it keeps all hls wiring here.
//
// `visible` fades the control in/out in sync with the player's controls (Player owns the timing).
// `onOpenChange`/`onHoverChange` report the dropdown-open and pointer-over states UP so Player can
// keep the controls shown (and hold the hide timer) while either is active.
const QualitySelector = ({ hls, visible = true, onOpenChange, onHoverChange }) => {
  // levels: [{ index, height, bitrate }] in the ORIGINAL hls.levels order (index is what we set).
  const [levels, setLevels] = useState([]);
  // selectedIndex: the viewer's choice — -1 = Auto, else a pinned level index.
  const [selectedIndex, setSelectedIndex] = useState(-1);
  // activeIndex: the level ACTUALLY playing (from LEVEL_SWITCHED), so "Auto" can show "(720p)".
  const [activeIndex, setActiveIndex] = useState(-1);
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);

  // Report open/hover state up so Player holds the controls (and the hide timer) while active.
  useEffect(() => { onOpenChange?.(open); }, [open, onOpenChange]);

  // Subscribe to the hls instance: read levels (now or on MANIFEST_PARSED) and track the active level.
  useEffect(() => {
    if (!hls) {
      setLevels([]);
      return undefined;
    }

    const sync = () => {
      const ls = (hls.levels || []).map((l, index) => ({
        index,
        height: l.height || 0,
        bitrate: l.bitrate || 0,
      }));
      setLevels(ls);
      // manualLevel is the forced level (-1 = auto); reflect the current player state on (re)mount.
      setSelectedIndex(typeof hls.manualLevel === "number" ? hls.manualLevel : -1);
      const active = typeof hls.currentLevel === "number" ? hls.currentLevel : -1;
      setActiveIndex(active);
    };

    const onSwitched = (_evt, data) => {
      if (data && typeof data.level === "number") setActiveIndex(data.level);
    };

    hls.on(Hls.Events.MANIFEST_PARSED, sync);
    hls.on(Hls.Events.LEVEL_SWITCHED, onSwitched);
    // If the manifest already parsed before this component mounted, seed immediately.
    if (hls.levels && hls.levels.length) sync();

    return () => {
      hls.off(Hls.Events.MANIFEST_PARSED, sync);
      hls.off(Hls.Events.LEVEL_SWITCHED, onSwitched);
    };
  }, [hls]);

  // Close the menu on an outside click or Escape.
  useEffect(() => {
    if (!open) return undefined;
    const onDocClick = (e) => {
      if (rootRef.current && !rootRef.current.contains(e.target)) setOpen(false);
    };
    const onKey = (e) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDocClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  // Nothing to choose from: native path (no hls) or a single-rendition source.
  if (!hls || levels.length < 2) return null;

  const select = (index) => {
    hls.currentLevel = index; // -1 restores adaptive; >= 0 pins the rendition
    setSelectedIndex(index);
    setOpen(false);
  };

  const label = (height, bitrate) =>
    height > 0 ? `${height}p` : bitrate > 0 ? `${Math.round(bitrate / 1000)} kbps` : "Rendition";

  // Highest first, keeping each level's original index for currentLevel.
  const ordered = [...levels].sort((a, b) => b.height - a.height || b.bitrate - a.bitrate);
  const activeLabel =
    activeIndex >= 0 && levels[activeIndex]
      ? ` (${label(levels[activeIndex].height, levels[activeIndex].bitrate)})`
      : "";

  return (
    <div
      className={`mh-qsel${visible ? "" : " mh-qsel-hidden"}`}
      ref={rootRef}
      onPointerEnter={() => onHoverChange?.(true)}
      onPointerLeave={() => onHoverChange?.(false)}
    >
      <button
        type="button"
        className="mh-qsel-btn"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Video quality"
        title="Quality"
        onClick={() => setOpen((o) => !o)}
      >
        <span aria-hidden="true">⚙</span>
        <span className="mh-qsel-cur">
          {selectedIndex === -1
            ? "Auto"
            : label(levels[selectedIndex]?.height, levels[selectedIndex]?.bitrate)}
        </span>
      </button>

      {open && (
        <div className="mh-qsel-menu" role="menu">
          <button
            type="button"
            role="menuitemradio"
            aria-checked={selectedIndex === -1}
            className={`mh-qsel-item${selectedIndex === -1 ? " active" : ""}`}
            onClick={() => select(-1)}
          >
            <span className="mh-qsel-check" aria-hidden="true">
              {selectedIndex === -1 ? "✓" : ""}
            </span>
            Auto{activeLabel}
          </button>
          {ordered.map((l) => (
            <button
              key={l.index}
              type="button"
              role="menuitemradio"
              aria-checked={selectedIndex === l.index}
              className={`mh-qsel-item${selectedIndex === l.index ? " active" : ""}`}
              onClick={() => select(l.index)}
            >
              <span className="mh-qsel-check" aria-hidden="true">
                {selectedIndex === l.index ? "✓" : ""}
              </span>
              {label(l.height, l.bitrate)}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

export default QualitySelector;
