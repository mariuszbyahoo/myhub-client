import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { fetchJson } from "../Helpers/fetchJson";
import ListError from "../Helpers/ListError";
import { usePublicConfig } from "../Config/PublicConfigContext";
import runtimeConfig from "../../runtimeConfig";

// "My content" on the library home: everything the viewer has BOUGHT, grouped the way they bought it —
// one group per owned collection (course) with its videos, then a group of owned standalone videos.
//
// MOUNT GUARD, not CSS: the parent renders this only when the viewer is authenticated, so for a logged-out
// visitor the component never mounts and none of the fetches below fire. It also renders nothing at all
// when the viewer owns nothing, so a plain subscriber doesn't get an empty section shouting at them.
//
// Data sources (all pre-existing endpoints — nothing new invented here):
//   • the owned ids come from /Entitlements/mine, already fetched once by useViewerCapabilities;
//   • each owned collection's videos come from GET /Collections/{id} — the SAME endpoint the course page
//     uses (CollectionPage);
//   • an owned standalone video's tile data comes from GET /blobs/getMetadata?Id={id}.
//
// Why not just filter the library's films list for the standalone ones: that list is PAGED (pageSize=24),
// so a purchase that happens to sit on page 2 would silently vanish from the viewer's own content. Asking
// per id is a handful of requests (one per one-time purchase) and is always complete.
const MyContentSection = ({ ownedVideoIds, ownedCollectionIds, renderTile }) => {
  const { t } = useTranslation();
  const { showCourses } = usePublicConfig().config.branding.layout;
  const [collections, setCollections] = useState([]);
  const [standalone, setStandalone] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  // Sets are rebuilt on every entitlements fetch, so key the effect on their CONTENT, not their identity —
  // otherwise a re-render with the same purchases would re-run the whole fan-out.
  const videoKey = useMemo(() => [...(ownedVideoIds || [])].sort().join(","), [ownedVideoIds]);
  const collectionKey = useMemo(() => [...(ownedCollectionIds || [])].sort().join(","), [ownedCollectionIds]);

  const api = `https://${runtimeConfig.apiAddress}`;

  const load = useCallback(async (signal) => {
    const videoIds = videoKey ? videoKey.split(",") : [];
    const collectionIds = collectionKey ? collectionKey.split(",") : [];
    if (videoIds.length === 0 && collectionIds.length === 0) {
      setCollections([]);
      setStandalone([]);
      setError(false);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(false);

    // One failed collection/video must not blank the whole section — resolve each to null and drop it.
    const cols = (
      await Promise.all(
        collectionIds.map((id) =>
          fetchJson(`${api}/Collections/${id}`, { signal }).catch(() => null)
        )
      )
    ).filter(Boolean);

    // A video reachable through an owned collection is shown UNDER that collection, never twice — even if
    // the viewer also bought it on its own.
    const inACollection = new Set(
      cols.flatMap((c) => (Array.isArray(c.videos) ? c.videos : []).map((v) => String(v.id)))
    );
    const singles = (
      await Promise.all(
        videoIds
          .filter((id) => !inACollection.has(id))
          .map((id) =>
            fetchJson(`${api}/blobs/getMetadata?Id=${id}`, { signal }).catch(() => null)
          )
      )
    ).filter(Boolean);

    if (signal?.aborted) return;
    // Stamp owned = true. These items ARE owned by construction (they came out of the viewer's own
    // entitlements), and the collection-video rows carry no `owned` field of their own — without this the
    // shared tile logic would fall back to the flags and lock a video the viewer just paid for.
    setCollections(cols.map((c) => ({ ...c, videos: (c.videos || []).map((v) => ({ ...v, owned: true })) })));
    setStandalone(singles.map((v) => ({ ...v, owned: true })));
    // Everything failing (offline / origin down) is the only case worth a Retry.
    setError(cols.length === 0 && singles.length === 0);
    setLoading(false);
  }, [api, videoKey, collectionKey]);

  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal);
    return () => controller.abort();
  }, [load]);

  const ownsNothing = !videoKey && !collectionKey;
  if (ownsNothing) return null; // nothing bought -> no section at all

  const groups = collections.filter((c) => (c.videos || []).length > 0);

  return (
    <section className="mh-section">
      <h2 className="mh-section-title">{t("MhMyContent")}</h2>

      {loading ? (
        <div className="mh-empty">{t("PpLoading")}</div>
      ) : error ? (
        <ListError onRetry={() => load()} />
      ) : (
        <>
          {groups.map((c) => (
            <div className="mh-section" key={`mc-col-${c.id}`}>
              {/* h3, same class as the page's h2 section titles: identical look, honest heading order. */}
              <h3 className="mh-section-title">
                {showCourses ? (
                  <Link to={`/collections/${c.id}`}>{c.name || t("MhCollection")}</Link>
                ) : (
                  c.name || t("MhCollection")
                )}
              </h3>
              <div className="mh-grid">{c.videos.map((v) => renderTile(v, `mc-${c.id}-`))}</div>
            </div>
          ))}

          {standalone.length > 0 && (
            <div className="mh-section">
              {/* Only worth a heading once there are collection groups to tell it apart from. */}
              {groups.length > 0 && <h3 className="mh-section-title">{t("MhMyContentSingles")}</h3>}
              <div className="mh-grid">{standalone.map((v) => renderTile(v, "mc-"))}</div>
            </div>
          )}
        </>
      )}
    </section>
  );
};

export default MyContentSection;
