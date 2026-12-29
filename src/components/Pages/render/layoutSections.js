import { useEffect, useState } from "react";
import { authFetch } from "../../Account/authSession";
import { isImageSrc, resolveLink } from "../../../linkRules";
import Block from "./Block";
import DocLink from "./DocLink";
import { columnsTemplate } from "./blockClasses";
import { usePageTexts } from "./pageTexts";
import { cssImage } from "./sections";
import runtimeConfig from "../../../runtimeConfig";

// Layout and media blocks: columns, image, libraryPreview. Mirrors of the Razor partials with the same names.

const lower = (name, fallback) => (typeof name === "string" && name ? name : fallback);

export function ColumnsSection({ section, slug }) {
  const gap = ["small", "normal", "large"].includes(section.gap) ? section.gap : "normal";
  const valign = ["top", "center", "bottom"].includes(lower(section.verticalAlign, "top")) ? lower(section.verticalAlign, "top") : "top";
  const mobile = section.mobile === "stackReversed" ? "reversed" : "stack";
  return (
    <section className={`pt-section pt-columns pt-gap-${gap} pt-valign-${valign} pt-mobile-${mobile}`}>
      <div className="pt-wrap">
        <div className="pt-columns-grid" style={{ "--pt-cols": columnsTemplate(section.ratio) }}>
          {(section.columns || []).map((column, c) => (
            <div className="pt-col" key={c}>
              {(column?.blocks || []).map((block, b) => <Block key={b} section={block} slug={slug} />)}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

export function ImageSection({ section }) {
  const src = cssImage(section.imageUrl) && isImageSrc(section.imageUrl) ? section.imageUrl : null;
  if (!src) return null;
  return (
    <section className="pt-section pt-image">
      <div className="pt-wrap">
        <figure className="pt-figure">
          <img src={src} alt={section.alt || ""} loading="lazy" />
          {section.caption && <figcaption>{section.caption}</figcaption>}
        </figure>
      </div>
    </section>
  );
}

const API = () => `https://${runtimeConfig.apiAddress}`;

// The newest films of the instance, asked of the library when the page is drawn: nothing is stored in the document.
export function LibraryPreviewSection({ section }) {
  const texts = usePageTexts();
  const asked = section.count == null || section.count === "" ? 6 : Number(section.count); // unset = the default; the API clamps the rest the same way
  const count = Math.min(9, Math.max(3, Number.isFinite(asked) ? asked : 6));
  const [films, setFilms] = useState(null); // null = loading

  useEffect(() => {
    let live = true;
    authFetch(`${API()}/Blobs/films?search=&pageNumber=1&pageSize=${count}&sort=newest`, { credentials: "include" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (live) setFilms(Array.isArray(d?.films) ? d.films.slice(0, count) : []); })
      .catch(() => { if (live) setFilms([]); });
    return () => { live = false; };
  }, [count]);

  const library = resolveLink("/library");
  return (
    <section className="pt-section pt-library">
      <div className="pt-wrap">
        <div className="pt-library-panel">
          {section.heading && <h2 className="pt-library-head">{section.heading}</h2>}
          {films !== null && films.length === 0 && <p className="pt-muted pt-library-empty">{texts.libraryEmpty}</p>}
          {films !== null && films.length > 0 && (
            <ul className="pt-library-grid">
              {films.map((film, i) => (
                <li key={film.id || i}>
                  <DocLink className="pt-ui pt-library-tile" link={library}>
                    {isImageSrc(film.thumbnailUrl) ? <img src={film.thumbnailUrl} alt="" loading="lazy" /> : <span className="pt-library-poster" aria-hidden="true" />}
                    <span className="pt-library-title">{film.name}</span>
                    <span className={`pt-library-badge ${film.isPublic ? "pt-is-free" : "pt-is-members"}`}>{film.isPublic ? texts.free : texts.members}</span>
                  </DocLink>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
}
