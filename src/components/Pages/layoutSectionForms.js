import { useTranslation } from "react-i18next";
import styles from "./PagesAdmin.module.css";
import { CtaForm, NumberField, SelectField, TextField, emptyCta } from "./editorFields";

// The editor's side of the page-engine layout: columns, the options every section shares, and the small
// sections added with them (library preview, image). Same shapes as the API's DTOs (DTOs/Sections).

export const LAYOUT_SECTION_TYPES = [
  { type: "columns", label: "Columns" },
  { type: "libraryPreview", label: "Library preview (newest films)" },
  { type: "image", label: "Image" },
];

export const COLUMN_RATIOS = ["1:1", "3:2", "2:3", "1:1:1"];
export const MAX_BLOCKS_PER_COLUMN = 12;
export const MAX_BLOCKS_PER_SECTION = 24;
export const columnCount = (ratio) => (ratio === "1:1:1" ? 3 : 2);

export function makeLayoutSection(type) {
  switch (type) {
    case "columns":
      return { type: "columns", ratio: "1:1", gap: "normal", verticalAlign: "top", mobile: "stack", columns: [{ blocks: [] }, { blocks: [] }] };
    case "libraryPreview":
      return { type: "libraryPreview", heading: "", count: 6 };
    case "image":
      return { type: "image", imageUrl: "", alt: "", caption: "" };
    default:
      return null;
  }
}

// ── Pure column operations (unit-tested; the form only calls them) ────────────────────────────────────

/** Changes the ratio. Going from three columns to two moves the third column's blocks to the end of the second:
 *  changing a layout never deletes content. Going to three adds an empty column. */
export function withRatio(section, ratio) {
  const want = columnCount(ratio);
  let columns = (section.columns || []).map((c) => ({ ...c, blocks: [...(c.blocks || [])] }));
  while (columns.length < want) columns.push({ blocks: [] });
  while (columns.length > want) {
    const last = columns.pop();
    columns[columns.length - 1].blocks.push(...last.blocks);
  }
  return { ...section, ratio, columns };
}

export const blockTotal = (section) => (section.columns || []).reduce((n, c) => n + (c.blocks || []).length, 0);

/** Moves block `b` of column `from` to the end of column `to`. */
export function moveBlockToColumn(section, from, b, to) {
  if (from === to || !section.columns?.[from] || !section.columns?.[to]) return section;
  const block = section.columns[from].blocks[b];
  if (!block) return section;
  return {
    ...section,
    columns: section.columns.map((c, i) => {
      if (i === from) return { ...c, blocks: c.blocks.filter((_, k) => k !== b) };
      if (i === to) return { ...c, blocks: [...c.blocks, block] };
      return c;
    }),
  };
}

export function moveBlockWithin(section, col, b, delta) {
  const blocks = section.columns?.[col]?.blocks;
  const j = b + delta;
  if (!blocks || j < 0 || j >= blocks.length) return section;
  const next = blocks.slice();
  [next[b], next[j]] = [next[j], next[b]];
  return { ...section, columns: section.columns.map((c, i) => (i === col ? { ...c, blocks: next } : c)) };
}

export const addBlock = (section, col, block) =>
  ({ ...section, columns: section.columns.map((c, i) => (i === col ? { ...c, blocks: [...c.blocks, block] } : c)) });

export const removeBlock = (section, col, b) =>
  ({ ...section, columns: section.columns.map((c, i) => (i === col ? { ...c, blocks: c.blocks.filter((_, k) => k !== b) } : c)) });

export const updateBlock = (section, col, b, block) =>
  ({ ...section, columns: section.columns.map((c, i) => (i === col ? { ...c, blocks: c.blocks.map((x, k) => (k === b ? block : x)) } : c)) });

// ── Options every section has: `appearance` ──────────────────────────────────────────────────────────────

const APPEARANCE = {
  background: ["none", "card", "band", "accentCard"],
  padding: ["compact", "normal", "spacious"],
  align: ["left", "center"],
  width: ["narrow", "normal", "wide"],
};

