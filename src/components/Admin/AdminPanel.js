import { useEffect, useState } from "react";
import {
  Dialog, DialogTitle, DialogContent, DialogActions, Button, Box, Tabs, Tab, Typography, useMediaQuery, useTheme,
} from "@mui/material";
import { useAuth } from "../Account/AuthContext";
import ADMIN_SECTIONS from "./adminSections";

// ─────────────────────────────────────────────────────────────────────────────────────────────────
// THE ADMIN PANEL — the canonical home for ALL future admin UI.
//
// A modal shell that renders whatever `adminSections.js` lists; it holds no per-feature logic of its
// own. New admin tooling belongs in a section component + one registry entry, NOT a new route and not
// scattered into other screens. See adminSections.js for the contract.
//
// Admin-only twice over: the nav entry is admin-gated, and this component refuses to render for a
// non-admin even if something opened it directly. Neither is a security boundary — every admin
// endpoint it calls is server-gated by the Admin policy — but they keep the UI honest.
// ─────────────────────────────────────────────────────────────────────────────────────────────────
const AdminPanel = ({ open, initialSection, onClose }) => {
  const { userRole } = useAuth();
  const isAdmin = userRole === "admin" || userRole === "ADMIN";
  const [activeId, setActiveId] = useState(ADMIN_SECTIONS[0]?.id);
  const theme = useTheme();
  const fullScreen = useMediaQuery(theme.breakpoints.down("sm"));

  // A caller can open the modal straight to a chosen tab (e.g. the sidebar Pages shortcut passes
  // "pages"). Apply it each time the panel opens WITH a section; the plain Admin entry passes none,
  // so it keeps whatever tab was last shown. An unknown id is ignored (the panel stays on its tab).
  useEffect(() => {
    if (open && initialSection && ADMIN_SECTIONS.some((s) => s.id === initialSection)) {
      setActiveId(initialSection);
    }
  }, [open, initialSection]);

  if (!open || !isAdmin) return null;

  const active = ADMIN_SECTIONS.find((s) => s.id === activeId) || ADMIN_SECTIONS[0];
  const ActiveComponent = active?.Component;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      fullWidth
      maxWidth="xl"
      fullScreen={fullScreen}
      aria-labelledby="admin-panel-title"
      // Near-full-screen so embedded tools (the page editor, the users list) have real room instead
      // of a cramped column. Full-screen below the sm breakpoint via `fullScreen` above.
      PaperProps={{
        sx: {
          width: "96vw",
          maxWidth: 1500,
          height: "92vh",
          maxHeight: "92vh",
        },
      }}
    >
      <DialogTitle id="admin-panel-title" sx={{ pb: 0 }}>
        Admin
        <Typography variant="body2" color="text.secondary">
          Site administration
        </Typography>
      </DialogTitle>

      <Box sx={{ borderBottom: 1, borderColor: "divider", px: 3, mt: 1 }}>
        <Tabs
          value={active?.id ?? false}
          onChange={(_, id) => setActiveId(id)}
          variant="scrollable"
          scrollButtons="auto"
          // Admin-panel tabs only (scoped to this component's sx — no global MUI override, so
          // non-admin tabs elsewhere are untouched). INACTIVE labels take the gold CTA token; the
          // ACTIVE one stays clearly distinguished by weight + full-strength colour + the gold
          // indicator underline, so "gold everywhere" doesn't erase which tab you're on.
          sx={{
            "& .MuiTab-root": {
              color: "var(--c-gold)",
              opacity: 0.75,
              fontWeight: 500,
            },
            "& .MuiTab-root:hover": { opacity: 1 },
            "& .MuiTab-root.Mui-selected": {
              color: "var(--c-gold)",
              opacity: 1,
              fontWeight: 800,
            },
            "& .MuiTabs-indicator": { backgroundColor: "var(--c-gold)", height: 3 },
          }}
        >
          {ADMIN_SECTIONS.map((s) => (
            <Tab
              key={s.id}
              value={s.id}
              label={<span>{s.icon} {s.label}</span>}
              id={`admin-tab-${s.id}`}
              aria-controls={`admin-panel-${s.id}`}
            />
          ))}
        </Tabs>
      </Box>

      <DialogContent
        role="tabpanel"
        id={`admin-panel-${active?.id}`}
        aria-labelledby={`admin-tab-${active?.id}`}
        // The panel is the scroll container: embedded tools can be arbitrarily tall (the page
        // editor especially) and must scroll inside the dialog, never blow it out.
        sx={{ minHeight: 320, overflowY: "auto" }}
      >
        {/* Remounted per section (key) so each one loads fresh instead of showing a previous
            section's stale state. `onClose` lets a section dismiss the panel — the launch sections
            use it before navigating; embedded ones ignore it. */}
        {ActiveComponent ? <ActiveComponent key={active.id} onClose={onClose} /> : null}
      </DialogContent>

      <DialogActions>
        <Button onClick={onClose}>Close</Button>
      </DialogActions>
    </Dialog>
  );
};

export default AdminPanel;
