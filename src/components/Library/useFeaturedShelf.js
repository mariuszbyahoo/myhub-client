import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { moveInArray } from "../Helpers/reorder";
import { useAuthFetch } from "../Helpers/useAuthFetch";
import runtimeConfig from "../../runtimeConfig";

// Owns the "Polecane" shelf: membership (star toggle) + order (arrows) for the library home, so the
// curation logic lives in one place. Reads are anonymous; mutations use the admin stac
// JWT with the standard 401 -> refresh -> retry. Optimistic + fail-loud (revert + notice) everywhere.
export function useFeaturedShelf() {
  const { t } = useTranslation();
  const authFetch = useAuthFetch();

  const [featured, setFeatured] = useState([]);
  const [featuredLoaded, setFeaturedLoaded] = useState(false); // so an admin empty-state doesn't flash pre-fetch
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  const base = `https://${runtimeConfig.apiAddress}/Films/featured`;

  const reload = useCallback(async () => {
    try {
      const res = await authFetch(base, { credentials: "include" });
      if (res && res.ok) {
        const data = await res.json();
        setFeatured(Array.isArray(data) ? data : []);
      }
    } catch {
      // keep whatever we had
    } finally {
      setFeaturedLoaded(true);
    }
  }, [base, authFetch]);

  useEffect(() => {
    reload();
  }, [reload]);

  const featuredIds = useMemo(() => new Set(featured.map((v) => String(v.id))), [featured]);
  const isFeatured = useCallback((v) => featuredIds.has(String(v?.id)), [featuredIds]);

  // Optimistic membership toggle: flip locally so the shelf reacts instantly, then persist.
  const toggleFeatured = useCallback(
    async (video) => {
      const id = String(video.id);
      const wasFeatured = featuredIds.has(id);
      const prev = featured;
      setNotice("");
      setFeatured(wasFeatured ? featured.filter((x) => String(x.id) !== id) : [...featured, video]);
      setBusy(true);
      const res = wasFeatured
        ? await authFetch(`${base}/${id}`, { method: "DELETE" })
        : await authFetch(base, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ videoId: id }),
          });
      if (!res || !res.ok) {
        setFeatured(prev);
        setNotice(t("MhFeatureFailed"));
      }
      setBusy(false);
    },
    [featured, featuredIds, authFetch, base, t]
  );

  // Move one slot; persist the full new order (the generalizable "ordered set of ids" contract).
  const moveFeatured = useCallback(
    async (index, delta) => {
      const next = moveInArray(featured, index, delta);
      if (next === featured) return; // at an end
      const prev = featured;
      setNotice("");
      setFeatured(next);
      setBusy(true);
      const res = await authFetch(`${base}/order`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderedVideoIds: next.map((v) => v.id) }),
      });
      if (!res || !res.ok) {
        setFeatured(prev);
        setNotice(t("MhFeaturedReorderFailed"));
      }
      setBusy(false);
    },
    [featured, authFetch, base, t]
  );

  // A video deleted elsewhere (its FeaturedVideos row cascades) — drop it locally too.
  const dropFeatured = useCallback((videoId) => {
    const id = String(videoId);
    setFeatured((prev) => prev.filter((x) => String(x.id) !== id));
  }, []);

  return { featured, featuredLoaded, notice, busy, isFeatured, toggleFeatured, moveFeatured, dropFeatured, setNotice };
}
