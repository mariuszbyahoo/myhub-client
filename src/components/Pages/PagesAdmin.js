import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import styles from "./PagesAdmin.module.css";
import { authFetch } from "../Account/authSession";
import {
  ArrayEditor, CTA_MODES, CtaForm, MARKUP_HINT, NumberField, SelectField, StringListEditor, TextField, emptyCta,
} from "./editorFields";
import { COURSE_SECTION_TYPES, CourseSectionForm, courseItems, makeCourseSection } from "./courseSectionForms";
import PageThemeEditor from "./PageThemeEditor";
import InquiriesPanel from "./InquiriesPanel";
import SectionRenderer from "./render/SectionRenderer";
import { resolvePageTheme } from "./render/pageTheme";
import {
  AppearanceForm, ColumnsForm, CtaBannerExtras, FeatureItemExtras, HeroExtras, ImageForm, LAYOUT_SECTION_TYPES, LibraryPreviewForm,
  makeLayoutSection,
} from "./layoutSectionForms";
import runtimeConfig from "../../runtimeConfig";

export { CTA_MODES };

// ── Section Engine editor (L3b) ────────────────────────────────────────────────────────────────────
// Admin form-per-section editor over the LIVE L3a endpoints (/admin/pages …). Edits the DRAFT; Publish
// copies Draft->Published server-side. The Section[] payload matches the backend's polymorphic shape:
// a "type" discriminator ("hero" | "richText" | "ctaBanner") + string CtaMode enums. New section types
// (L3c) plug in by extending SECTION_TYPES + makeDefaultSection + the per-type form below.

const API = () => `https://${runtimeConfig.apiAddress}`;


// Live sanitizer for the URL-segment fields (page slug + nav category): lowercase, whitespace -> '-', and
// drop anything outside a-z 0-9 - _ — so a user literally cannot type a space or other invalid char. Mirrors
// the backend SlugRules charset (^[a-z0-9_-]+$); the backend still validates + rejects as the hard boundary.
export const sanitizeSlug = (raw) =>
  (raw || "").toLowerCase().replace(/\s+/g, "-").replace(/[^a-z0-9_-]/g, "");

// The section types the editor can add. `type` is the wire discriminator (matches the backend
// [JsonDerivedType] names). Extend here + makeDefaultSection + a SectionForm branch to add a type.
export const SECTION_TYPES = [
  { type: "hero", label: "Hero" },
  { type: "richText", label: "Rich text" },
  { type: "ctaBanner", label: "CTA banner" },
  { type: "featureGrid", label: "Feature grid" },
  { type: "pricing", label: "Pricing" },
  { type: "testimonials", label: "Testimonials" },
  { type: "faq", label: "FAQ" },
  { type: "footer", label: "Footer" },
  { type: "logoStrip", label: "Logo strip" },
  { type: "gallery", label: "Gallery" },
  { type: "videoShowcase", label: "Video showcase" },
  { type: "embed", label: "Embed (iframe)" },
  { type: "tiles", label: "Tiles (links)" },
  ...COURSE_SECTION_TYPES,
  ...LAYOUT_SECTION_TYPES,
];

// What may sit inside a column: everything but columns themselves (one level of nesting; the API refuses deeper).
export const COLUMN_BLOCK_TYPES = SECTION_TYPES.filter((t) => t.type !== "columns");


// Item factories for the nested arrays (shaped like the backend value objects).
export const makeItem = {
  featureItem: () => ({ icon: "", title: "", body: "", badge: null, link: null, note: null }),
  pricingTier: () => ({ name: "", price: "", period: "", features: [], cta: null }),
  testimonial: () => ({ quote: "", author: "", role: "", meta: "" }),
  faqItem: () => ({ question: "", answer: "" }),
  footerColumn: () => ({ title: "", links: [] }),
  footerLink: () => ({ label: "", url: "" }),
  logoItem: () => ({ imageUrl: "", alt: "", url: "" }),
  galleryImage: () => ({ imageUrl: "", caption: "" }),
  tileItem: () => ({ title: "", priceLabel: "", ctaLabel: "", url: "", imageUrl: "" }),
  ...courseItems,
};