/** `appearance` is written only when something is chosen; choosing nothing again removes it. */
export function withAppearance(section, key, value) {
  const next = { ...(section.appearance || {}) };
  if (value) next[key] = value; else delete next[key];
  const { appearance, ...rest } = section;
  return Object.keys(next).length ? { ...rest, appearance: next } : rest;
}

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

export const AppearanceForm = ({ section, onChange }) => {
  const { t } = useTranslation();
  const a = section.appearance || {};
  const opts = (key) => [["", t("PeDefault")], ...APPEARANCE[key].map((v) => [v, t(`Pe${cap(key)}_${v}`)])];
  const pick = (key) => (v) => onChange(withAppearance(section, key, v));
  return (
    <fieldset className={styles.appearance}>
      <legend>{t("PeAppearance")}</legend>
      <SelectField label={t("PeBackground")} value={a.background || ""} options={opts("background")} onChange={pick("background")} />
      <SelectField label={t("PePadding")} value={a.padding || ""} options={opts("padding")} onChange={pick("padding")} />
      <SelectField label={t("PeAlign")} value={a.align || ""} options={opts("align")} onChange={pick("align")} />
      <SelectField label={t("PeWidth")} value={a.width || ""} options={opts("width")} onChange={pick("width")} />
    </fieldset>
  );
};

// ── Columns ──────────────────────────────────────────────────────────────────────────────────────────────

/** `renderBlock(block, onChange, key)` draws one block's own form (the page editor's SectionForm); it is passed in
 *  because the page editor imports this file. `blockTypes` is every type that may sit in a column. */
export const ColumnsForm = ({ section, onChange, renderBlock, blockTypes, makeSection, typeLabel }) => {
  const { t } = useTranslation();
  const set = (patch) => onChange({ ...section, ...patch });
  const columns = section.columns || [];
  const total = blockTotal(section);
  const gaps = ["small", "normal", "large"].map((v) => [v, t(`PeGap_${v}`)]);
  const valigns = ["top", "center", "bottom"].map((v) => [v, t(`PeValign_${v}`)]);
  const mobiles = ["stack", "stackReversed"].map((v) => [v, t(`PeMobile_${v}`)]);

  return (
    <>
      <SelectField label={t("PeRatio")} value={section.ratio || "1:1"} onChange={(r) => onChange(withRatio(section, r))}
        options={COLUMN_RATIOS.map((r) => [r, t(`PeRatio_${r.replace(/:/g, "_")}`)])} />
      <SelectField label={t("PeGap")} value={section.gap || "normal"} options={gaps} onChange={(v) => set({ gap: v })} />
      <SelectField label={t("PeVerticalAlign")} value={section.verticalAlign || "top"} options={valigns} onChange={(v) => set({ verticalAlign: v })} />
      <SelectField label={t("PeMobile")} value={section.mobile || "stack"} options={mobiles} onChange={(v) => set({ mobile: v })} />
      {total >= MAX_BLOCKS_PER_SECTION && <p className={styles.muted}>{t("PeColumnsFull", { max: MAX_BLOCKS_PER_SECTION })}</p>}

      <div className={styles.columnsEdit}>
        {columns.map((column, c) => (
          <ColumnEditor key={c} index={c} count={columns.length} column={column}
            canAdd={total < MAX_BLOCKS_PER_SECTION && (column.blocks || []).length < MAX_BLOCKS_PER_COLUMN}
            blockTypes={blockTypes} typeLabel={typeLabel}
            onAdd={(type) => { const block = makeSection(type); if (block) onChange(addBlock(section, c, block)); }}
            onRemove={(b) => onChange(removeBlock(section, c, b))}
            onMove={(b, d) => onChange(moveBlockWithin(section, c, b, d))}
            onMoveTo={(b, to) => onChange(moveBlockToColumn(section, c, b, to))}
            renderBlock={(block, b) => renderBlock(block, (next) => onChange(updateBlock(section, c, b, next)), `${c}-${b}`)} />
        ))}
      </div>
    </>
  );
};

