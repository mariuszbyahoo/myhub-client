import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Box, Typography, TextField, Button, Alert, CircularProgress, Divider, Chip, IconButton,
} from "@mui/material";
import adminApi from "../adminApi";

// Admin panel -> "Collections": create a collection (course), assign/unassign videos, and set its
// one-time price. A collection is a purchasable target exactly like a video — the server reuses the
// one-time ContentPrice + entitlement path, so pricing here behaves like pricing a video via the editor.
// Master (create + list) on top; selecting a collection opens the detail editor below.

// grosze <-> zł. Prices are stored/POSTed in the currency's MINOR unit (grosze), same as videos.
const toZl = (minor) => (minor == null ? "" : (minor / 100).toFixed(2));
const priceLabel = (c) =>
  c.hasOneTimePrice && c.oneTimePrice
    ? `${toZl(c.oneTimePrice.amount)} ${(c.oneTimePrice.currency || "pln").toUpperCase()}`
    : null;

const CollectionsSection = () => {
  const [collections, setCollections] = useState(null); // null = loading
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);

  const [newName, setNewName] = useState("");
  const [newDesc, setNewDesc] = useState("");
  const [creating, setCreating] = useState(false);

  const [selectedId, setSelectedId] = useState(null);

  const loadCollections = useCallback(async () => {
    try {
      const list = await adminApi.getCollections();
      setCollections(Array.isArray(list) ? list : []);
    } catch (err) {
      setCollections([]);
      setError(err.message);
    }
  }, []);

  useEffect(() => { loadCollections(); }, [loadCollections]);

  const create = async () => {
    const name = newName.trim();
    if (!name) return;
    setCreating(true);
    setError(null);
    setNotice(null);
    try {
      const created = await adminApi.createCollection(name, newDesc.trim());
      setNewName("");
      setNewDesc("");
      setNotice(`Created "${name}".`);
      await loadCollections();
      if (created?.id) setSelectedId(created.id);
    } catch (err) {
      setError(err.message);
    } finally {
      setCreating(false);
    }
  };

  if (collections === null) return <CircularProgress size={24} />;

  return (
    <Box>
      <Typography variant="subtitle1" sx={{ fontWeight: 700, mb: 1 }}>New collection</Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
        A collection groups videos sold together as one course. Create it, add videos, then set a
        single one-time price customers pay to unlock the whole course forever.
      </Typography>
      <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap", mb: 1 }}>
        <TextField
          size="small" label="Name" value={newName}
          onChange={(e) => setNewName(e.target.value)}
          sx={{ flex: "1 1 200px" }}
        />
        <TextField
          size="small" label="Description (optional)" value={newDesc}
          onChange={(e) => setNewDesc(e.target.value)}
          sx={{ flex: "2 1 260px" }}
        />
        <Button variant="contained" onClick={create} disabled={creating || !newName.trim()}>
          Create
        </Button>
      </Box>

      <Divider sx={{ my: 2 }} />

      <Typography variant="subtitle1" sx={{ fontWeight: 700, mb: 1 }}>Collections</Typography>
      {collections.length === 0 ? (
        <Typography variant="body2" color="text.secondary">No collections yet.</Typography>
      ) : (
        <Box sx={{ display: "flex", flexDirection: "column", gap: 1 }}>
          {collections.map((c) => {
            const price = priceLabel(c);
            const active = c.id === selectedId;
            return (
              <Box
                key={c.id}
                onClick={() => setSelectedId(active ? null : c.id)}
                sx={{
                  cursor: "pointer", p: 1.25, borderRadius: 1,
                  border: "1px solid",
                  borderColor: active ? "primary.main" : "divider",
                  bgcolor: active ? "action.selected" : "transparent",
                  display: "flex", alignItems: "center", gap: 1, flexWrap: "wrap",
                }}
              >
                <Typography sx={{ fontWeight: 600, flex: "1 1 auto" }}>{c.name}</Typography>
                <Chip size="small" label={`${c.videoCount} video${c.videoCount === 1 ? "" : "s"}`} />
                {price
                  ? <Chip size="small" color="primary" label={price} />
                  : <Chip size="small" variant="outlined" label="No price" />}
              </Box>
            );
          })}
        </Box>
      )}

      {notice && <Alert severity="success" sx={{ mt: 2 }}>{notice}</Alert>}
      {error && <Alert severity="error" sx={{ mt: 2 }}>{error}</Alert>}

      {selectedId && (
        <CollectionEditor
          key={selectedId}
          collectionId={selectedId}
          onChanged={loadCollections}
          onDeleted={() => { setSelectedId(null); loadCollections(); }}
          onError={setError}
          onNotice={setNotice}
        />
      )}
    </Box>
  );
};

