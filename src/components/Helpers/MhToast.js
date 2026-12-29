import { useEffect } from "react";
import { useTranslation } from "react-i18next";

// Shared transient popup feedback. The VARIANT carries the meaning — `success` is green, `error` is red,
// `info` is neutral — so a successful action can never inherit the red/error look (the bug this replaces:
// "Access updated." rendered in the error-styled .mh-notice box). There is no red default: an unknown
// variant falls back to neutral `info`, never to error.
//
// Errors persist until dismissed (they usually ask the admin to retry); success/info auto-dismiss.
//
// `warning` is the rusty --c-warning tone (KAN-63): a refusal the admin must act on that is NOT a
// destructive failure — a settings body the server rejected as malformed, where nothing was written.
// It persists like `error` for the same reason (it asks for a correction), and stays out of the red
// reserved for destructive outcomes.

const AUTO_HIDE_MS = 4000;
const VARIANTS = { success: "✓", error: "!", warning: "!", info: "i" };
// The variants that wait for a human instead of timing out.
const PERSISTENT = new Set(["error", "warning"]);

const MhToast = ({ open, message, variant = "info", onClose }) => {
  const { t } = useTranslation();
  const kind = VARIANTS[variant] ? variant : "info";
  const persistent = PERSISTENT.has(kind);
  const visible = !!open && !!message;

  useEffect(() => {
    if (!visible || persistent || !onClose) return undefined;
    const id = setTimeout(onClose, AUTO_HIDE_MS);
    return () => clearTimeout(id);
  }, [visible, persistent, onClose, message]);

  if (!visible) return null;

  return (
    <div className="mh-toast-wrap">
      <div
        className={`mh-toast ${kind}`}
        // A variant that waits for a human is announced assertively — it is asking for an action,
        // not reporting one that already completed.
        role={persistent ? "alert" : "status"}
        aria-live={persistent ? "assertive" : "polite"}
        data-variant={kind}
      >
        <span className="mh-toast-ico" aria-hidden="true">{VARIANTS[kind]}</span>
        <span className="mh-toast-msg">{message}</span>
        {onClose && (
          <button type="button" className="mh-toast-close" aria-label={t("Close")} onClick={onClose}>
            ×
          </button>
        )}
      </div>
    </div>
  );
};

export default MhToast;