// A fresh section of the given type, shaped exactly as the backend model expects.
export function makeDefaultSection(type) {
  switch (type) {
    case "hero":
      return {
        type: "hero", heading: "", titleSecondLine: "", subheading: "", badge: "", priceLabel: "", variant: "default",
        backgroundImageKey: "", overlayStrength: null, cta: null,
        eyebrow: null, secondaryCta: null, titleStyle: null, media: null,
      };
    case "richText":
      return { type: "richText", heading: "", body: "" };
    case "ctaBanner":
      return { type: "ctaBanner", heading: "", subheading: "", cta: emptyCta(), variant: null, layout: null, secondaryCta: null };
    case "featureGrid":
      return { type: "featureGrid", heading: "", items: [] };
    case "pricing":
      return { type: "pricing", heading: "", tiers: [] };
    case "testimonials":
      return { type: "testimonials", heading: "", items: [] };
    case "faq":
      return { type: "faq", heading: "", items: [] };
    case "footer":
      return { type: "footer", columns: [], copyright: "" };
    case "logoStrip":
      return { type: "logoStrip", heading: "", logos: [] };
    case "gallery":
      return { type: "gallery", heading: "", images: [] };
    case "videoShowcase":
      return { type: "videoShowcase", heading: "", filmIds: [] };
    case "embed":
      return { type: "embed", heading: "", url: "", title: "", height: 900, caption: "" };
    case "tiles":
      return { type: "tiles", heading: "", items: [] };
    default:
      return makeLayoutSection(type) || makeCourseSection(type);
  }
}

// ── VideoShowcase form: heading + an ordered picker limited to promo-marked 2D films ────────────────
const VideoShowcaseForm = ({ section, onChange }) => {
  const set = (patch) => onChange({ ...section, ...patch });
  const [pool, setPool] = useState([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let live = true;
    authFetch(`${API()}/admin/pages/promo-films`, { credentials: "include" })
      .then((r) => (r.ok ? r.json() : []))
      .then((d) => { if (live) { setPool(Array.isArray(d) ? d : []); setLoaded(true); } })
      .catch(() => { if (live) setLoaded(true); });
    return () => { live = false; };
  }, []);

  const filmIds = Array.isArray(section.filmIds) ? section.filmIds : [];
  const byId = Object.fromEntries(pool.map((f) => [f.id, f]));
  const available = pool.filter((f) => !filmIds.includes(f.id));
  const add = (id) => { if (id && !filmIds.includes(id)) set({ filmIds: [...filmIds, id] }); };
  const remove = (id) => set({ filmIds: filmIds.filter((x) => x !== id) });
  const move = (i, d) => {
    const j = i + d;
    if (j < 0 || j >= filmIds.length) return;
    const next = filmIds.slice();
    [next[i], next[j]] = [next[j], next[i]];
    set({ filmIds: next });
  };

  return (
    <>
      <TextField label="Heading" value={section.heading} onChange={(v) => set({ heading: v })} />
      <div className={styles.arrayEditor}>
        <div className={styles.arrayHead}><span>Films (promo-marked 2D, ordered)</span></div>
        {filmIds.length === 0 && <p className={styles.muted}>No films selected yet.</p>}
        {filmIds.map((id, i) => (
          <div className={styles.arrayItem} key={id}>
            <div className={styles.arrayBar}>
              <button className={styles.iconBtn} type="button" disabled={i === 0} onClick={() => move(i, -1)}>▲</button>
              <button className={styles.iconBtn} type="button" disabled={i === filmIds.length - 1} onClick={() => move(i, 1)}>▼</button>
              <button className={styles.iconBtnDanger} type="button" onClick={() => remove(id)}>✕</button>
            </div>
            <span>{byId[id]?.title || (loaded ? `(no longer a promo film: ${id})` : id)}</span>
          </div>
        ))}
        {loaded && available.length > 0 && (
          <div className={styles.addRow}>
            <select value="" onChange={(e) => { add(e.target.value); e.target.value = ""; }}>
              <option value="">+ Add a film…</option>
              {available.map((f) => <option key={f.id} value={f.id}>{f.title}</option>)}
            </select>
          </div>
        )}
        {loaded && pool.length === 0 && (
          <p className={styles.muted}>No promo-marked 2D films available — mark films as promo first.</p>
        )}
      </div>
    </>
  );
};

// The type's name for the editor's language; the English label here is the fallback (the course types have no translation yet).
const typeLabelOf = (type, t) => {
  const label = SECTION_TYPES.find((x) => x.type === type)?.label || type;
  return t ? t(`PeType_${type}`, { defaultValue: label }) : label;
};

