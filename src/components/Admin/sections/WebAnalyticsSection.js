import { useEffect, useState } from "react";
import { Box, Button, CircularProgress, TextField, Typography } from "@mui/material";
import adminApi from "../adminApi";
import MhToast from "../../Helpers/MhToast";
import {
  DEFAULT_WEB_ANALYTICS,
  WEB_ANALYTICS_MODE,
  WEB_ANALYTICS_MODE_OPTIONS,
  isSavable,
  normalizeMode,
  validateHost,
  validateWebsiteId,
  webAnalyticsSaveError,
} from "../../Config/webAnalytics";

// Admin panel -> "Web analytics": the OPT-IN switch for per-instance visitor analytics (KAN-63).
//
// A fresh instance runs with this OFF (WebAnalyticsMode.None) and stays inert: no beacon, no third-
// party script, no behaviour change. An owner who self-hosts Umami points this at their own instance.
//
// THIS SECTION EDITS CONFIG AND NOTHING ELSE. The beacon injection reads the public projection at
// runtime and is milestone B — nothing here emits a tag, and nothing here touches /Settings/public.
//
// PUT /Settings replaces the whole settings model, so this section read-modify-writes: it keeps the
// model it fetched and overwrites only the three web-analytics fields it owns. In particular
// webAnalyticsRequiresConsent is carried through UNTOUCHED — it is a tri-state whose default is
// resolved where the beacon is injected, so this editor has no business collapsing it.
const WebAnalyticsSection = () => {
  const [settings, setSettings] = useState(null); // the FULL model, preserved for the write-back
  const [mode, setMode] = useState(DEFAULT_WEB_ANALYTICS.webAnalyticsMode);
  const [host, setHost] = useState(DEFAULT_WEB_ANALYTICS.webAnalyticsHost);
  const [websiteId, setWebsiteId] = useState(DEFAULT_WEB_ANALYTICS.webAnalyticsWebsiteId);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState(null);
  // The server's own verdict, pinned to the field that caused it: { field, message }. Cleared on any
  // edit, because it describes the value that was sent, not the one being typed now.
  const [serverError, setServerError] = useState(null);
  const [toast, setToast] = useState(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const data = await adminApi.getSettings();
        if (cancelled) return;
        setSettings(data || {});
        // The backend serialises the enum by NAME; an unrecognised value (or an ordinal from a
        // backend that lost its converter) falls back to None rather than being trusted.
        setMode(normalizeMode(data?.webAnalyticsMode));
        setHost(data?.webAnalyticsHost || "");
        setWebsiteId(data?.webAnalyticsWebsiteId || "");
      } catch (err) {
        if (!cancelled) setLoadError(err.message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  const isOff = mode === WEB_ANALYTICS_MODE.None;
  const selected = WEB_ANALYTICS_MODE_OPTIONS.find((o) => o.value === mode);
  // A client-side complaint outranks the server's: if the admin has already started correcting the
  // value the stale server message is about, showing it again would contradict the live one.
  const hostError = validateHost(mode, host) || (serverError?.field === "host" ? serverError.message : null);
  const websiteIdError =
    validateWebsiteId(mode, websiteId) || (serverError?.field === "websiteId" ? serverError.message : null);
  const savable = isSavable(mode, host, websiteId);

  // Any edit invalidates the previous attempt's verdict, including the toast.
  const edited = (setter) => (value) => {
    setter(value);
    setServerError(null);
    setToast(null);
  };

  const save = async () => {
    // Guarded as well as disabled: the button is the UI, this is the rule.
    if (!savable || saving) return;
    setSaving(true);
    setServerError(null);
    setToast(null);
    try {
      // Read-modify-write: every other setting is carried over untouched.
      const next = {
        ...(settings || {}),
        webAnalyticsMode: mode, // the NAME — "Umami", never 1
        // Trimmed, and blank becomes null rather than "": the backend property is nullable, and an
        // empty string is a value that reads as "configured with nothing".
        webAnalyticsHost: host.trim() || null,
        webAnalyticsWebsiteId: websiteId.trim() || null,
      };
      const saved = await adminApi.updateSettings(next);
      setSettings(saved || next);
      setToast({
        variant: "success",
        message: isOff
          ? "Saved. Web analytics is off — no analytics script is loaded."
          : `Saved. Umami analytics is on, reporting to ${next.webAnalyticsHost}.`,
      });
    } catch (err) {
      const mapped = webAnalyticsSaveError(err);
      setServerError(mapped);
      setToast({ variant: "warning", message: mapped.message });
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <CircularProgress size={24} />;

  return (
    <Box>
      <Typography variant="subtitle1" sx={{ fontWeight: 700, mb: 1 }}>
        Web analytics
      </Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
        Count visits with an analytics instance you host yourself. This is off by default and nothing
        is loaded until you turn it on — no third-party script runs on your site while it is off.
      </Typography>

      <TextField
        select
        fullWidth
        size="small"
        label="Mode"
        value={mode}
        onChange={(e) => edited(setMode)(e.target.value)}
        disabled={saving}
        SelectProps={{ native: true }}
        InputLabelProps={{ shrink: true }}
        sx={{ mb: 1 }}
      >
        {WEB_ANALYTICS_MODE_OPTIONS.map((o) => (
          <option key={o.value} value={o.value}>{o.label}</option>
        ))}
      </TextField>

      {/* Neutral, not a warning: running no analytics at all is a legitimate configuration. */}
      <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
        {selected?.hint}
      </Typography>

      {/* Both fields exist only in Umami — hidden rather than disabled, because in Off they configure
          nothing at all and a greyed field would suggest the values still apply somewhere. */}
      {!isOff && (
        <>
          <TextField
            fullWidth
            size="small"
            label="Umami host"
            value={host}
            onChange={(e) => edited(setHost)(e.target.value)}
            disabled={saving}
            error={!!hostError}
            helperText={hostError || "The bare hostname of your Umami instance, e.g. stats.example.com."}
            InputLabelProps={{ shrink: true }}
            autoComplete="off"
            sx={{ mb: 2, maxWidth: 420 }}
          />

          <TextField
            fullWidth
            size="small"
            label="Website ID"
            value={websiteId}
            onChange={(e) => edited(setWebsiteId)(e.target.value)}
            disabled={saving}
            error={!!websiteIdError}
            helperText={websiteIdError || "The website's UUID, from its settings page in Umami."}
            InputLabelProps={{ shrink: true }}
            autoComplete="off"
            sx={{ mb: 2, maxWidth: 420 }}
          />
        </>
      )}

      <Box>
        <Button variant="outlined" disabled={saving || !savable} onClick={save}>
          Save
        </Button>
      </Box>

      {loadError && (
        <Typography variant="body2" sx={{ mt: 2, color: "var(--c-error)" }} role="alert">
          {loadError}
        </Typography>
      )}

      <MhToast
        open={!!toast}
        message={toast?.message}
        variant={toast?.variant}
        onClose={() => setToast(null)}
      />
    </Box>
  );
};

export default WebAnalyticsSection;
