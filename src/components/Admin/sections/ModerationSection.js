import { useCallback, useEffect, useState } from "react";
import {
  Box, Typography, Alert, CircularProgress, Button, List, ListItem, ListItemText, Chip, Stack,
  TextField,
} from "@mui/material";
import adminApi from "../adminApi";
import StatusPill from "../StatusPill";
import { moderationPillState, useModerationStatus } from "../moderationStatus";

// The status read and the state->colour rules moved to ../moderationStatus.js when KAN-34 added a
// second surface (the "AI Comment Mod." badge beside the Stripe status). Nothing about them changed;
// they simply stopped belonging to this file, so the two surfaces cannot drift apart. Re-exported
// because they were public from here first.
export { MODERATION_REASONS, moderationPillState } from "../moderationStatus";

// Save failures, by the machine-readable code KAN-38 returns. Note that provider-unreachable is NOT
// phrased as a bad key: the backend refuses to store a key it could not verify, so the key may well
// be perfect and the only correct advice is "try again".
export const KEY_SAVE_ERRORS = {
  "api-key-required": "Enter a key first — nothing was saved.",
  "key-rejected": "OpenAI rejected that key. It was not saved, and your previous key is unchanged.",
  "provider-unreachable":
    "Could not reach OpenAI to verify the key. Nothing was saved; try again in a moment.",
};

export const keySaveErrorMessage = (err) =>
  KEY_SAVE_ERRORS[err?.code] || err?.message || "Could not save the key.";

