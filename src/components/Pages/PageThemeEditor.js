import { useState } from "react";
import styles from "./PagesAdmin.module.css";
import TokenRows from "../Admin/sections/TokenRows";
import { THEME_PRESET_NAMES, THEME_PRESETS } from "../../branding/presets";
import { contrastWarnings, isHexColor } from "../../branding/tokenEditor";
import { useBranding } from "../../branding/BrandingProvider";
import { CheckField, SelectField, TextField } from "./editorFields";

const FONT_TOKENS = [["--font-display", "Heading font"], ["--font-body", "Body font"]];

/** A page's own look: null (the site's theme), a preset, token overrides, or both. The API has the last word. */
export default function PageThemeEditor({ theme, onChange }) {
  const { tokens: site } = useBranding();
  const [advanced, setAdvanced] = useState(false);
  const overrides = theme?.tokens || {};
  const update = (preset, tokens) => {
    const next = { ...(preset ? { preset } : {}), ...(Object.keys(tokens).length > 0 ? { tokens } : {}) };
    onChange(Object.keys(next).length > 0 ? next : null);
  };
  const set = (name, value) => update(theme?.preset, { ...overrides, [name]: value });
  const reset = (name) => {
    const { [name]: _, ...rest } = overrides;
    update(theme?.preset, rest);
  };
  const effective = { ...(THEME_PRESETS[theme?.preset] || site), ...overrides };
  // rgb() and oklch() are allowed too, so only a broken hex is flagged here; the API checks everything.
  const invalid = Object.keys(overrides).filter((n) => n.startsWith("--c-") && !isHexColor(overrides[n]) && !/^(rgb|oklch)a?\(/i.test(overrides[n]));
  return (
    <fieldset className={styles.section}>
      <legend>Page theme</legend>
      <SelectField label="Theme preset" value={theme?.preset || ""} onChange={(preset) => update(preset, overrides)}
        options={[["", "The site's theme"], ...THEME_PRESET_NAMES.map((n) => [n, n])]} />
      <TokenRows advanced={advanced} overrides={overrides} effective={effective} invalid={invalid}
        warnings={contrastWarnings(effective)} source={theme?.preset || "the site"} onSet={set} onReset={reset} />
      <CheckField label="All colours and fonts" checked={advanced} onChange={setAdvanced} />
      {advanced && FONT_TOKENS.map(([name, label]) => (
        <TextField key={name} label={label} value={overrides[name]} placeholder={effective[name]}
          onChange={(v) => (v ? set(name, v) : reset(name))} hint="A font of this instance, e.g. “Unbounded, sans-serif”." />
      ))}
    </fieldset>
  );
}
