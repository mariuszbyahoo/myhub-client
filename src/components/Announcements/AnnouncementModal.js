import { Button, Dialog, DialogActions, DialogContent, DialogTitle } from "@mui/material";
import { useAnnouncements } from "./AnnouncementsContext";
import { useBrandIdentity } from "../../branding/brandIdentity";
import AnnouncementCard from "./AnnouncementCard";

// The "MyHub news" popup.
//
// ONE AT A TIME. `current` is the highest-severity, then newest, announcement this caller has not yet
// dismissed, so exactly one dialog is ever on screen. Dismissing POSTs and advances to the next, if any
// — that advance is automatic, because dismissing is what makes the next row become `current`.
//
// NOTHING AT ALL when the feed is empty, which is the normal case: no dialog, no wrapper, no node. An
// instance with no active announcement pays literally nothing for this component being mounted.
//
// CLOSING IS DISMISSING. There is no "remind me later": the ticket defines the close action as the
// dismiss, and a popup that reappears on every navigation would be worse than one you can put away.
// Putting it away is not destructive — the bell keeps listing it (see AnnouncementsBell).
const AnnouncementModal = () => {
  const { current, dismiss } = useAnnouncements();
  const { siteName } = useBrandIdentity();

  if (!current) return null;

  const close = () => dismiss(current.id);

  return (
    <Dialog
      open
      onClose={close}
      fullWidth
      maxWidth="sm"
      aria-labelledby="announcement-modal-title"
    >
      <DialogTitle id="announcement-modal-title">{siteName} news</DialogTitle>
      <DialogContent dividers>
        <AnnouncementCard announcement={current} />
      </DialogContent>
      <DialogActions>
        <Button onClick={close}>Dismiss</Button>
      </DialogActions>
    </Dialog>
  );
};

export default AnnouncementModal;