// One block of a column: its own anchor id, its form and its appearance options, like a top-level section.
// (Function declarations are hoisted, so the form and this can refer to each other.)
function renderColumnBlock(block, onChange, key) {
  return <BlockEditor key={key} section={block} onChange={onChange} />;
}

// The anchor id, the type's form and the appearance options: what every section, top-level or in a column, has.
const BlockEditor = ({ section, onChange }) => (
  <>
    <TextField label="Anchor id (optional, for #links)" value={section.anchorId}
      onChange={(v) => onChange({ ...section, anchorId: sanitizeSlug(v) || null })} placeholder="e.g. zapis" />
    <SectionForm section={section} onChange={onChange} />
    <AppearanceForm section={section} onChange={onChange} />
  </>
);

// ── Per-type section form ───────────────────────────────────────────────────────────────────────────
const SectionForm = ({ section, onChange }) => {
  const { t } = useTranslation();
  const set = (patch) => onChange({ ...section, ...patch });

  if (section.type === "hero") {
    return (
      <>
        <label className={styles.field}>
          <span>Heading</span>
          <input value={section.heading} onChange={(e) => set({ heading: e.target.value })} />
        </label>
        <TextField label="Title, second line (optional)" value={section.titleSecondLine} onChange={(v) => set({ titleSecondLine: v })}
          hint="When set, the heading above is drawn as an outline." />
        <TextField label="Subheading" value={section.subheading} onChange={(v) => set({ subheading: v })} textarea hint={MARKUP_HINT} />
        <SelectField label="Variant" value={section.variant || "default"} onChange={(variant) => set({ variant })}
          options={[["default", "Default"], ["letter", "Letter (text only, no picture)"]]} />
        <TextField label="Badge (optional)" value={section.badge} onChange={(v) => set({ badge: v })} />
        <TextField label="Price label (optional)" value={section.priceLabel} onChange={(v) => set({ priceLabel: v })} />
        <NumberField label="Overlay strength, % (optional)" value={section.overlayStrength} min={0} max={100}
          onChange={(v) => set({ overlayStrength: v })} hint="Darkens the picture in the theme's primary colour." />
        <label className={styles.field}>
          <span>Background image key (URL)</span>
          <input value={section.backgroundImageKey || ""}
            onChange={(e) => set({ backgroundImageKey: e.target.value })} placeholder="https://… (optional)" />
        </label>
        <label className={styles.checkRow}>
          <input type="checkbox" checked={!!section.cta}
            onChange={(e) => set({ cta: e.target.checked ? emptyCta() : null })} />
          <span>Has CTA</span>
        </label>
        {section.cta && <CtaForm cta={section.cta} onChange={(cta) => set({ cta })} />}
        <HeroExtras section={section} onChange={onChange} />
      </>
    );
  }

  if (section.type === "richText") {
    return (
      <>
        <label className={styles.field}>
          <span>Heading</span>
          <input value={section.heading || ""} onChange={(e) => set({ heading: e.target.value })} />
        </label>
        <label className={styles.field}>
          <span>Body</span>
          <textarea rows={6} value={section.body} onChange={(e) => set({ body: e.target.value })} />
          <small className={styles.muted}>{MARKUP_HINT}</small>
        </label>
      </>
    );
  }

  if (section.type === "ctaBanner") {
    return (
      <>
        <label className={styles.field}>
          <span>Heading</span>
          <input value={section.heading || ""} onChange={(e) => set({ heading: e.target.value })} />
        </label>
        <label className={styles.field}>
          <span>Subheading</span>
          <input value={section.subheading || ""} onChange={(e) => set({ subheading: e.target.value })} />
        </label>
        <CtaForm cta={section.cta || emptyCta()} onChange={(cta) => set({ cta })} />
        <CtaBannerExtras section={section} onChange={onChange} />
      </>
    );
  }

  if (section.type === "featureGrid") {
    return (
      <>
        <TextField label="Heading" value={section.heading} onChange={(v) => set({ heading: v })} />
        <ArrayEditor label="Feature items" items={section.items} factory={makeItem.featureItem}
          onChange={(items) => set({ items })}
          renderItem={(it, setIt) => (
            <>
              <TextField label="Icon (emoji, optional)" value={it.icon} onChange={(v) => setIt({ ...it, icon: v })} />
              <TextField label="Title" value={it.title} onChange={(v) => setIt({ ...it, title: v })} />
              <TextField label="Body" value={it.body} onChange={(v) => setIt({ ...it, body: v })} textarea />
              <FeatureItemExtras item={it} onChange={setIt} />
            </>
          )} />
      </>
    );
  }

  if (section.type === "pricing") {
    return (
      <>
        <TextField label="Heading" value={section.heading} onChange={(v) => set({ heading: v })} />
        <ArrayEditor label="Tiers" items={section.tiers} factory={makeItem.pricingTier}
          onChange={(tiers) => set({ tiers })}
          renderItem={(tier, setTier) => (
            <>
              <TextField label="Name" value={tier.name} onChange={(v) => setTier({ ...tier, name: v })} />
              <TextField label="Price" value={tier.price} onChange={(v) => setTier({ ...tier, price: v })} placeholder="$29" />
              <TextField label="Period (optional)" value={tier.period} onChange={(v) => setTier({ ...tier, period: v })} placeholder="mo" />
              <StringListEditor label="Features" items={tier.features} onChange={(features) => setTier({ ...tier, features })} />
              <label className={styles.checkRow}>
                <input type="checkbox" checked={!!tier.cta}
                  onChange={(e) => setTier({ ...tier, cta: e.target.checked ? emptyCta() : null })} />
                <span>Has CTA</span>
              </label>
              {tier.cta && <CtaForm cta={tier.cta} onChange={(cta) => setTier({ ...tier, cta })} />}
            </>
          )} />
      </>
    );
  }

  if (section.type === "testimonials") {
    return (
      <>
        <TextField label="Heading" value={section.heading} onChange={(v) => set({ heading: v })} />
        <ArrayEditor label="Testimonials" items={section.items} factory={makeItem.testimonial}
          onChange={(items) => set({ items })}
          renderItem={(it, setIt) => (
            <>
              <TextField label="Quote" value={it.quote} onChange={(v) => setIt({ ...it, quote: v })} textarea />
              <TextField label="Author" value={it.author} onChange={(v) => setIt({ ...it, author: v })} />
              <TextField label="Role (optional)" value={it.role} onChange={(v) => setIt({ ...it, role: v })} />
              <TextField label="Extra line (optional)" value={it.meta} onChange={(v) => setIt({ ...it, meta: v })} />
            </>
          )} />
      </>
    );
  }

  if (section.type === "faq") {
    return (
      <>
        <TextField label="Heading" value={section.heading} onChange={(v) => set({ heading: v })} />
        <ArrayEditor label="Q & A" items={section.items} factory={makeItem.faqItem}
          onChange={(items) => set({ items })}
          renderItem={(it, setIt) => (
            <>
              <TextField label="Question" value={it.question} onChange={(v) => setIt({ ...it, question: v })} />
              <TextField label="Answer" value={it.answer} onChange={(v) => setIt({ ...it, answer: v })} textarea />
            </>
          )} />
      </>
    );
  }

  if (section.type === "footer") {
    return (
      <>
        <ArrayEditor label="Columns" items={section.columns} factory={makeItem.footerColumn}
          onChange={(columns) => set({ columns })}
          renderItem={(col, setCol) => (
            <>
              <TextField label="Column title (optional)" value={col.title} onChange={(v) => setCol({ ...col, title: v })} />
              <ArrayEditor label="Links" items={col.links} factory={makeItem.footerLink}
                onChange={(links) => setCol({ ...col, links })}
                renderItem={(link, setLink) => (
                  <>
                    <TextField label="Label" value={link.label} onChange={(v) => setLink({ ...link, label: v })} />
                    <TextField label="URL" value={link.url} onChange={(v) => setLink({ ...link, url: v })} />
                  </>
                )} />
            </>
          )} />
        <TextField label="Copyright (optional)" value={section.copyright} onChange={(v) => set({ copyright: v })} />
      </>
    );
  }

  if (section.type === "logoStrip") {
    return (
      <>
        <TextField label="Heading" value={section.heading} onChange={(v) => set({ heading: v })} />
        <ArrayEditor label="Logos" items={section.logos} factory={makeItem.logoItem}
          onChange={(logos) => set({ logos })}
          renderItem={(logo, setLogo) => (
            <>
              <TextField label="Image URL" value={logo.imageUrl} onChange={(v) => setLogo({ ...logo, imageUrl: v })} placeholder="https://…" />
              <TextField label="Alt (optional)" value={logo.alt} onChange={(v) => setLogo({ ...logo, alt: v })} />
              <TextField label="Link URL (optional)" value={logo.url} onChange={(v) => setLogo({ ...logo, url: v })} />
            </>
          )} />
      </>
    );
  }

  if (section.type === "gallery") {
    return (
      <>
        <TextField label="Heading" value={section.heading} onChange={(v) => set({ heading: v })} />
        <ArrayEditor label="Images" items={section.images} factory={makeItem.galleryImage}
          onChange={(images) => set({ images })}
          renderItem={(img, setImg) => (
            <>
              <TextField label="Image URL" value={img.imageUrl} onChange={(v) => setImg({ ...img, imageUrl: v })} placeholder="https://…" />
              <TextField label="Caption (optional)" value={img.caption} onChange={(v) => setImg({ ...img, caption: v })} />
            </>
          )} />
      </>
    );
  }

  if (section.type === "videoShowcase") {
    return <VideoShowcaseForm section={section} onChange={onChange} />;
  }

  if (section.type === "embed") {
    return (
      <>
        <TextField label="Heading (optional)" value={section.heading} onChange={(v) => set({ heading: v })} />
        <TextField label="URL" value={section.url} onChange={(v) => set({ url: v })} placeholder="https://…"
          hint="Only allowlisted https URLs are accepted (server setting Pages:Embed:AllowedUrlPrefixes)." />
        <TextField label="Title (accessible name)" value={section.title} onChange={(v) => set({ title: v })} />
        <TextField label="Height (px, 300–2000)" value={String(section.height ?? 900)}
          onChange={(v) => set({ height: parseInt(v, 10) || 0 })} />
        <TextField label="Caption (optional)" value={section.caption} onChange={(v) => set({ caption: v })} />
      </>
    );
  }

  if (section.type === "tiles") {
    return (
      <>
        <TextField label="Heading" value={section.heading} onChange={(v) => set({ heading: v })} />
        <ArrayEditor label="Tiles" items={section.items} factory={makeItem.tileItem}
          onChange={(items) => set({ items })}
          renderItem={(tile, setTile) => (
            <>
              <TextField label="Title" value={tile.title} onChange={(v) => setTile({ ...tile, title: v })} />
              <TextField label="Price label (optional)" value={tile.priceLabel} onChange={(v) => setTile({ ...tile, priceLabel: v })} />
              <TextField label="Button label" value={tile.ctaLabel} onChange={(v) => setTile({ ...tile, ctaLabel: v })} />
              <TextField label="Link URL" value={tile.url} onChange={(v) => setTile({ ...tile, url: v })} placeholder="https://… or /p/…" />
              <TextField label="Image URL (optional)" value={tile.imageUrl} onChange={(v) => setTile({ ...tile, imageUrl: v })} placeholder="https://… or /brand/…" />
            </>
          )} />
      </>
    );
  }

  if (section.type === "libraryPreview") return <LibraryPreviewForm section={section} onChange={onChange} />;
  if (section.type === "image") return <ImageForm section={section} onChange={onChange} />;
  if (section.type === "columns") {
    return <ColumnsForm section={section} onChange={onChange} blockTypes={COLUMN_BLOCK_TYPES} makeSection={makeDefaultSection}
      typeLabel={(type) => typeLabelOf(type, t)} renderBlock={renderColumnBlock} />;
  }

  if (COURSE_SECTION_TYPES.some((t) => t.type === section.type)) return <CourseSectionForm section={section} onChange={onChange} />;

  return <p className={styles.muted}>Unsupported section type: {section.type}</p>;
};

