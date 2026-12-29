import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import MyHubCard from "./MyHubCard";
import ConfirmationDialog from "../ConfirmationDialog";
import { authFetch } from "../Account/authSession";
import runtimeConfig from "../../runtimeConfig";

// Admin-only "Marketing" row on /library: the promo/marketing-flagged films (the AboutPromoVideos pool
// the /about carousel + VideoShowcase sections consume), which the normal library listing anti-joins out.
//
// CRITICAL (mount-guard, not CSS): the parent renders this ONLY behind the same `isAdmin` check that gates
// the Film-upload button, so for a non-admin/anonymous viewer the component never mounts and the fetch
// effect below NEVER runs — zero request in the Network tab. The fetch lives HERE, not in the page loader.
// The endpoint (GET /Blobs/marketingFilms) is itself admin-gated server-side (defense-in-depth).
//
// Every marketing film IS promo by construction, so tiles pass isPromo={true}; an admin always has access,
// so this always renders the playable MyHubCard with the ★✎🗑📢 overlay. Destructive actions (un-promo,
// delete) drop the tile from THIS row locally.
const MarketingRow = ({ editVideo, toggleFeatured, isFeatured, owns, setNotice, busy }) => {
  const { t } = useTranslation();
  const [films, setFilms] = useState(null); // null = loading
  const [rowBusy, setRowBusy] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await authFetch(
          `https://${runtimeConfig.apiAddress}/Blobs/marketingFilms?search=&pageNumber=1&pageSize=100`,
          { credentials: "include" }
        );
        if (active && res.ok) {
          const data = await res.json();
          setFilms(Array.isArray(data.films) ? data.films : []);
        } else if (active) {
          setFilms([]); // 401/403 (shouldn't happen — admin-only mount) or error: render empty, no crash
        }
      } catch {
        if (active) setFilms([]);
      }
    })();
    return () => { active = false; };
  }, []);

  const drop = (id) => setFilms((prev) => (prev || []).filter((x) => String(x.id) !== String(id)));

  // Un-promo: the film leaves the marketing pool (returns to the library on next load), so drop it here.
  const unpromo = async (v) => {
    setRowBusy(true);
    setNotice("");
    try {
      const res = await authFetch(
        `https://${runtimeConfig.apiAddress}/Films/${v.id}/promo`,
        { method: "PUT", headers: { "content-type": "application/json" }, credentials: "include", body: JSON.stringify({ isPromo: false }) }
      );
      if (res && (res.status === 204 || res.ok)) drop(v.id);
      else setNotice(t("MhFeatureFailed"));
    } finally {
      setRowBusy(false);
    }
  };

  const confirmDelete = async () => {
    const v = deleteTarget;
    setDeleteTarget(null);
    if (!v) return;
    setRowBusy(true);
    setNotice("");
    try {
      const res = await authFetch(
        `https://${runtimeConfig.apiAddress}/blobs/deleteVideo?Id=${v.id}`,
        { method: "DELETE", credentials: "include" }
      );
      if (res && (res.status === 204 || res.ok)) drop(v.id);
      else setNotice(t("MhDeleteFailed"));
    } finally {
      setRowBusy(false);
    }
  };

  const rendering = films === null;

  return (
    <section className="mh-section">
      <h2 className="mh-section-title">{t("MhMarketing")}</h2>
      {rendering ? (
        <div className="mh-empty">{t("PpLoading")}</div>
      ) : films.length === 0 ? (
        <div className="mh-empty">{t("MhMarketingEmpty")}</div>
      ) : (
        <div className="mh-grid">
          {films.map((v) => (
            <MyHubCard
              key={`mkt-${v.id}`}
              video={v}
              admin={true}
              featured={isFeatured(v)}
              isPromo={true}
              canBePromo={!v.hasOneTimePrice}
              owned={owns(v)}
              busy={busy || rowBusy}
              onToggleFeatured={toggleFeatured}
              onTogglePromo={unpromo}
              onEdit={editVideo}
              onDelete={setDeleteTarget}
            />
          ))}
        </div>
      )}

      <ConfirmationDialog
        open={!!deleteTarget}
        title={t("DeleteVideo")}
        message={`${t("AreYouSureWantToDeleteThisVideo")}?`}
        hasCancelOption={true}
        onConfirm={confirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </section>
  );
};

export default MarketingRow;
