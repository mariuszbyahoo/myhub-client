import { Box, Typography } from "@mui/material";
import { renderMarkdown } from "./markdown";
import {
  formatInstantLocal,
  formatRelativeTime,
  isMaintenance,
  isWarning,
  maintenanceWindowLabel,
} from "./announcements";

// The body of one announcement, shared by the popup and the bell list so the two can never drift into
// showing the same row differently.
//
// COLOUR: no new tokens. Warning takes --c-warning (the rusty warning colour already used for consent
// and warnings); Info takes the NEUTRAL treatment — the existing --c-border hairline and --c-text-2
// label colour — because the ticket calls Info "the neutral one" and painting a routine release note
// green would read as "something succeeded". --c-success stays where it already means success: the
// MhToast the admin panel raises after a save.
//
// DISMISSED vs EXPIRED (KAN-60) are two different things and must LOOK different:
//   dismissed — "you closed this, it is still current". Full emphasis, labelled. It is not stale, and
//               greying it would suggest it no longer applies. (KAN-56 dimmed it; that was the wrong
//               signal and this ticket corrects it.)
//   expired   — "this is no longer current". De-emphasised with --c-text-3, the token that already
//               means muted/placeholder everywhere else in myhub.css. Readable, never hidden: the whole
//               point of the history list is that a lapsed notice can still be read.
// Both are also exposed as data-attributes so the distinction is assertable, not just visual.
const AnnouncementCard = ({ announcement, dismissed = false, expired = false, timestamp = false }) => {
  if (!announcement) return null;

  const warning = isWarning(announcement);
  // An expired Warning stops shouting: the rusty accent means "act on this", and there is nothing left
  // to act on. It drops to the neutral hairline like every other lapsed row.
  const accent = warning && !expired ? "var(--c-warning)" : "var(--c-border)";
  const labelColour = warning && !expired ? "var(--c-warning)" : "var(--c-text-2)";
  const window = isMaintenance(announcement) ? maintenanceWindowLabel(announcement) : null;

  // Relative first — "the note from three hours ago" is how a reader actually looks for it — with the
  // unambiguous local absolute on hover, zone spelled out, for when the answer has to be exact.
  const relative = timestamp ? formatRelativeTime(announcement.publishFromUtc) : null;
  const absolute = timestamp ? formatInstantLocal(announcement.publishFromUtc) : null;

  return (
    <Box
      sx={{
        borderLeft: `3px solid ${accent}`,
        pl: 2,
        py: 1,
        ...(expired ? { color: "var(--c-text-3)", opacity: 0.75 } : null),
      }}
      data-severity={announcement.severity}
      data-kind={announcement.kind}
      data-expired={expired ? "true" : "false"}
      data-dismissed={dismissed ? "true" : "false"}
    >
      <Typography
        variant="overline"
        sx={{ color: expired ? "var(--c-text-3)" : labelColour, letterSpacing: 1 }}
      >
        {isMaintenance(announcement) ? "Maintenance" : "Release"}
        {dismissed ? " · dismissed" : ""}
        {expired ? " · expired" : ""}
      </Typography>

      {relative && (
        <Typography
          variant="body2"
          component="time"
          dateTime={announcement.publishFromUtc || undefined}
          title={absolute || undefined}
          sx={{ display: "block", color: "var(--c-text-3)", mb: 0.5 }}
          data-testid="announcement-time"
        >
          {relative}
        </Typography>
      )}

      <Typography variant="h6" sx={{ fontWeight: 700, mb: window ? 0.5 : 1 }}>
        {announcement.title}
      </Typography>

      {/* The whole reason the window is stored in UTC: the admin authors ONE window and every viewer
          reads it in their own zone, with the zone spelled out so "02:00" is never ambiguous. */}
      {window && (
        <Typography
          variant="body2"
          sx={{ mb: 1, color: expired ? "var(--c-text-3)" : labelColour, fontWeight: 600 }}
          data-testid="maintenance-window"
        >
          {window}
        </Typography>
      )}

      {/* Markdown -> React nodes. Never an HTML string, never dangerouslySetInnerHTML — see markdown.js. */}
      <Box
        sx={{
          color: expired ? "var(--c-text-3)" : "var(--c-text-1)",
          "& p": { margin: "0 0 0.6em" },
          "& ul, & ol": { margin: "0 0 0.6em", paddingLeft: "1.4em" },
          "& h3, & h4, & h5, & h6": { margin: "0.8em 0 0.3em", fontSize: "1rem", fontWeight: 700 },
          "& code": { background: "rgba(0,0,0,0.28)", padding: "0 4px", borderRadius: 3 },
          "& pre": { background: "rgba(0,0,0,0.28)", padding: "8px 10px", borderRadius: 4, overflowX: "auto" },
        }}
      >
        {renderMarkdown(announcement.bodyMarkdown)}
      </Box>
    </Box>
  );
};

export default AnnouncementCard;