// Admin panel -> "Moderation": the reported-comments queue. One row per comment with at least one
// OPEN report; the count is DISTINCT reporters (the API dedupes per reporter).
// Delete removes the comment; Dismiss clears the reports and leaves it standing. Both are
// server-enforced — this is just the console.
const ModerationSection = () => {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [busyId, setBusyId] = useState(null);
  // null = not resolved yet; otherwise the server's live verdict. Never inferred here — the whole
  // point is that the badge cannot claim "active" unless the server actually probed the provider.
  // `loadStatus` re-reads on demand: it runs after every successful key write, so what the pill shows
  // is a fresh server probe rather than what the UI assumed the write did.
  const { status: modStatus, reload: loadStatus } = useModerationStatus();

  // ── API key form ────────────────────────────────────────────────────────────────────────────────
  // `apiKey` is the ONLY place the typed key ever lives, and it is wiped the moment a save succeeds.
  // No ref, no form library cache, no localStorage, and nothing here is ever logged or rendered back.
  const [apiKey, setApiKey] = useState("");
  const [keyBusy, setKeyBusy] = useState(false);
  const [keyError, setKeyError] = useState(null);
  const [keyNotice, setKeyNotice] = useState(null);
  const [confirmingRemove, setConfirmingRemove] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await adminApi.getReports();
      setRows(Array.isArray(data) ? data : []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const act = async (commentId, fn) => {
    setBusyId(commentId);
    setError(null);
    try {
      await fn(commentId);
      await load(); // re-read rather than mutating locally, so the queue always matches the server
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyId(null);
    }
  };

  const keyEmpty = apiKey.trim().length === 0;
  const pill = moderationPillState(modStatus); // null until the first status read lands

  const saveKey = async () => {
    if (keyEmpty || keyBusy) return;
    setKeyBusy(true);
    setKeyError(null);
    setKeyNotice(null);
    try {
      await adminApi.setModerationApiKey(apiKey.trim());
      setApiKey(""); // wiped the instant the write succeeds — nothing survives the request
      setKeyNotice("Key saved and verified with the provider.");
      // Re-read rather than assuming: the pill must show what the server probed, not what we hoped.
      await loadStatus();
    } catch (err) {
      // Every failure path leaves the previously stored key in place server-side, so the pill is
      // deliberately NOT touched here — only the field gets an error.
      setKeyError(keySaveErrorMessage(err));
    } finally {
      setKeyBusy(false);
    }
  };

  const removeKey = async () => {
    setKeyBusy(true);
    setKeyError(null);
    setKeyNotice(null);
    try {
      await adminApi.removeModerationApiKey();
      setConfirmingRemove(false);
      setKeyNotice("Stored key removed.");
      await loadStatus();
    } catch (err) {
      setKeyError(err.message || "Could not remove the key.");
    } finally {
      setKeyBusy(false);
    }
  };

  if (loading) return <CircularProgress size={24} />;

  return (
    <Box>
      {/* LIVE moderation health. Reflects a server-side probe of the provider, so it stays truthful
          when a key is rotated, revoked, or the provider goes down — states the fail-open design
          otherwise hides completely. */}
      <Box sx={{ mb: 2 }}>
        {pill === null ? (
          <Typography variant="body2" color="text.secondary">Checking moderation status…</Typography>
        ) : (
          <>
            <StatusPill tone={pill.tone} title={modStatus.model ? `model: ${modStatus.model}` : undefined}>
              {pill.label}
            </StatusPill>
            {pill.hint && (
              <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
                {pill.hint}
              </Typography>
            )}
          </>
        )}
      </Box>

      {/* ── API key ────────────────────────────────────────────────────────────────────────────────
          WRITE-ONLY. The field is never prefilled — not with the value, not with dots standing in for
          one, not with a masked suffix. The server does not hand the key back in any form and this UI
          does not pretend it has it: everything above is STATE from the status endpoint. */}
      <Box sx={{ mb: 3, pb: 3, borderBottom: "1px solid rgba(128,128,128,0.25)" }}>
        <Typography variant="subtitle1" sx={{ fontWeight: 700, mb: 0.5 }}>
          OpenAI API key
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
          Screening runs on your own OpenAI account, so the usage is billed to you. The key is stored
          encrypted and is never shown again — to change it, paste a new one. Saving verifies it with
          OpenAI first, so a bad key is refused rather than silently stored.
        </Typography>

        <Stack direction={{ xs: "column", sm: "row" }} spacing={1} alignItems="flex-start">
          <TextField
            size="small"
            type="password"
            label="New API key"
            placeholder="sk-…"
            value={apiKey}
            onChange={(e) => { setApiKey(e.target.value); setKeyError(null); setKeyNotice(null); }}
            disabled={keyBusy}
            error={!!keyError}
            // "off" so browsers neither offer to fill it nor offer to save it to a password manager.
            autoComplete="off"
            spellCheck={false}
            inputProps={{ "aria-label": "New API key", autoCorrect: "off", autoCapitalize: "off" }}
            InputLabelProps={{ shrink: true }}
            sx={{ minWidth: 280, flexGrow: 1, maxWidth: 460 }}
          />
          <Button variant="outlined" onClick={saveKey} disabled={keyEmpty || keyBusy} sx={{ mt: { sm: 0.25 } }}>
            Save
          </Button>
          {/* Only offered when the server says a key is actually resolvable. */}
          {modStatus?.configured === true && !confirmingRemove && (
            <Button
              variant="outlined"
              color="error"
              onClick={() => { setConfirmingRemove(true); setKeyError(null); setKeyNotice(null); }}
              disabled={keyBusy}
              sx={{ mt: { sm: 0.25 } }}
            >
              Remove
            </Button>
          )}
        </Stack>

        {/* Inline confirmation rather than a nested <Dialog>: this section renders INSIDE the admin
            panel's modal, and self-owned modals don't nest cleanly here (see adminSections.js). */}
        {confirmingRemove && (
          <Alert
            severity="warning"
            sx={{ mt: 2 }}
            action={
              <Stack direction="row" spacing={1}>
                <Button size="small" color="error" onClick={removeKey} disabled={keyBusy}>
                  Remove key
                </Button>
                <Button size="small" onClick={() => setConfirmingRemove(false)} disabled={keyBusy}>
                  Cancel
                </Button>
              </Stack>
            }
          >
            Remove the stored key? AI moderation may stop working — comments would publish unscreened
            unless this instance still has a key in its server environment to fall back on.
          </Alert>
        )}

        {keyError && <Alert severity="error" sx={{ mt: 2 }}>{keyError}</Alert>}
        {keyNotice && <Alert severity="success" sx={{ mt: 2 }}>{keyNotice}</Alert>}
      </Box>

      <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ mb: 1 }}>
        <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
          Reported comments {rows.length > 0 && `(${rows.length})`}
        </Typography>
        <Button size="small" onClick={load}>Refresh</Button>
      </Stack>

      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

      {rows.length === 0 ? (
        <Typography variant="body2" color="text.secondary">
          Nothing reported. The queue is empty.
        </Typography>
      ) : (
        <List dense>
          {rows.map((r) => (
            <ListItem
              key={r.commentId}
              alignItems="flex-start"
              sx={{ borderBottom: "1px solid rgba(128,128,128,0.25)", py: 1.5 }}
              secondaryAction={
                <Stack direction="row" spacing={1}>
                  <Button
                    size="small"
                    color="error"
                    variant="outlined"
                    disabled={busyId === r.commentId}
                    onClick={() => act(r.commentId, adminApi.deleteComment)}
                  >
                    Delete
                  </Button>
                  <Button
                    size="small"
                    variant="outlined"
                    disabled={busyId === r.commentId}
                    onClick={() => act(r.commentId, adminApi.dismissReports)}
                  >
                    Dismiss
                  </Button>
                </Stack>
              }
            >
              <ListItemText
                primary={
                  <Stack direction="row" spacing={1} alignItems="center" sx={{ flexWrap: "wrap" }}>
                    <Typography component="span" sx={{ fontWeight: 600 }}>{r.author}</Typography>
                    <Chip size="small" label={`${r.reportCount} report${r.reportCount === 1 ? "" : "s"}`} color="warning" />
                    {r.latestReason && <Chip size="small" variant="outlined" label={r.latestReason} />}
                  </Stack>
                }
                secondary={
                  <>
                    <Typography component="span" variant="body2" sx={{ display: "block", mt: 0.5 }}>
                      {r.content}
                    </Typography>
                    <Typography component="span" variant="caption" color="text.secondary">
                      video {r.videoMetadataId}
                    </Typography>
                  </>
                }
              />
            </ListItem>
          ))}
        </List>
      )}
    </Box>
  );
};

export default ModerationSection;
