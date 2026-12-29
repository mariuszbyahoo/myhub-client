import { useEffect, useState } from "react";
import {
  Box, Typography, Switch, FormControlLabel, Alert, CircularProgress, TextField, Button, Divider,
} from "@mui/material";
import adminApi from "../adminApi";

/**
 * The one place deciding whether the per-video picker and its buttons are usable, so the <select>
 * and the Enable/Disable buttons can never disagree. Pure, so it's unit-testable without rendering.
 *
 * `videos === null` means "still fetching"; `[]` means genuinely none. Both disable the select — but
 * for different reasons, hence the distinct hint. The buttons additionally require a chosen video,
 * so they stay dead while the placeholder option is selected.
 */
export function computePickerState({ videos, videosError, videoId, videoBusy, videoStateLoading }) {
  const videosLoading = videos === null;
  const noVideos = Array.isArray(videos) && videos.length === 0;
  const pickerDisabled = videosLoading || noVideos;
  const actionsDisabled = pickerDisabled || !videoId || !!videoBusy || !!videoStateLoading;

  const hint = videosLoading
    ? "Loading videos…"
    : videosError
      ? `Could not load videos: ${videosError}`
      : noVideos
        ? "No videos yet"
        : null;

  return { videosLoading, noVideos, pickerDisabled, actionsDisabled, hint };
}

// Admin panel -> "Comments": the GLOBAL comments master switch, plus a per-video override.
// The global flag is the site-wide kill switch; the per-video one silences a single film. The API
// enforces both (POST /api/comments -> 409 when either is off) — this UI only reflects them.
const CommentsSection = () => {
  const [globalEnabled, setGlobalEnabled] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);

  // Per-video picker. `videos` null = still loading; [] = genuinely none. videoState holds the
  // selected video's current CommentsEnabled, read from its metadata on selection.
  const [videos, setVideos] = useState(null);
  const [videosError, setVideosError] = useState(null);
  const [videoId, setVideoId] = useState("");
  const [videoState, setVideoState] = useState(null);
  const [videoStateLoading, setVideoStateLoading] = useState(false);
  const [videoBusy, setVideoBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const data = await adminApi.getCommentsSettings();
        if (!cancelled) setGlobalEnabled(!!data?.commentsEnabled);
      } catch (err) {
        if (!cancelled) setError(err.message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  const toggleGlobal = async (next) => {
    setSaving(true);
    setError(null);
    setNotice(null);
    // Optimistic, then reconciled with what the server actually stored.
    setGlobalEnabled(next);
    try {
      const data = await adminApi.setCommentsEnabled(next);
      setGlobalEnabled(!!data?.commentsEnabled);
      setNotice(next ? "Comments enabled site-wide." : "Comments disabled site-wide.");
    } catch (err) {
      setGlobalEnabled(!next); // roll back on failure
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  // Load the video list once for the picker.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const list = await adminApi.getVideos();
        if (!cancelled) setVideos(list);
      } catch (err) {
        if (!cancelled) { setVideos([]); setVideosError(err.message); }
      }
    })();
    return () => { cancelled = true; };
  }, []);

  // On selection, show that video's CURRENT state so the admin isn't toggling blind.
  const selectVideo = async (id) => {
    setVideoId(id);
    setVideoState(null);
    setNotice(null);
    setError(null);
    if (!id) return;
    setVideoStateLoading(true);
    try {
      const meta = await adminApi.getVideoMeta(id);
      setVideoState(meta?.commentsEnabled !== false);
    } catch (err) {
      setError(err.message);
    } finally {
      setVideoStateLoading(false);
    }
  };

  const setVideoFlag = async (enabled) => {
    if (!videoId) return;
    setVideoBusy(true);
    setError(null);
    setNotice(null);
    try {
      // Unchanged write-through — same PUT as before, only the id's source changed.
      await adminApi.setVideoCommentsEnabled(videoId, enabled);
      setVideoState(enabled);
      const title = videos?.find((v) => v.id === videoId)?.title || videoId;
      setNotice(`Comments ${enabled ? "enabled" : "disabled"} for "${title}".`);
    } catch (err) {
      setError(err.message);
    } finally {
      setVideoBusy(false);
    }
  };

  const { videosLoading, noVideos, pickerDisabled, actionsDisabled, hint: pickerHint } =
    computePickerState({ videos, videosError, videoId, videoBusy, videoStateLoading });

  if (loading) return <CircularProgress size={24} />;

  return (
    <Box>
      <Typography variant="subtitle1" sx={{ fontWeight: 700, mb: 1 }}>Global</Typography>
      <FormControlLabel
        control={
          <Switch
            checked={!!globalEnabled}
            disabled={saving}
            onChange={(e) => toggleGlobal(e.target.checked)}
          />
        }
        label={globalEnabled ? "Comments are ON site-wide" : "Comments are OFF site-wide"}
      />
      <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
        Turning this off hides the comments section on every video and rejects new comments. Existing
        comments are kept, not deleted.
      </Typography>

      <Divider sx={{ my: 2 }} />

      <Typography variant="subtitle1" sx={{ fontWeight: 700, mb: 1 }}>Per video</Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
        Silence a single film without touching the global switch. Paste its video id.
      </Typography>
      <TextField
        select
        fullWidth
        size="small"
        label="Video"
        value={videoId}
        onChange={(e) => selectVideo(e.target.value)}
        disabled={pickerDisabled || videoBusy}
        helperText={pickerHint}
        error={!!videosError}
        SelectProps={{ native: true }}
        InputLabelProps={{ shrink: true }}
        sx={{
          mb: 1,
          // Explicitly grayed out when there is nothing to pick, so it never reads as
          // clickable-but-broken.
          ...(pickerDisabled ? { opacity: 0.6 } : null),
        }}
      >
        <option value="">
          {videosLoading ? "Loading…" : noVideos ? "No videos yet" : "Select a video…"}
        </option>
        {(videos || []).map((v) => (
          <option key={v.id} value={v.id}>{v.title}</option>
        ))}
      </TextField>

      {videoId && (
        <Typography variant="body2" sx={{ mb: 1 }}>
          {videoStateLoading
            ? "Checking current state…"
            : videoState === null
              ? ""
              : `Comments are currently ${videoState ? "ON" : "OFF"} for this video.`}
        </Typography>
      )}

      <Box sx={{ display: "flex", gap: 1 }}>
        <Button variant="outlined" disabled={actionsDisabled} onClick={() => setVideoFlag(true)}>
          Enable
        </Button>
        <Button variant="outlined" color="warning" disabled={actionsDisabled} onClick={() => setVideoFlag(false)}>
          Disable
        </Button>
      </Box>

      {notice && <Alert severity="success" sx={{ mt: 2 }}>{notice}</Alert>}
      {error && <Alert severity="error" sx={{ mt: 2 }}>{error}</Alert>}
    </Box>
  );
};

export default CommentsSection;
