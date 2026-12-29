import styles from "./PagesAdmin.module.css";

// The small controls the page editor's section forms are made of.

// The CtaMode enum, verbatim (matches the C# member names the JsonStringEnumConverter writes/reads).
export const CTA_MODES = ["Subscribe", "Register", "BookCall", "ExternalUrl", "ScrollToSection"];

export const emptyCta = () => ({ label: "", mode: "BookCall", target: "", sectionAnchor: "" });

// ── CTA sub-form (reused by Hero + CtaBanner) ───────────────────────────────────────────────────────
export const CtaForm = ({ cta, onChange }) => {
  const set = (patch) => onChange({ ...cta, ...patch });
  return (
    <div className={styles.cta}>
      <label className={styles.field}>
        <span>CTA label</span>
        <input value={cta.label} onChange={(e) => set({ label: e.target.value })} />
      </label>
      <label className={styles.field}>
        <span>CTA mode</span>
        <select value={cta.mode} onChange={(e) => set({ mode: e.target.value })}>
          {CTA_MODES.map((m) => (
            <option key={m} value={m}>{m}</option>
          ))}
        </select>
      </label>
      {(cta.mode === "BookCall" || cta.mode === "ExternalUrl") && (
        <label className={styles.field}>
          <span>Target URL</span>
          <input value={cta.target || ""} onChange={(e) => set({ target: e.target.value })}
            placeholder="https://… or /page" />
        </label>
      )}
      {cta.mode === "ScrollToSection" && (
        <label className={styles.field}>
          <span>Scroll to (anchor id)</span>
          <input value={cta.sectionAnchor || ""} onChange={(e) => set({ sectionAnchor: e.target.value })} />
        </label>
      )}
    </div>
  );
};

// ── Reusable array editor (add/remove/move + per-item render) ────────────────────────────────────────
export const ArrayEditor = ({ label, items, factory, onChange, renderItem }) => {
  const list = Array.isArray(items) ? items : [];
  const set = (i, next) => onChange(list.map((it, idx) => (idx === i ? next : it)));
  const add = () => onChange([...list, factory()]);
  const remove = (i) => onChange(list.filter((_, idx) => idx !== i));
  const move = (i, d) => {
    const j = i + d;
    if (j < 0 || j >= list.length) return;
    const next = list.slice();
    [next[i], next[j]] = [next[j], next[i]];
    onChange(next);
  };
  return (
    <div className={styles.arrayEditor}>
      <div className={styles.arrayHead}>
        <span>{label}</span>
        <button className={styles.btn} type="button" onClick={add}>+ Add</button>
      </div>
      {list.map((it, i) => (
        <div className={styles.arrayItem} key={i}>
          <div className={styles.arrayBar}>
            <button className={styles.iconBtn} type="button" disabled={i === 0} onClick={() => move(i, -1)}>▲</button>
            <button className={styles.iconBtn} type="button" disabled={i === list.length - 1} onClick={() => move(i, 1)}>▼</button>
            <button className={styles.iconBtnDanger} type="button" onClick={() => remove(i)}>✕</button>
          </div>
          {renderItem(it, (next) => set(i, next))}
        </div>
      ))}
    </div>
  );
};

// A simple string-list editor (used for pricing tier features).
export const StringListEditor = ({ label, items, onChange }) => {
  const list = Array.isArray(items) ? items : [];
  return (
    <ArrayEditor
      label={label}
      items={list}
      factory={() => ""}
      onChange={onChange}
      renderItem={(value, set) => (
        <input value={value} onChange={(e) => set(e.target.value)} />
      )}
    />
  );
};

export const TextField = ({ label, value, onChange, placeholder, textarea, hint }) => (
  <label className={styles.field}>
    <span>{label}</span>
    {textarea
      ? <textarea rows={4} value={value || ""} onChange={(e) => onChange(e.target.value)} />
      : <input value={value || ""} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} />}
    {hint && <small className={styles.muted}>{hint}</small>}
  </label>
);

export const NumberField = ({ label, value, onChange, hint, ...input }) => (
  <label className={styles.field}>
    <span>{label}</span>
    <input type="number" value={value ?? ""} {...input}
      onChange={(e) => onChange(e.target.value === "" ? null : Number(e.target.value))} />
    {hint && <small className={styles.muted}>{hint}</small>}
  </label>
);

/** `options`: [value, label] pairs. */
export const SelectField = ({ label, value, options, onChange }) => (
  <label className={styles.field}>
    <span>{label}</span>
    <select value={value} onChange={(e) => onChange(e.target.value)}>
      {options.map(([v, text]) => <option key={v} value={v}>{text}</option>)}
    </select>
  </label>
);

export const CheckField = ({ label, checked, onChange }) => (
  <label className={styles.checkRow}>
    <input type="checkbox" checked={!!checked} onChange={(e) => onChange(e.target.checked)} />
    <span>{label}</span>
  </label>
);

export const MARKUP_HINT = "Blank line = new paragraph. **bold**, ==highlight==, [text](https://… or #anchor), lines starting with “- ” or “1. ” make a list.";
