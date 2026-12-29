import { useEffect, useState } from "react";
import {
  Alert, Box, Button, CircularProgress, TextField, Typography,
} from "@mui/material";
import adminApi from "../adminApi";
import {
  COOLING_OFF_MODE,
  COOLING_OFF_MODE_OPTIONS,
  DEFAULT_PUBLIC_CONFIG,
} from "../../Config/coolingOff";
import { usePublicConfig } from "../../Config/PublicConfigContext";

/**
 * The days field's rules, kept pure so they are testable without rendering. Mirrors
 * CoolingOffPolicy.NormalizeDays server-side: the window is meaningless in None, and a zero/negative
 * value is nonsense rather than "disabled" — the server would clamp it straight back to 14, so we
 * refuse it here instead of letting the admin believe they turned the protection off that way.
 */
export function validateCoolingOffDays(mode, days) {
  if (mode === COOLING_OFF_MODE.None) return null; // not applied in this mode
  const n = Number(days);
  if (!Number.isInteger(n) || n <= 0) return "Enter a whole number of days greater than zero.";
  if (n > 365) return "That window is longer than a year — enter 365 days or fewer.";
  return null;
}

// Admin panel -> "Cooling-off": the OPT-IN switch for the statutory withdrawal ("cooling-off") right.
//
// A fresh instance runs with this OFF (CoolingOffMode.None) — most instances sell outside the EU, and
// withholding paid content for 14 days by default would be wrong for them. A creator who sells to EU
// consumers turns it on here, no redeploy needed. The server enforces whatever is set here via
// Entitlement.AccessFromUtc; this UI only chooses it.
//
// PUT /Settings replaces the whole settings model, so this section read-modify-writes: it keeps the
// model it fetched and overwrites only the two cooling-off fields.
const CoolingOffSection = () => {
  const { reload: reloadPublicConfig } = usePublicConfig();
  const [settings, setSettings] = useState(null); // the FULL model, preserved for the write-back
  const [mode, setMode] = useState(DEFAULT_PUBLIC_CONFIG.coolingOffMode);
  const [days, setDays] = useState(String(DEFAULT_PUBLIC_CONFIG.coolingOffDays));
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const data = await adminApi.getSettings();
        if (cancelled) return;
        setSettings(data || {});
        // The backend serialises the enum by NAME; an unrecognised value falls back to None rather
        // than being shown as an empty selector.
        const current = Object.values(COOLING_OFF_MODE).includes(data?.coolingOffMode)
          ? data.coolingOffMode
          : COOLING_OFF_MODE.None;
        setMode(current);
        setDays(String(data?.coolingOffDays || DEFAULT_PUBLIC_CONFIG.coolingOffDays));
      } catch (err) {
        if (!cancelled) setError(err.message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  const isOff = mode === COOLING_OFF_MODE.None;
  const daysError = validateCoolingOffDays(mode, days);
  const selected = COOLING_OFF_MODE_OPTIONS.find((o) => o.value === mode);

  const save = async () => {
    if (daysError) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      // Read-modify-write: every other setting is carried over untouched.
      const next = {
        ...(settings || {}),
        coolingOffMode: mode,
        coolingOffDays: isOff ? Number(settings?.coolingOffDays) || DEFAULT_PUBLIC_CONFIG.coolingOffDays : Number(days),
      };
      const saved = await adminApi.updateSettings(next);
      setSettings(saved || next);
      setNotice(
        isOff
          ? "Saved. Cooling-off is off — buyers get immediate access."
          : `Saved. Cooling-off is on (${next.coolingOffDays} days).`
      );
      // The purchase screens read the PUBLIC projection of these settings, which was fetched once at
      // app start — refresh it so the admin sees the new copy without reloading the page.
      reloadPublicConfig();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <CircularProgress size={24} />;

  return (
    <Box>
      <Typography variant="subtitle1" sx={{ fontWeight: 700, mb: 1 }}>
        Cooling-off (right of withdrawal)
      </Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
        EU consumer law gives a consumer 14 days to withdraw from a purchase. This is off by default:
        it applies to sales to consumers in the EU, and the contracting party towards your buyer is
        you, not MyHub. Turning it on changes what buyers are told and when their access unlocks.
      </Typography>

      <TextField
        select
        fullWidth
        size="small"
        label="Mode"
        value={mode}
        onChange={(e) => { setMode(e.target.value); setNotice(null); }}
        disabled={saving}
        SelectProps={{ native: true }}
        InputLabelProps={{ shrink: true }}
        sx={{ mb: 1 }}
      >
        {COOLING_OFF_MODE_OPTIONS.map((o) => (
          <option key={o.value} value={o.value}>{o.label}</option>
        ))}
      </TextField>

      {/* Neutral, not a warning: selling outside the EU without a cooling-off period is a legitimate
          configuration, not a misconfiguration. */}
      <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
        {selected?.hint}
      </Typography>

      <TextField
        fullWidth
        size="small"
        type="number"
        label="Window (days)"
        value={days}
        onChange={(e) => { setDays(e.target.value); setNotice(null); }}
        // Nothing to configure while the feature is off — a live field here would suggest the window
        // still applies.
        disabled={isOff || saving}
        error={!!daysError}
        helperText={daysError || (isOff ? "Not applied while cooling-off is off." : "The statutory window is 14 days.")}
        InputLabelProps={{ shrink: true }}
        inputProps={{ min: 1, max: 365 }}
        sx={{ mb: 2, maxWidth: 260, ...(isOff ? { opacity: 0.6 } : null) }}
      />

      <Box>
        <Button variant="outlined" disabled={saving || !!daysError} onClick={save}>
          Save
        </Button>
      </Box>

      {notice && <Alert severity="success" sx={{ mt: 2 }}>{notice}</Alert>}
      {error && <Alert severity="error" sx={{ mt: 2 }}>{error}</Alert>}
    </Box>
  );
};

export default CoolingOffSection;