// Detail editor for one collection: rename, price (set/remove), and video assignment.
const CollectionEditor = ({ collectionId, onChanged, onDeleted, onError, onNotice }) => {
  const [detail, setDetail] = useState(null); // null = loading
  const [allVideos, setAllVideos] = useState([]);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [priceZl, setPriceZl] = useState("");
  const [busy, setBusy] = useState(false);
  const [assignId, setAssignId] = useState("");

  const reload = useCallback(async () => {
    const [d, videos] = await Promise.all([
      adminApi.getCollection(collectionId),
      adminApi.getVideos().catch(() => []),
    ]);
    setDetail(d);
    setAllVideos(Array.isArray(videos) ? videos : []);
    setName(d?.name || "");
    setDescription(d?.description || "");
    setPriceZl(d?.oneTimePrice ? toZl(d.oneTimePrice.amount) : "");
  }, [collectionId]);

  useEffect(() => { reload().catch((e) => onError(e.message)); }, [reload, onError]);

  const guard = async (fn, okMsg) => {
    setBusy(true);
    onError(null);
    onNotice(null);
    try {
      await fn();
      if (okMsg) onNotice(okMsg);
      await reload();
      await onChanged();
    } catch (err) {
      onError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const assignedIds = useMemo(
    () => new Set((detail?.videos || []).map((v) => String(v.id))),
    [detail]
  );
  const assignable = useMemo(
    () => allVideos.filter((v) => !assignedIds.has(String(v.id))),
    [allVideos, assignedIds]
  );

  if (detail === null) return <Box sx={{ mt: 2 }}><CircularProgress size={20} /></Box>;

  const savePrice = () => {
    const zl = parseFloat(String(priceZl).replace(",", "."));
    if (!(zl > 0)) { onError("Enter a price greater than 0."); return; }
    const minor = Math.round(zl * 100);
    guard(() => adminApi.setCollectionPrice(collectionId, minor, "pln"), "Price saved.");
  };

  return (
    <Box sx={{ mt: 2, p: 2, border: "1px solid", borderColor: "primary.main", borderRadius: 1 }}>
      <Typography variant="subtitle1" sx={{ fontWeight: 700, mb: 1 }}>
        Edit collection
      </Typography>

      {/* Rename */}
      <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap", mb: 1 }}>
        <TextField size="small" label="Name" value={name}
          onChange={(e) => setName(e.target.value)} sx={{ flex: "1 1 200px" }} />
        <TextField size="small" label="Description" value={description}
          onChange={(e) => setDescription(e.target.value)} sx={{ flex: "2 1 260px" }} />
        <Button variant="outlined" disabled={busy || !name.trim()}
          onClick={() => guard(() => adminApi.renameCollection(collectionId, name.trim(), description.trim()), "Saved.")}>
          Save
        </Button>
      </Box>

      <Divider sx={{ my: 2 }} />

      {/* Price */}
      <Typography variant="subtitle2" sx={{ fontWeight: 700, mb: 0.5 }}>One-time price</Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
        The whole-course price (in zł). Requires payments to be configured. Buyers get lifetime access
        to every video in the collection.
      </Typography>
      <Box sx={{ display: "flex", gap: 1, alignItems: "center", flexWrap: "wrap" }}>
        <TextField size="small" label="Price (zł)" value={priceZl}
          onChange={(e) => setPriceZl(e.target.value)} sx={{ width: 140 }}
          inputProps={{ inputMode: "decimal" }} />
        <Button variant="contained" disabled={busy} onClick={savePrice}>
          {detail.hasOneTimePrice ? "Update price" : "Set price"}
        </Button>
        {detail.hasOneTimePrice && (
          <Button variant="outlined" color="warning" disabled={busy}
            onClick={() => guard(() => adminApi.removeCollectionPrice(collectionId), "Price removed.")}>
            Remove price
          </Button>
        )}
      </Box>

      <Divider sx={{ my: 2 }} />

      {/* Videos */}
      <Typography variant="subtitle2" sx={{ fontWeight: 700, mb: 0.5 }}>Videos in this collection</Typography>
      {detail.videos.length === 0 ? (
        <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>No videos yet.</Typography>
      ) : (
        <Box sx={{ display: "flex", flexDirection: "column", gap: 0.5, mb: 1 }}>
          {detail.videos.map((v) => (
            <Box key={v.id} sx={{ display: "flex", alignItems: "center", gap: 1 }}>
              <Typography sx={{ flex: "1 1 auto" }}>{v.name}</Typography>
              <IconButton size="small" color="warning" disabled={busy} aria-label="Remove"
                onClick={() => guard(() => adminApi.unassignVideoFromCollection(collectionId, v.id), "Video removed.")}>
                ✕
              </IconButton>
            </Box>
          ))}
        </Box>
      )}

      <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap", alignItems: "center" }}>
        <TextField
          select size="small" label="Add a video" value={assignId}
          onChange={(e) => setAssignId(e.target.value)}
          SelectProps={{ native: true }} InputLabelProps={{ shrink: true }}
          sx={{ flex: "1 1 220px" }}
          disabled={busy || assignable.length === 0}
          helperText={assignable.length === 0 ? "No unassigned videos left" : null}
        >
          <option value="">Select a video…</option>
          {assignable.map((v) => (
            <option key={v.id} value={v.id}>{v.title}</option>
          ))}
        </TextField>
        <Button variant="outlined" disabled={busy || !assignId}
          onClick={() => guard(async () => {
            await adminApi.assignVideoToCollection(collectionId, assignId);
            setAssignId("");
          }, "Video added.")}>
          Add
        </Button>
      </Box>

      <Divider sx={{ my: 2 }} />

      <Button variant="outlined" color="error" disabled={busy}
        onClick={async () => {
          // Deletes the (now-gone) collection, so DON'T reload its detail — hand control back to the
          // parent, which drops the selection and refreshes the list.
          setBusy(true);
          onError(null);
          onNotice(null);
          try {
            await adminApi.deleteCollection(collectionId);
            onNotice("Collection deleted.");
            onDeleted();
          } catch (err) {
            onError(err.message);
            setBusy(false);
          }
        }}>
        Delete collection
      </Button>
    </Box>
  );
};

export default CollectionsSection;
