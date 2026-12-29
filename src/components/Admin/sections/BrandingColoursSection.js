import { useEffect, useLayoutEffect, useMemo, useState } from "react";
import {
  Box, Button, CircularProgress, FormControlLabel, Switch, Typography,
} from "@mui/material";
import adminApi from "../adminApi";
import TokenRows from "./TokenRows";
import MhToast from "../../Helpers/MhToast";
import { normalizeBranding } from "../../Config/branding";
import { usePublicConfig } from "../../Config/PublicConfigContext";
import { useBranding } from "../../../branding/BrandingProvider";
import { CANONICAL_TOKENS, THEME_PRESET_NAMES } from "../../../branding/presets";
import {
  brandingSaveError,
  contrastWarnings,
  isDirty,
  isHexColor,
  presetTokens,
} from "../../../branding/tokenEditor";

// The tokens drawn as each preset's swatch strip: the base, the accent, the page and the text.
const SWATCH_TOKENS = ["--c-primary", "--c-gold", "--c-surface-0", "--c-text", "--c-success"];

// Admin panel -> "Colours" (KAN-141, D1-colours): the instance palette — a preset from the registry,
// plus per-token overrides layered on top. Site name, assets and layout are the rest of the Branding
// section (KAN-124) and are deliberately not edited here.
//
// LIVE PREVIEW goes through BrandingProvider's own setPreview, so the pending palette reaches <body>
// and the MUI theme along the same path a saved one does. Leaving the section (unmount) clears it, which
// hands the page back to the saved branding; Cancel does the same without leaving. Both effects are
// idempotent, so StrictMode's mount/unmount/remount ends exactly where a single mount does.
//
// PUT /Settings replaces the whole settings model, so this section read-modify-writes: it keeps the
// model it fetched and overwrites only branding.themePreset and branding.tokenOverrides — every other
// branding field (site name, assets, layout, string overrides) and every other setting rides through.
const BrandingColoursSection = () => {
  const { setPreview } = useBranding();
  const { reload: reloadPublicConfig } = usePublicConfig();
  const [settings, setSettings] = useState(null); // the FULL model, preserved for the write-back
  const [preset, setPreset] = useState(null);
  const [overrides, setOverrides] = useState({}); // token -> value AS TYPED; validated before use
  const [advanced, setAdvanced] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState(null);
  // The server's verdict on the last save ({ field, message }); cleared on any edit.
  const [serverError, setServerError] = useState(null);
  const [toast, setToast] = useState(null);

  // The saved slice, normalised the same way the public projection is — an unknown preset reads as
  // MyHub, a non-canonical override is dropped.
  const saved = useMemo(() => normalizeBranding(settings?.branding), [settings]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const data = await adminApi.getSettings();
        if (cancelled) return;
        const branding = normalizeBranding(data?.branding);
        setSettings(data || {});
        setPreset(branding.themePreset);
        setOverrides(branding.tokenOverrides);
      } catch (err) {
        if (!cancelled) setLoadError(err.message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  // A value is acceptable when it is a hex colour, or when it is exactly what is already saved (a
  // valid rgb()/oklch() override written some other way must not block saving an unrelated change).
  const isAcceptable = (name, value) =>
    isHexColor(value) || (value?.trim() && value.trim() === saved.tokenOverrides[name]);
  const invalid = CANONICAL_TOKENS.filter((n) => n in overrides && !isAcceptable(n, overrides[n]));

  // Only acceptable values are previewed or sent: a half-typed "#12" must not flash the app black.
  const cleanOverrides = Object.fromEntries(
    CANONICAL_TOKENS.filter((n) => n in overrides && isAcceptable(n, overrides[n]))
      .map((n) => [n, overrides[n].trim()])
  );
  const effective = { ...presetTokens(preset), ...cleanOverrides };
  const warnings = contrastWarnings(effective);

  // Keyed on CONTENT, so a re-render with the same pending palette does not touch the provider.
  const previewKey = settings ? JSON.stringify({ themePreset: preset, tokenOverrides: cleanOverrides }) : null;
  useLayoutEffect(() => {
    if (previewKey) setPreview(JSON.parse(previewKey));
  }, [previewKey, setPreview]);
  // Leaving the section reverts to the saved branding. Separate from the effect above so a palette
  // change does not clear and re-apply the preview in between.
  useLayoutEffect(() => () => setPreview(null), [setPreview]);

  // isDirty (tokenEditor.js) is the single source of truth for "is there anything to save" (KAN-144).
  // Cancel additionally wakes for a half-typed value, which isDirty never sees (it is not clean).
  const dirty = !!settings && isDirty(saved, { themePreset: preset, tokenOverrides: cleanOverrides });
  const cancellable = dirty || invalid.length > 0;

  const edited = () => {
    setServerError(null);
    setToast(null);
  };

  const choosePreset = (name) => { setPreset(name); edited(); };
  const setToken = (name, value) => { setOverrides((o) => ({ ...o, [name]: value })); edited(); };
  const resetToken = (name) => {
    setOverrides((o) => {
      const next = { ...o };
      delete next[name];
      return next;
    });
    edited();
  };
  const cancel = () => {
    setPreset(saved.themePreset);
    setOverrides(saved.tokenOverrides);
    edited();
  };

  const save = async () => {
    if (saving || invalid.length > 0) return;
    setSaving(true);
    edited();
    try {
      // Read-modify-write: every other setting, and every other branding field, is carried over.
      const next = {
        ...(settings || {}),
        branding: {
          ...(settings?.branding || {}),
          themePreset: preset,
          tokenOverrides: cleanOverrides,
        },
      };
      const result = await adminApi.updateSettings(next);
      setSettings(result || next);
      setOverrides(cleanOverrides);
      setToast({ variant: "success", message: `Saved. The ${preset} palette is now live for every visitor.` });
      // BrandingProvider renders the PUBLIC projection, fetched once at app start: refresh it so that
      // once the preview is cleared (on leave) the page shows the palette just saved, not the old one.
      reloadPublicConfig();
    } catch (err) {
      const mapped = brandingSaveError(err);
      setServerError(mapped);
      setToast({ variant: "warning", message: mapped.message });
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <CircularProgress size={24} />;
  if (loadError) {
    return (
      <Typography variant="body2" sx={{ color: "var(--c-error)" }} role="alert">
        {loadError}
      </Typography>
    );
  }

  return (
    <Box>
      <Typography variant="subtitle1" sx={{ fontWeight: 700, mb: 1 }}>
        Colours
      </Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
        Pick a preset, then adjust individual colours on top of it. The whole site previews your changes
        while you edit; nothing is visible to visitors until you save. Saved colours persist across
        restarts — the deploy seed file only re-applies its colours when the operator bumps its version.
      </Typography>

      <Typography variant="subtitle2" sx={{ mb: 1 }}>Preset</Typography>
      <Box role="group" aria-label="Preset" sx={{ display: "flex", flexWrap: "wrap", gap: 1, mb: 2 }}>
        {THEME_PRESET_NAMES.map((name) => {
          const selected = name === preset;
          return (
            <Button
              key={name}
              variant={selected ? "contained" : "outlined"}
              aria-pressed={selected}
              onClick={() => choosePreset(name)}
              disabled={saving}
              sx={{ flexDirection: "column", alignItems: "flex-start", textTransform: "none" }}
            >
              <span>{name}</span>
              <Box aria-hidden="true" sx={{ display: "flex", mt: 0.5 }}>
                {SWATCH_TOKENS.map((t) => (
                  <Box
                    key={t}
                    component="span"
                    data-testid={`swatch-${name}-${t}`}
                    sx={{ width: 14, height: 14, background: presetTokens(name)[t], border: "1px solid rgba(127,127,127,.5)" }}
                  />
                ))}
              </Box>
            </Button>
          );
        })}
      </Box>

      <TokenRows
        advanced={advanced} overrides={overrides} effective={effective} invalid={invalid} warnings={warnings}
        source={preset} disabled={saving} onSet={setToken} onReset={resetToken}
      />

      <FormControlLabel
        control={<Switch checked={advanced} onChange={(e) => setAdvanced(e.target.checked)} />}
        label="Advanced — status, surface, border and text colours"
        sx={{ mb: 2 }}
      />

      {serverError?.field === "tokens" && (
        <Typography variant="body2" role="alert" sx={{ color: "var(--c-error)", mb: 2 }}>
          {serverError.message}
        </Typography>
      )}

      <Box sx={{ display: "flex", gap: 1 }}>
        <Button variant="outlined" disabled={saving || !dirty || invalid.length > 0} onClick={save}>
          Save
        </Button>
        <Button disabled={saving || !cancellable} onClick={cancel}>
          Cancel
        </Button>
      </Box>

      <MhToast
        open={!!toast}
        message={toast?.message}
        variant={toast?.variant}
        onClose={() => setToast(null)}
      />
    </Box>
  );
};

export default BrandingColoursSection;