/** The API says in plain text which section and field it refused; show that, not just the number. */
export async function refusal(res, what) {
  let text = "";
  try { text = (await res.text()).trim(); } catch { /* no body: the status is all there is */ }
  if (text.startsWith("{")) {
    try {
      const problem = JSON.parse(text);
      text = Object.values(problem.errors || {}).flat().join(" ") || problem.detail || problem.title || "";
    } catch { /* not JSON after all */ }
  }
  return text && !text.startsWith("<") ? `${what} (${res.status}): ${text.slice(0, 300)}` : `${what} (${res.status}).`;
}

// ── Editor for one page's draft ─────────────────────────────────────────────────────────────────────
const PageEditor = ({ slug, onClose }) => {
  const { t } = useTranslation();
  const [preview, setPreview] = useState(false);
  const [sections, setSections] = useState([]);
  const [title, setTitle] = useState("");
  const [metaDescription, setMetaDescription] = useState("");
  const [ogImageKey, setOgImageKey] = useState("");
  // Page-types redesign (phase 0): render mode + nav settings. Stored, not yet consumed by rendering.
  const [renderMode, setRenderMode] = useState(0); // 0 = InAppCsr, 1 = MarketingSsr
  const [showInNav, setShowInNav] = useState(false);
  const [navOrder, setNavOrder] = useState(0);
  const [navCategory, setNavCategory] = useState("");
  const [theme, setTheme] = useState(null);
  const [layout, setLayout] = useState("standard");
  const [cleanUrl, setCleanUrl] = useState(""); // read-only (admin-set on ticket fulfilment)
  const [loading, setLoading] = useState(true);
  const [addType, setAddType] = useState("hero");
  const [status, setStatus] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setStatus("");
    const res = await authFetch(`${API()}/admin/pages/${slug}/draft`, { credentials: "include" });
    if (res.ok) {
      const data = await res.json();
      setTitle(data.title || slug);
      setMetaDescription(data.metaDescription || "");
      setOgImageKey(data.ogImageKey || "");
      // The API serializes the enum as a string ("MarketingSsr"/"InAppCsr"); accept the numeric form too.
      setRenderMode(data.renderMode === 1 || data.renderMode === "MarketingSsr" ? 1 : 0);
      setShowInNav(!!data.showInNav);
      setNavOrder(Number.isFinite(data.navOrder) ? data.navOrder : 0);
      setNavCategory(data.navCategory || "");
      setCleanUrl(data.cleanUrl || "");
      setTheme(data.theme || null);
      setLayout(data.layout === "landing" ? "landing" : "standard");
      setSections(Array.isArray(data.sections) ? data.sections : []);
    } else {
      setStatus(`Failed to load draft (${res.status}).`);
    }
    setLoading(false);
  }, [slug]);

  useEffect(() => { load(); }, [load]);

  const updateSection = (i, next) =>
    setSections((prev) => prev.map((s, idx) => (idx === i ? next : s)));
  const removeSection = (i) => setSections((prev) => prev.filter((_, idx) => idx !== i));
  const moveSection = (i, delta) =>
    setSections((prev) => {
      const j = i + delta;
      if (j < 0 || j >= prev.length) return prev;
      const next = prev.slice();
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });
  const addSection = () => {
    const s = makeDefaultSection(addType);
    if (s) setSections((prev) => [...prev, s]);
  };

  const save = async () => {
    setStatus("Saving…");
    const res = await authFetch(`${API()}/admin/pages/${slug}/draft`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify(sections),
    });
    setStatus(res.ok ? "Draft saved." : await refusal(res, "Save failed"));
  };

  // Page-level SEO/social meta (title, description, OG image URL). NOT part of the draft doc — applies to
  // the rendered <head> immediately via PATCH /admin/pages/{slug}/meta.
  const saveMeta = async () => {
    if (!title.trim()) { setStatus("Title is required."); return; }
    setStatus("Saving meta…");
    const res = await authFetch(`${API()}/admin/pages/${slug}/meta`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      // CleanUrl is intentionally omitted — it's admin-set on ticket fulfilment, not editable here.
      body: JSON.stringify({
        title: title.trim(), metaDescription, ogImageKey,
        renderMode, showInNav, navOrder: Number(navOrder) || 0,
        navCategory: navCategory.trim() ? navCategory.trim() : null,
        theme, layout,
      }),
    });
    setStatus(res.ok ? "Page meta saved." : await refusal(res, "Meta save failed"));
  };

  const publish = async () => {
    setStatus("Publishing…");
    // Save first so Publish copies the latest draft.
    const put = await authFetch(`${API()}/admin/pages/${slug}/draft`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify(sections),
    });
    if (!put.ok) { setStatus(await refusal(put, "Save-before-publish failed")); return; }
    const res = await authFetch(`${API()}/admin/pages/${slug}/publish`, {
      method: "POST",
      credentials: "include",
    });
    setStatus(res.ok ? "Published." : await refusal(res, "Publish failed"));
  };

  // Preview the DRAFT (admin-gated, API host) vs. view the PUBLISHED page at the clean public URL.
  // The admin app runs ON the client host, so the clean URL is same-origin (L3e Traefik split serves
  // allowlisted slugs like /showcase there; non-allowlisted slugs still fall through to the SPA until
  // their Path() is added to the marketing router).
  const previewDraft = () => window.open(`${API()}/admin/pages/${slug}/preview`, "_blank", "noopener");
  const viewLive = () => window.open(`${window.location.origin}/${slug}`, "_blank", "noopener");

  if (loading) return <p className={styles.muted}>Loading “{slug}” …</p>;

  return (
    <div>
      <div className={styles.toolbar}>
        <button className={styles.linkBtn} type="button" onClick={onClose}>← All pages</button>
        <h2 className={styles.h2}>Editing: {title} <code className={styles.slug}>/{slug}</code></h2>
        <div className={styles.spacer} />
        <button className={styles.btn} type="button" onClick={save}>Save draft</button>
        <button className={styles.btnPrimary} type="button" onClick={publish}>Publish</button>
        <button className={styles.btn} type="button" onClick={previewDraft}>Preview draft ↗</button>
        <button className={styles.btn} type="button" onClick={viewLive}>View live ↗</button>
      </div>
      {status && <p className={styles.status}>{status}</p>}

      <div className={styles.section}>
        <div className={styles.sectionHead}><strong>Page meta (SEO / social)</strong></div>
        <TextField label="Title (browser tab, og:title)" value={title} onChange={setTitle} />
        <TextField label="Meta description (search + social preview)" value={metaDescription}
          onChange={setMetaDescription} textarea />
        <TextField label="OG image URL (social card image)" value={ogImageKey} onChange={setOgImageKey}
          placeholder="https://… (full URL; upload comes in L4b)" />

        <div className={styles.sectionHead}><strong>Page type &amp; navigation</strong></div>
        <label className={styles.checkRow}>
          <input type="checkbox" checked={renderMode === 1}
            onChange={(e) => setRenderMode(e.target.checked ? 1 : 0)} />
          <span>Optimized for SEO &amp; marketing (server-rendered; not in the app nav)</span>
        </label>
        <label className={styles.checkRow}>
          <input type="checkbox" checked={showInNav}
            onChange={(e) => setShowInNav(e.target.checked)} />
          <span>Show in left nav</span>
        </label>
        <label className={styles.field}>
          <span>Nav order (lower shows first)</span>
          <input type="number" value={navOrder}
            onChange={(e) => setNavOrder(e.target.value === "" ? 0 : Number(e.target.value))} />
        </label>
        <TextField label="Nav category (optional grouping)" value={navCategory}
          onChange={(v) => setNavCategory(sanitizeSlug(v))}
          placeholder="e.g. docs (leave blank for ungrouped)"
          hint="Becomes a URL segment — lowercase letters, digits, - and _ only (spaces become “-”)." />
        <label className={styles.field}>
          <span>Clean URL (read-only — set by admin on request)</span>
          <input value={cleanUrl} readOnly placeholder="—" />
        </label>

        <SelectField label="Layout" value={layout} onChange={setLayout}
          options={[["standard", "Standard (site navigation)"], ["landing", "Landing (logo only, narrow column)"]]} />
        <PageThemeEditor theme={theme} onChange={setTheme} />

        <button className={styles.btn} type="button" onClick={saveMeta}>Save page meta</button>
      </div>

      {sections.some((s) => s.type === "inquiryForm" && s.mode !== "external") && <InquiriesPanel slug={slug} />}

      <div className={styles.previewWrap}>
        <div className={styles.previewHead}>
          <label className={styles.checkRow}>
            <input type="checkbox" checked={preview} onChange={(e) => setPreview(e.target.checked)} />
            <span>{t("PePreviewShow")}</span>
          </label>
          {preview && <small className={styles.muted}>{t("PePreviewHint")}</small>}
        </div>
        {preview && (
          <div className={`${styles.previewBody} pt-page${Object.keys(resolvePageTheme(theme)).length ? " pt-themed" : ""}`}
            style={resolvePageTheme(theme)} aria-label={t("PePreview")} role="region">
            <SectionRenderer sections={sections} slug={slug} />
          </div>
        )}
      </div>

      {sections.length === 0 && <p className={styles.muted}>No sections yet — add one below.</p>}

      {sections.map((s, i) => (
        <div className={styles.section} key={i}>
          <div className={styles.sectionHead}>
            <strong>{typeLabelOf(s.type, t)}</strong>
            <div className={styles.spacer} />
            <button className={styles.iconBtn} type="button" disabled={i === 0}
              onClick={() => moveSection(i, -1)} title="Move up">▲</button>
            <button className={styles.iconBtn} type="button" disabled={i === sections.length - 1}
              onClick={() => moveSection(i, 1)} title="Move down">▼</button>
            <button className={styles.iconBtnDanger} type="button"
              onClick={() => removeSection(i)} title="Remove">✕</button>
          </div>
          <BlockEditor section={s} onChange={(next) => updateSection(i, next)} />
        </div>
      ))}

      <div className={styles.addRow}>
        <select value={addType} onChange={(e) => setAddType(e.target.value)}>
          {SECTION_TYPES.map((x) => (
            <option key={x.type} value={x.type}>{typeLabelOf(x.type, t)}</option>
          ))}
        </select>
        <button className={styles.btn} type="button" onClick={addSection}>+ Add section</button>
      </div>
    </div>
  );
};

