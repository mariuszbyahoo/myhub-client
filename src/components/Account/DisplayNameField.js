import { useEffect, useState } from "react";
import { Box, TextField, Button, Alert, Typography, Stack } from "@mui/material";
import { useTranslation } from "react-i18next";
import { authFetch } from "./authSession";
import runtimeConfig from "../../runtimeConfig";

// Minimal "set your display name" affordance. The display name is the PUBLIC author label on
// comments; unset falls back to the email local part, never the full address.
//
// The "@" ban mirrors the server rule (ProfileController.Validate) — without it a user could publish
// their own address through the very field that exists to keep addresses out of the comments feed.
// Client-side validation is a courtesy; the server rejects independently.
const API = `https://${runtimeConfig.apiAddress}`;
const MIN = 2;
const MAX = 40;

// The problem as an i18n key with its values, or null when the name is fine.
export const validateDisplayName = (name) => {
  const v = (name ?? "").trim();
  if (v.length === 0) return null; // empty = clear it, always allowed
  if (v.length < MIN) return { key: "DisplayNameTooShort", values: { min: MIN } };
  if (v.length > MAX) return { key: "DisplayNameTooLong", values: { max: MAX } };
  if (v.includes("@")) return { key: "DisplayNameNoAt" };
  return null;
};

const DisplayNameField = () => {
  const { t } = useTranslation();
  const [value, setValue] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await authFetch(`${API}/api/profile/display-name`, { credentials: "include" });
        if (!res.ok) return;
        const data = await res.json();
        if (!cancelled) setValue(data?.displayName || "");
      } catch {
        /* leave blank */
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  const save = async () => {
    const problem = validateDisplayName(value);
    if (problem) { setError(problem); return; }
    setSaving(true);
    setError(null);
    setSaved(false);
    try {
      const res = await authFetch(`${API}/api/profile/display-name`, {
        method: "PUT",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ displayName: value.trim() }),
      });
      // The server's reason is English prose; the rules a person can break are already checked above.
      if (!res.ok) throw new Error(`Request failed (${res.status})`);
      const data = await res.json();
      setValue(data?.displayName || "");
      setSaved(true);
    } catch {
      setError({ key: "DisplayNameSaveFailed" });
    } finally {
      setSaving(false);
    }
  };

  if (loading) return null;

  return (
    <Box sx={{ maxWidth: 420 }}>
      <Typography variant="subtitle2" sx={{ fontWeight: 700, mb: 0.5 }}>{t("DisplayName")}</Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
        {t("DisplayNameHint")}
      </Typography>
      <Stack direction="row" spacing={1}>
        <TextField
          size="small"
          fullWidth
          value={value}
          onChange={(e) => { setValue(e.target.value); setSaved(false); setError(null); }}
          inputProps={{ maxLength: MAX, "aria-label": t("DisplayName") }}
          disabled={saving}
          placeholder={t("DisplayNamePlaceholder")}
        />
        <Button variant="contained" onClick={save} disabled={saving}>{t("DisplayNameSave")}</Button>
      </Stack>
      {error && <Alert severity="error" sx={{ mt: 1 }}>{t(error.key, error.values)}</Alert>}
      {saved && <Alert severity="success" sx={{ mt: 1 }}>{t("DisplayNameSaved")}</Alert>}
    </Box>
  );
};

export default DisplayNameField;
