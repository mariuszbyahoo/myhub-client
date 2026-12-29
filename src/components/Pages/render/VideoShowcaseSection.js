import { useEffect, useState } from "react";
import { PromoPlayer } from "../../About/PromoCarousel";
import { authFetch } from "../../Account/authSession";
import runtimeConfig from "../../../runtimeConfig";

// In-app CSR VideoShowcase. REUSES the existing hls.js unit (PromoPlayer, from the About carousel) and the
// anonymous GET /About/promos pool — no duplicated player logic. The section stores an ORDERED list of
// film ids; we resolve them against the promo pool and keep the author's order, skipping any id not in the
// pool (mirrors the SSR partial, which drops VR / non-eligible ids). Ids are matched case-insensitively
// (both sides are .NET GUIDs, but be defensive).
const API = () => `https://${runtimeConfig.apiAddress}`;

export default function VideoShowcaseSection({ section }) {
  const [promos, setPromos] = useState(null); // null = loading

  useEffect(() => {
    let live = true;
    authFetch(`${API()}/About/promos`, { credentials: "include" })
      .then((r) => (r.ok ? r.json() : []))
      .then((d) => { if (live) setPromos(Array.isArray(d) ? d : []); })
      .catch(() => { if (live) setPromos([]); });
    return () => { live = false; };
  }, []);

  const ids = section.filmIds || [];
  const byId = new Map((promos || []).map((p) => [String(p.metadataId).toLowerCase(), p]));
  const films = ids.map((id) => byId.get(String(id).toLowerCase())).filter(Boolean);

  return (
    <section className="pt-section pt-video-showcase">
      <div className="pt-wrap">
        {section.heading && <h2>{section.heading}</h2>}
        {promos === null && <p className="pt-muted">Loading…</p>}
        {promos !== null && films.length === 0 && <p className="pt-muted">No videos to show.</p>}
        {films.length > 0 && (
          <div className="pt-showcase-rail">
            {films.map((f) => (
              <div className="pt-showcase-item" key={f.metadataId}>
                <PromoPlayer promo={f} />
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