// ── Pages list + create/delete ──────────────────────────────────────────────────────────────────────
const PagesAdmin = () => {
  const [pages, setPages] = useState([]);
  const [loading, setLoading] = useState(true);
  const [openSlug, setOpenSlug] = useState(null);
  const [newSlug, setNewSlug] = useState("");
  const [newTitle, setNewTitle] = useState("");
  const [status, setStatus] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    const res = await authFetch(`${API()}/admin/pages`, { credentials: "include" });
    if (res.ok) setPages(await res.json());
    else setStatus(`Failed to load pages (${res.status}).`);
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  const create = async () => {
    const slug = newSlug.trim();
    if (!slug || !newTitle.trim()) { setStatus("Slug and title are required."); return; }
    const res = await authFetch(`${API()}/admin/pages`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ slug, title: newTitle.trim() }),
    });
    if (res.ok) {
      setNewSlug(""); setNewTitle(""); setStatus(""); await load(); setOpenSlug(slug);
    } else if (res.status === 409) {
      setStatus(`A page with slug “${slug}” already exists.`);
    } else {
      setStatus(`Create failed (${res.status}).`);
    }
  };

  const del = async (slug) => {
    // eslint-disable-next-line no-alert
    if (!window.confirm(`Delete page “${slug}”? This cannot be undone.`)) return;
    const res = await authFetch(`${API()}/admin/pages/${slug}`, { method: "DELETE", credentials: "include" });
    if (res.ok) await load();
    else setStatus(`Delete failed (${res.status}).`);
  };

  if (openSlug) {
    return (
      <div className={styles.wrap}>
        <PageEditor slug={openSlug} onClose={() => { setOpenSlug(null); load(); }} />
      </div>
    );
  }

  return (
    <div className={styles.wrap}>
      <h1 className={styles.h1}>Marketing pages</h1>
      {status && <p className={styles.status}>{status}</p>}

      <div className={styles.createRow}>
        <input placeholder="slug (e.g. pricing)" value={newSlug}
          onChange={(e) => setNewSlug(sanitizeSlug(e.target.value))} />
        <input placeholder="Title" value={newTitle} onChange={(e) => setNewTitle(e.target.value)} />
        <button className={styles.btnPrimary} type="button" onClick={create}
          disabled={!newSlug || !newTitle.trim()}>+ Create page</button>
      </div>
      <small className={styles.muted}>
        Slug becomes the page URL — lowercase letters, digits, - and _ only (spaces are converted to “-”).
      </small>

      {loading ? (
        <p className={styles.muted}>Loading…</p>
      ) : pages.length === 0 ? (
        <p className={styles.muted}>No pages yet.</p>
      ) : (
        <table className={styles.table}>
          <thead>
            <tr><th>Slug</th><th>Title</th><th>Home</th><th>Status</th><th /></tr>
          </thead>
          <tbody>
            {pages.map((p) => (
              <tr key={p.slug}>
                <td><code className={styles.slug}>/{p.slug}</code></td>
                <td>{p.title}</td>
                <td>{p.isHome ? "★" : ""}</td>
                <td>{p.isPublished
                  ? <span className={styles.pill}>Published</span>
                  : <span className={styles.pillDraft}>Draft</span>}</td>
                <td className={styles.actions}>
                  <button className={styles.btn} type="button" onClick={() => setOpenSlug(p.slug)}>Open</button>
                  <button className={styles.iconBtnDanger} type="button" onClick={() => del(p.slug)} title="Delete">✕</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
};

export default PagesAdmin;