const ColumnEditor = ({ index, count, column, canAdd, blockTypes, typeLabel, onAdd, onRemove, onMove, onMoveTo, renderBlock }) => {
  const { t } = useTranslation();
  const blocks = column.blocks || [];
  return (
    <div className={styles.columnEdit} role="group" aria-label={t("PeColumnN", { n: index + 1 })}>
      <div className={styles.columnHead}><strong>{t("PeColumnN", { n: index + 1 })}</strong></div>
      {blocks.length === 0 && <p className={styles.muted}>{t("PeColumnEmpty")}</p>}
      {blocks.map((block, b) => (
        <div className={styles.blockEdit} key={b}>
          <div className={styles.arrayBar}>
            <strong className={styles.blockName}>{typeLabel(block.type)}</strong>
            <div className={styles.spacer} />
            <button className={styles.iconBtn} type="button" disabled={b === 0} onClick={() => onMove(b, -1)} title={t("PeMoveUp")} aria-label={t("PeMoveUp")}>▲</button>
            <button className={styles.iconBtn} type="button" disabled={b === blocks.length - 1} onClick={() => onMove(b, 1)} title={t("PeMoveDown")} aria-label={t("PeMoveDown")}>▼</button>
            <button className={styles.iconBtn} type="button" disabled={index === 0} onClick={() => onMoveTo(b, index - 1)}
              title={t("PeMoveToPrevColumn")} aria-label={t("PeMoveToPrevColumn")}>◀</button>
            <button className={styles.iconBtn} type="button" disabled={index === count - 1} onClick={() => onMoveTo(b, index + 1)}
              title={t("PeMoveToNextColumn")} aria-label={t("PeMoveToNextColumn")}>▶</button>
            <button className={styles.iconBtnDanger} type="button" onClick={() => onRemove(b)} title={t("PeRemove")} aria-label={t("PeRemove")}>✕</button>
          </div>
          {renderBlock(block, b)}
        </div>
      ))}
      <label className={styles.field}>
        <span>{t("PeAddBlock")}</span>
        <select value="" disabled={!canAdd} aria-label={t("PeAddBlockToColumn", { n: index + 1 })}
          onChange={(e) => { if (e.target.value) onAdd(e.target.value); }}>
          <option value="">{t("PeAddBlockPick")}</option>
          {blockTypes.map((bt) => <option key={bt.type} value={bt.type}>{typeLabel(bt.type)}</option>)}
        </select>
      </label>
    </div>
  );
};

// ── Library preview and image ────────────────────────────────────────────────────────────────────────────

export const LibraryPreviewForm = ({ section, onChange }) => {
  const { t } = useTranslation();
  const set = (patch) => onChange({ ...section, ...patch });
  return (
    <>
      <TextField label={t("PeHeadingOptional")} value={section.heading} onChange={(v) => set({ heading: v })} />
      <NumberField label={t("PeLibraryCount")} value={section.count} min={3} max={9} onChange={(v) => set({ count: v })}
        hint={t("PeLibraryCountHint")} />
    </>
  );
};

export const ImageForm = ({ section, onChange }) => {
  const { t } = useTranslation();
  const set = (patch) => onChange({ ...section, ...patch });
  return (
    <>
      <TextField label={t("PeImageUrl")} value={section.imageUrl} onChange={(v) => set({ imageUrl: v })} placeholder="https://… or /brand/…" />
      <TextField label={t("PeAlt")} value={section.alt} onChange={(v) => set({ alt: v })} hint={t("PeAltHint")} />
      <TextField label={t("PeCaption")} value={section.caption} onChange={(v) => set({ caption: v })} />
    </>
  );
};

// ── Extra fields of hero, feature grid items and the banner ──────────────────────────────────────────────

