import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { usePublicConfig } from "../Config/PublicConfigContext";
import { fetchJson } from "../Helpers/fetchJson";
import ListError from "../Helpers/ListError";
import { isPublicVideo } from "./access";
import LibraryItems from "./LibraryItems";
import MyHubCard from "./MyHubCard";
import SubscriptionBand from "./SubscriptionBand";
import { useViewerCapabilities } from "./useViewerCapabilities";
import runtimeConfig from "../../runtimeConfig";

const PAGE_SIZE = 100;

// What the subscription gives this viewer: its status, then every subscriber film. Without access there is
// only the status and the subscribe button, and no film request.
const SubscriptionContent = () => {
  const { t } = useTranslation();
  const { library, density } = usePublicConfig().config.branding.layout;
  const { isAdmin, hasSubscription, owns } = useViewerCapabilities();
  const hasFullAccess = isAdmin || hasSubscription;
  const [films, setFilms] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  const load = useCallback(async (signal) => {
    setLoading(true);
    setError(false);
    try {
      const all = [];
      let page = 1;
      let more = true;
      while (more) {
        const data = await fetchJson(
          `https://${runtimeConfig.apiAddress}/blobs/films?search=&pageNumber=${page}&pageSize=${PAGE_SIZE}`,
          { signal }
        );
        const films = Array.isArray(data?.films) ? data.films : [];
        all.push(...films);
        more = !!data?.hasMore && films.length > 0;
        page += 1;
      }
      if (signal?.aborted) return;
      setFilms(all.filter((v) => !isPublicVideo(v) && v.includedInSubscription !== false));
    } catch {
      if (signal?.aborted) return;
      setError(true);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    if (!hasFullAccess) return undefined;
    const controller = new AbortController();
    load(controller.signal);
    return () => controller.abort();
  }, [hasFullAccess, load]);

  const renderTile = (v) => <MyHubCard key={v.id} video={v} owned={owns(v)} density={density} />;

  const list = () => {
    if (loading) return <div className="mh-empty">{t("PpLoading")}</div>;
    if (error) return <ListError onRetry={() => load()} />;
    if (films.length === 0) return <div className="mh-empty">{t("PpLibraryEmpty")}</div>;
    return <LibraryItems variant={library} items={films} renderTile={renderTile} />;
  };

  return (
    <section className="mh-section" data-testid="subscription-content">
      <SubscriptionBand isAdmin={isAdmin} hasSubscription={hasSubscription} />
      {hasFullAccess && list()}
    </section>
  );
};

export default SubscriptionContent;
