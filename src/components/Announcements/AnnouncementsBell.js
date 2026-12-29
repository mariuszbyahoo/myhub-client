import { useState } from "react";
import { Button, Dialog, DialogActions, DialogContent, DialogTitle, Divider, Typography } from "@mui/material";
import { NotificationsNoneOutlined } from "@mui/icons-material";
import { useAnnouncements } from "./AnnouncementsContext";
import { useBrandIdentity } from "../../branding/brandIdentity";
import { isDismissed, isExpired } from "./announcements";
import AnnouncementCard from "./AnnouncementCard";

// The navbar bell: the announcement popup's memory.
//
// DISMISSING HIDES THE POPUP, AND EXPIRY ENDS IT, BUT NEITHER MAY DESTROY ACCESS TO THE INFORMATION.
// So this list reads GET /api/announcements/history (KAN-59) — everything ever published to this
// reader, newest first, dismissed rows included and expired rows included — while the BADGE keeps
// reading /active and counting "undismissed AND still current". Those are two different questions and
// they are answered by two different endpoints; wiring the badge to this list would leave it lit
// forever over a notice that lapsed months ago.
//
// KAN-56's gap is what this closes: /active subtracts dismissals AND filters on ExpiresUtc, so the bell
// could only ever show a dismissed row for the current page load, and a lapsed one not at all. Caching
// bodies in localStorage was considered and rejected on that ticket — it would keep showing notices the
// admin has since deleted, which is worse than showing fewer.
//
// FALLBACK. `history.loaded` is "did /history answer", not "is it non-empty". If it did not — an API
// deployed behind this SPA, a 500, an offline moment — the list falls back to the active rows, i.e. to
// exactly the KAN-56 behaviour, rather than blanking out. Losing the archive is a degradation; losing
// the notice that is live right now is a bug.
//
// Renders NOTHING when there is nothing to list at all — no icon, no empty state, no placeholder.
const AnnouncementsBell = ({ className = "" }) => {
  const { items, dismissedIds, badgeCount, history } = useAnnouncements();
  const [open, setOpen] = useState(false);
  const { siteName } = useBrandIdentity();

  const list = history.loaded ? history.items : items;

  // The `items.length` arm is the fallback above: it keeps the bell on screen for a live announcement
  // even when the history endpoint is unreachable.
  if (list.length === 0 && items.length === 0) return null;

  const label = badgeCount > 0 ? `${siteName} news (${badgeCount} unread)` : `${siteName} news`;

  return (
    <>
      <button
        type="button"
        className={`mh-bell ${className}`.trim()}
        aria-label={label}
        title={label}
        onClick={() => setOpen(true)}
      >
        {/* KAN-58: an OUTLINE glyph inheriting the current text colour, like every other nav icon.
            The previous 🔔 was an emoji-presentation character, so the font drew it in its own fixed
            multicolour and silently ignored the `color` on .mh-bell — which is why it stood out next
            to text-presentation glyphs like the Film upload ⬆ and the Stripe $, which do inherit it.
            MUI SvgIcon paints with fill:currentColor, so the EXISTING .mh-bell colour rules (muted
            --c-text-2, gold on hover — the same pair the gear beside it uses) now actually apply; no
            colour is declared here and no hex is hardcoded. fontSize="inherit" takes the icon's size
            from .mh-bell's font-size, so it keeps matching the neighbouring icons if that changes. */}
        <NotificationsNoneOutlined fontSize="inherit" />
        {badgeCount > 0 && (
          <span className="mh-bell-badge" data-testid="announcements-badge">
            {badgeCount}
          </span>
        )}
      </button>

      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        fullWidth
        maxWidth="sm"
        aria-labelledby="announcements-bell-title"
      >
        <DialogTitle id="announcements-bell-title">{siteName} news</DialogTitle>
        <DialogContent dividers>
          {list.length === 0 && (
            // A plain line of copy, not an error and not a spinner left running. Reachable when the
            // server has an archive to offer and it is empty.
            <Typography variant="body2" sx={{ color: "var(--c-text-2)" }} data-testid="announcements-empty">
              You haven't been sent any news yet.
            </Typography>
          )}

          {list.map((announcement, index) => (
            <div key={announcement.id}>
              {index > 0 && <Divider sx={{ my: 2 }} />}
              <AnnouncementCard
                announcement={announcement}
                dismissed={isDismissed(announcement, dismissedIds)}
                expired={isExpired(announcement)}
                timestamp
              />
            </div>
          ))}

          {/* "Load older", NOT infinite scroll: the list is short and predictable, and a scroll handler
              that fires inside a popover is a usability problem — it steals the wheel from the page
              behind it and gives the reader no way to reach the end. The affordance is gone the moment
              the server stops handing back a cursor, so it can never become a button to nowhere. */}
          {history.nextCursor && (
            <Button
              onClick={() => history.loadOlder()}
              disabled={history.loading}
              sx={{ mt: 2 }}
              data-testid="announcements-load-older"
            >
              {history.loading ? "Loading…" : "Load older"}
            </Button>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setOpen(false)}>Close</Button>
        </DialogActions>
      </Dialog>
    </>
  );
};

export default AnnouncementsBell;