export const HeroExtras = ({ section, onChange }) => {
  const { t } = useTranslation();
  const set = (patch) => onChange({ ...section, ...patch });
  const media = section.media || null;
  return (
    <>
      <TextField label={t("PeEyebrow")} value={section.eyebrow} onChange={(v) => set({ eyebrow: v || null })} hint={t("PeEyebrowHint")} />
      <SelectField label={t("PeTitleStyle")} value={section.titleStyle || ""} onChange={(v) => set({ titleStyle: v || null })}
        options={[["", t("PeTitleStyle_auto")], ["solid", t("PeTitleStyle_solid")], ["outline", t("PeTitleStyle_outline")]]} />
      <label className={styles.checkRow}>
        <input type="checkbox" checked={!!section.secondaryCta}
          onChange={(e) => set({ secondaryCta: e.target.checked ? emptyCta() : null })} />
        <span>{t("PeSecondaryCta")}</span>
      </label>
      {section.secondaryCta && <CtaForm cta={section.secondaryCta} onChange={(secondaryCta) => set({ secondaryCta })} />}
      <label className={styles.checkRow}>
        <input type="checkbox" checked={!!media} onChange={(e) => set({ media: e.target.checked ? { imageUrl: "", alt: "" } : null })} />
        <span>{t("PeHeroMedia")}</span>
      </label>
      {media && (
        <div className={styles.cta}>
          <TextField label={t("PeImageUrl")} value={media.imageUrl} onChange={(v) => set({ media: { ...media, imageUrl: v } })} placeholder="https://… or /brand/…" />
          <TextField label={t("PeAlt")} value={media.alt} onChange={(v) => set({ media: { ...media, alt: v } })} hint={t("PeAltHint")} />
        </div>
      )}
    </>
  );
};

/** Badge, link and note of one feature card. Empty strings are sent as null so the document stays small. */
export const FeatureItemExtras = ({ item, onChange }) => {
  const { t } = useTranslation();
  const set = (patch) => onChange({ ...item, ...patch });
  const link = item.link || null;
  return (
    <>
      <TextField label={t("PeBadge")} value={item.badge} onChange={(v) => set({ badge: v || null })} hint={t("PeBadgeHint")} />
      <TextField label={t("PeNote")} value={item.note} onChange={(v) => set({ note: v || null })} textarea hint={t("PeNoteHint")} />
      <label className={styles.checkRow}>
        <input type="checkbox" checked={!!link} onChange={(e) => set({ link: e.target.checked ? { url: "", label: "" } : null })} />
        <span>{t("PeCardLink")}</span>
      </label>
      {link && (
        <div className={styles.cta}>
          <TextField label={t("PeLinkUrl")} value={link.url} onChange={(v) => set({ link: { ...link, url: v } })} placeholder="https://… or /library" />
          <TextField label={t("PeLinkLabel")} value={link.label} onChange={(v) => set({ link: { ...link, label: v } })} />
        </div>
      )}
    </>
  );
};

export const CtaBannerExtras = ({ section, onChange }) => {
  const { t } = useTranslation();
  const set = (patch) => onChange({ ...section, ...patch });
  return (
    <>
      <SelectField label={t("PeBannerVariant")} value={section.variant || ""} onChange={(v) => set({ variant: v || null })}
        options={[["", t("PeBannerVariant_band")], ["card", t("PeBannerVariant_card")], ["plain", t("PeBannerVariant_plain")]]} />
      <SelectField label={t("PeBannerLayout")} value={section.layout || ""} onChange={(v) => set({ layout: v || null })}
        options={[["", t("PeBannerLayout_stacked")], ["inline", t("PeBannerLayout_inline")]]} />
      <label className={styles.checkRow}>
        <input type="checkbox" checked={!!section.secondaryCta}
          onChange={(e) => set({ secondaryCta: e.target.checked ? emptyCta() : null })} />
        <span>{t("PeSecondaryLink")}</span>
      </label>
      {section.secondaryCta && <CtaForm cta={section.secondaryCta} onChange={(secondaryCta) => set({ secondaryCta })} />}
    </>
  );
};
