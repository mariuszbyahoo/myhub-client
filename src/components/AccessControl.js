import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import ConfirmationDialog from "./ConfirmationDialog";
import MhToast from "./Helpers/MhToast";
import { currentState, accessConsequences } from "./Library/access";
import { authFetch } from "./Account/authSession";
import runtimeConfig from "../runtimeConfig";

// The four-state access editor — the ONLY UI that mutates a video's access, via PUT /Films/{id}/access
// (the server's sole flag/price mutator). Picks one of four valid states; the invalid state is not offered
// (it has no representation). Before committing, it shows the DERIVED consequences (who gains/loses access,
// whether a price is created/removed) so the admin confirms with eyes open.

const STATE_ORDER = ["Free", "Subscribe", "Vod", "SubscribeOrVod"];
// Server binds AccessState from its NAME (StrictAccessStateConverter, integers rejected). Send the exact
// enum name; an unknown value 400s server-side rather than silently coercing.
const STATE_META = {
  Free: ["MhStateFree", "MhStateFreeDesc"],
  Subscribe: ["MhStateSubscribe", "MhStateSubscribeDesc"],
  Vod: ["MhStateVod", "MhStateVodDesc"],
  SubscribeOrVod: ["MhStateSubscribeOrVod", "MhStateSubscribeOrVodDesc"],
};
const CONSEQ_KEY = {
  freeToGated: "MhConseqFreeToGated",
  gatedToFree: "MhConseqGatedToFree",
  leftSubscription: "MhConseqLeftSubscription",
  joinedSubscription: "MhConseqJoinedSubscription",
  priceRemoved: "MhConseqPriceRemoved",
  priceRequired: "MhConseqPriceRequired",
};

const AccessControl = ({ videoId, metadata, onSaved }) => {
  const { t } = useTranslation();
  const cur = currentState(metadata);
  const [selected, setSelected] = useState(cur);
  const [priceZl, setPriceZl] = useState(
    metadata?.oneTimePrice?.amount != null ? metadata.oneTimePrice.amount / 100 : 15
  );
  const [busy, setBusy] = useState(false);
  // Feedback is a { text, variant } pair, never a bare string: the variant is what decides green vs red,
  // so a saved change can't inherit the error look.
  const [notice, setNotice] = useState(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const clearNotice = useCallback(() => setNotice(null), []);

  const hasPrice = !!metadata?.hasOneTimePrice;
  const needsPrice = selected === "Vod" || selected === "SubscribeOrVod";
  const needsNewPrice = needsPrice && !hasPrice; // only create a price when moving into a priced state without one
  const changed = selected !== cur;
  const consequences = accessConsequences(metadata, selected);

  const putAccess = async () => {
    setBusy(true);
    setNotice(null);
    try {
      const body = {
        state: selected,
        oneTimePrice: needsNewPrice
          ? { amount: Math.round(Number(priceZl) * 100), currency: "pln" }
          : null,
      };
      const res = await authFetch(
        `https://${runtimeConfig.apiAddress}/Films/${videoId}/access`,
        {
          method: "PUT",
          headers: { "content-type": "application/json" },
          credentials: "include",
          body: JSON.stringify(body),
        }
      );
      if (res.ok) {
        setNotice({ text: t("MhAccessSaved"), variant: "success" });
        if (onSaved) await onSaved();
      } else {
        setNotice({ text: t("MhAccessError"), variant: "error" });
      }
    } catch {
      setNotice({ text: t("MhAccessError"), variant: "error" });
    } finally {
      setBusy(false);
    }
  };

  const onSaveClick = () => {
    if (!changed) {
      // Not a failure — nothing to save. Neutral, not red.
      setNotice({ text: t("MhAccessNoChange"), variant: "info" });
      return;
    }
    if (needsNewPrice && !(Number(priceZl) > 0)) {
      setNotice({ text: t("MhAccessError"), variant: "error" });
      return;
    }
    setConfirmOpen(true);
  };

  return (
    <div className="mh-access" style={{ marginTop: 20, borderTop: "1px solid var(--c-border)", paddingTop: 16 }}>
      <div className="mh-label">{t("MhAccessHeading")}</div>
      <div className="mh-check-hint">{t("MhAccessHint")}</div>

      <div className="mh-access-states" style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 10 }}>
        {STATE_ORDER.map((s) => (
          <label
            key={s}
            className={`mh-access-opt ${selected === s ? "sel" : ""}`}
            style={{
              display: "flex",
              gap: 10,
              alignItems: "flex-start",
              padding: "10px 12px",
              border: "1px solid var(--c-border)",
              borderRadius: 8,
              cursor: "pointer",
              background: selected === s ? "var(--c-gold-soft, rgba(200,164,80,.10))" : "transparent",
            }}
          >
            <input
              type="radio"
              name="access-state"
              checked={selected === s}
              onChange={() => {
                setNotice(null);
                setSelected(s);
              }}
              style={{ marginTop: 3 }}
            />
            <span style={{ display: "flex", flexDirection: "column" }}>
              <span style={{ fontWeight: 600 }}>{t(STATE_META[s][0])}</span>
              <span className="mh-check-hint" style={{ marginTop: 2 }}>{t(STATE_META[s][1])}</span>
            </span>
          </label>
        ))}
      </div>

      {needsPrice &&
        (hasPrice ? (
          <div className="mh-access-price" style={{ marginTop: 12 }}>
            <div className="mh-label">
              {t("MhAccessPriceLocked")}: {(metadata.oneTimePrice.amount / 100).toFixed(2)} zł
            </div>
            <div className="mh-check-hint">{t("MhAccessPriceImmutable")}</div>
          </div>
        ) : (
          <div className="mh-access-price" style={{ marginTop: 12 }}>
            <label className="mh-label" htmlFor="access-price">{t("MhAccessPriceLabel")}</label>
            <input
              id="access-price"
              className="mh-input"
              type="number"
              min="1"
              step="0.01"
              value={priceZl}
              onChange={(e) => setPriceZl(e.target.value)}
              style={{ maxWidth: 160 }}
            />
          </div>
        ))}

      <div className="mh-form-actions" style={{ marginTop: 14, display: "flex", alignItems: "center", gap: 12 }}>
        <button type="button" className="mh-btn-gold" disabled={busy || !changed} onClick={onSaveClick}>
          {busy ? "…" : t("MhSaveAccess")}
        </button>
      </div>

      <ConfirmationDialog
        title={t("MhAccessConfirmTitle")}
        message={
          <>
            {(consequences.length ? consequences : []).map((c) => (
              <span key={c} style={{ display: "block", marginBottom: 6 }}>• {t(CONSEQ_KEY[c])}</span>
            ))}
            {!consequences.length && <span style={{ display: "block" }}>{t("MhAccessNoChange")}</span>}
          </>
        }
        open={confirmOpen}
        hasCancelOption={true}
        onConfirm={() => {
          setConfirmOpen(false);
          putAccess();
        }}
        onCancel={() => setConfirmOpen(false)}
      />

      <MhToast
        open={!!notice}
        message={notice?.text}
        variant={notice?.variant}
        onClose={clearNotice}
      />
    </div>
  );
};

export default AccessControl;
