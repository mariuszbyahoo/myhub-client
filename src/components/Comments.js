import { useState, useEffect, useCallback } from "react";
import {
  Box,
  Typography,
  TextField,
  Button,
  IconButton,
  Alert,
  CircularProgress,
  List,
  ListItem,
  ListItemText,
} from "@mui/material";
import DeleteIcon from "@mui/icons-material/Delete";
import FlagIcon from "@mui/icons-material/Flag";
import { useAuth } from "./Account/AuthContext";
import { authFetch } from "./Account/authSession";
import { apiFetch } from "./Helpers/apiFetch";
import runtimeConfig from "../runtimeConfig";

// Video comments. Reading is PUBLIC (anonymous visitors see the list); posting, deleting and
// reporting are login-only. Auth is cookie-based (credentials:include sends the stac JWT), so the
// JwtBearer-gated write endpoints authenticate without an Authorization header.
//
// The section can be switched off two ways — a global setting and a per-video flag. `commentsEnabled`
// is passed in by the player from the video payload (the per-video half); the global half is fetched
// here. The server enforces both (POST -> 409); this only mirrors them.
const API = `https://${runtimeConfig.apiAddress}`;
const MAX_LEN = 2000;

const Comments = ({ videoId, commentsEnabled = true }) => {
  const auth = useAuth();
  const isAuthenticated = auth?.isAuthenticated ?? false;
  const userRole = auth?.userRole ?? "";
  const isAdmin = userRole === "admin" || userRole === "ADMIN";

  const [comments, setComments] = useState([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState(null);
  const [content, setContent] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState(null);
  const [deleteError, setDeleteError] = useState(null);
  // null = not resolved yet. Treated as ON until the server says otherwise, so a slow settings
  // fetch doesn't make the section flicker out for everyone.
  const [globalEnabled, setGlobalEnabled] = useState(null);
  const [reportedIds, setReportedIds] = useState([]);
  const [reportError, setReportError] = useState(null);

  // Writes go through the shared auth module (KAN-155): one single-flight refresh + one retry on a 401.
  const fetchWithRefresh = authFetch;

  // PUBLIC read: anonymous visitors must get the list. The server computes per-comment isMine from the
  // stac cookie, and an EXPIRED stac silently makes the reader anonymous (no 401, so there is nothing to
  // retry on). authFetch covers that: once the session's scheduled refresh time has passed it refreshes
  // BEFORE the call, so a signed-in reader keeps Delete on their own comments after an hour.
  const fetchComments = useCallback(async () => {
    if (!videoId) return;
    setLoading(true);
    setLoadError(null);
    try {
      const res = await authFetch(
        `${API}/api/comments?videoId=${encodeURIComponent(videoId)}`,
        { credentials: "include" }
      );
      if (!res.ok) throw new Error("Failed to load comments");
      const data = await res.json();
      setComments(Array.isArray(data) ? data : []);
    } catch (err) {
      setLoadError(err.message);
    } finally {
      setLoading(false);
    }
  }, [videoId]);

  useEffect(() => {
    fetchComments();
  }, [fetchComments]);

  // Public, anonymous read of the GLOBAL comments flag (a bare boolean endpoint — not the admin
  // settings blob). Failure leaves it ON: the server still rejects a post if it's really off.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await apiFetch(`${API}/api/comments/settings`);
        if (!res.ok) return;
        const data = await res.json();
        if (!cancelled) setGlobalEnabled(!!data?.commentsEnabled);
      } catch {
        /* leave as-is (treated as enabled) */
      }
    })();
    return () => { cancelled = true; };
  }, []);

  const reportComment = async (id) => {
    setReportError(null);
    try {
      const res = await fetchWithRefresh(`${API}/api/comments/${encodeURIComponent(id)}/report`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: null }),
      });
      if (!res.ok) {
        if (res.status === 401) throw new Error("Please log in to report a comment.");
        throw new Error("Could not report this comment. Please try again later.");
      }
      // Reporting is idempotent server-side; reflect it locally so the button reads as done.
      setReportedIds((ids) => (ids.includes(id) ? ids : [...ids, id]));
    } catch (err) {
      setReportError(err.message);
    }
  };

  const submit = async () => {
    if (!content.trim() || content.length > MAX_LEN) return;
    setSubmitting(true);
    setSubmitError(null);
    try {
      const res = await fetchWithRefresh(`${API}/api/comments`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ videoId, content }),
      });
      if (!res.ok) {
        if (res.status === 401) throw new Error("Session expired. Please log in again.");
        if (res.status === 403) throw new Error("You don't have access to comment on this video.");
        if (res.status === 422) {
          // Moderation rejection — the API returns a human-readable reason in { error }.
          const body = await res.json().catch(() => null);
          throw new Error(body?.error || "Comment contains prohibited content.");
        }
        throw new Error("Something went wrong. Please try again later.");
      }
      setContent("");
      await fetchComments();
    } catch (err) {
      setSubmitError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const deleteComment = async (id) => {
    setDeleteError(null);
    try {
      const res = await fetchWithRefresh(`${API}/api/comments/${encodeURIComponent(id)}`, {
        method: "DELETE",
        credentials: "include",
      });
      if (!res.ok && res.status !== 204) throw new Error("Failed to delete comment.");
      await fetchComments();
    } catch (err) {
      setDeleteError(err.message);
    }
  };

  // Button visibility only — the API re-checks author/admin on DELETE, so this can't grant anything.
  // isMine is computed server-side; the old email comparison is gone because the list no longer
  // carries an email to compare against.
  const canDelete = (c) => isAdmin || c.isMine === true;

  // The server already sends a non-PII label in `author` (the user's DisplayName when they've set
  // one, else the email local part). The split here is a defensive fallback only, for a stale cached
  // bundle talking to an older API — never assume an email is present.
  const displayName = (c) => {
    const label = c.author || c.userName || "";
    if (label.includes("@")) return label.split("@")[0] || "User";
    return label || "User";
  };

  // Effective = global AND per-video. globalEnabled === null means "not resolved yet" -> treat as on.
  const enabled = commentsEnabled !== false && globalEnabled !== false;

  if (!enabled) {
    return (
      <Box sx={{ mt: 4, maxWidth: 800, mx: "auto", px: 2 }}>
        <Typography variant="body2" color="text.secondary">
          Comments are turned off for this video.
        </Typography>
      </Box>
    );
  }

  return (
    <Box sx={{ mt: 4, maxWidth: 800, mx: "auto", px: 2 }}>
      <Typography variant="h6" gutterBottom>
        Comments
      </Typography>

      {isAuthenticated ? (
        <Box sx={{ mb: 3 }}>
          <TextField
            fullWidth
            multiline
            minRows={2}
            placeholder="Add a comment…"
            value={content}
            onChange={(e) => setContent(e.target.value.slice(0, MAX_LEN))}
            inputProps={{ maxLength: MAX_LEN }}
            helperText={`${content.length}/${MAX_LEN}`}
            disabled={submitting}
          />
          {submitError && (
            <Alert severity="error" sx={{ mt: 1, whiteSpace: "pre-line" }}>
              {submitError}
            </Alert>
          )}
          <Button
            variant="contained"
            sx={{ mt: 1 }}
            onClick={submit}
            disabled={submitting || !content.trim()}
          >
            {submitting ? <CircularProgress size={20} /> : "Post"}
          </Button>
        </Box>
      ) : (
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
          Log in to add a comment.
        </Typography>
      )}

      {reportError && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {reportError}
        </Alert>
      )}
      {deleteError && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {deleteError}
        </Alert>
      )}
      {loadError && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {loadError}
        </Alert>
      )}

      {loading ? (
        <CircularProgress size={24} />
      ) : comments.length === 0 ? (
        <Typography variant="body2" color="text.secondary">
          No comments yet.
        </Typography>
      ) : (
        <List>
          {comments.map((c) => (
            <ListItem
              key={c.id}
              alignItems="flex-start"
              secondaryAction={
                <>
                  {/* Report: any authenticated user, on someone else's comment. Idempotent server-side. */}
                  {isAuthenticated && !c.isMine && (
                    <IconButton
                      edge="end"
                      aria-label={reportedIds.includes(c.id) ? "reported" : "report"}
                      title={reportedIds.includes(c.id) ? "Reported" : "Report this comment"}
                      disabled={reportedIds.includes(c.id)}
                      onClick={() => reportComment(c.id)}
                    >
                      <FlagIcon fontSize="small" />
                    </IconButton>
                  )}
                  {canDelete(c) && (
                    <IconButton edge="end" aria-label="delete" onClick={() => deleteComment(c.id)}>
                      <DeleteIcon />
                    </IconButton>
                  )}
                </>
              }
            >
              <ListItemText
                primary={displayName(c)}
                secondary={c.content}
                primaryTypographyProps={{ fontWeight: 600, fontSize: "0.9rem" }}
              />
            </ListItem>
          ))}
        </List>
      )}
    </Box>
  );
};

export default Comments;
