import { useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";

/**
 * Pages sharing a nav category, as one entry with a menu. A mouse opens it by hovering; a click, a tap or Enter pins it
 * open and closes it again. Escape closes it and gives the focus back; leaving it or opening a page closes it too.
 * `variant`: "bar" hangs under the top bar, "bottom" stands on the phone's bottom bar.
 */
export default function NavDropdown({ id, label, items, variant, renderItem }) {
  const { pathname } = useLocation();
  const [pinned, setPinned] = useState(false);
  const [hovered, setHovered] = useState(false);
  const root = useRef(null);
  const head = useRef(null);
  const open = pinned || hovered;
  const close = () => { setPinned(false); setHovered(false); };

  useEffect(close, [pathname]);
  useEffect(() => {
    if (!open) return undefined;
    const outside = (e) => { if (!root.current?.contains(e.target)) close(); };
    const escape = (e) => {
      if (e.key !== "Escape") return;
      if (root.current?.contains(document.activeElement)) head.current?.focus();
      close();
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  const bottom = variant === "bottom";
  const active = items.some((i) => i.to === pathname);
  const item = bottom ? "mh-bn-item mh-bn-grouphead" : "mh-nav-item mh-nav-grouphead";
  return (
    <div
      className={bottom ? "mh-bn-group" : "mh-hnav-group"}
      ref={root}
      onPointerEnter={(e) => { if (e.pointerType !== "touch") setHovered(true); }}
      onPointerLeave={() => setHovered(false)}
      onBlur={(e) => { if (e.relatedTarget && !root.current.contains(e.relatedTarget)) close(); }}
    >
      <button ref={head} type="button" className={`${item}${open ? " open" : ""}${active ? " active" : ""}`}
        aria-expanded={open} aria-controls={id} onClick={() => (pinned ? close() : setPinned(true))}>
        {bottom
          ? <><span className="mh-bn-ico" aria-hidden="true">{open ? "▼" : "▲"}</span><span className="mh-bn-label">{label}</span></>
          : <>{label}<span className="mh-nav-caret" aria-hidden="true">{open ? "▲" : "▼"}</span></>}
      </button>
      <div id={id} className={bottom ? "mh-bn-menu" : "mh-hnav-menu"} hidden={!open} onClick={close}>
        {items.map(renderItem)}
      </div>
    </div>
  );
}
