import { useCallback, useEffect, useState } from "react";
import {
  Alert, Box, Button, CircularProgress, Divider, Stack, TextField, ToggleButton,
  ToggleButtonGroup, Typography,
} from "@mui/material";
import adminApi from "../adminApi";
import MhToast from "../../Helpers/MhToast";
import {
  SUPPORTED_LANGUAGES, languageLabel, normalizeLanguage, resolveLanguage, useCurrentLanguage,
} from "../../Helpers/language";
import {
  ANNOUNCEMENT_AUDIENCE,
  ANNOUNCEMENT_KIND,
  ANNOUNCEMENT_SEVERITY,
  ANNOUNCEMENT_SOURCE,
  ANNOUNCEMENT_TEXT_FIELDS,
  blankLocalizedText,
  formatInstantLocal,
  inputValueToUtcIso,
  localizedDraft,
  missingTranslations,
  normalizeAdminAnnouncements,
  resolveLocalizedText,
  utcIsoToInputValue,
} from "../../Announcements/announcements";

// ─────────────────────────────────────────────────────────────────────────────────────────────────
// Admin panel -> "MyHub news": CRUD over /api/admin/announcements.
//
// TWO WRITERS, ONE TABLE. Release notes arrive from the startup seeder (a .changes/*.md file shipped in
// the image, Source=Seeded); maintenance warnings are authored here, days before the image they warn
// about even exists. Both land in the same list.
//
// EVERY DATETIME ON THIS SCREEN IS UTC, and every one of them says so on its label. That is not
// pedantry: these rows are scheduled against deploy windows which are themselves planned in UTC, and an
// <input type="datetime-local"> carries no zone of its own — so unless the panel pins the text to UTC
// explicitly, the value silently means "whatever zone the admin's laptop is in". The reader side does
// the opposite conversion (see AnnouncementCard): the admin writes one UTC window, every viewer reads it
// in their own zone. A local-time preview sits under each field so the author can sanity-check what they
// typed without doing the arithmetic themselves.
//
// SEEDED ROWS are fully editable and deletable — Source is provenance, not a permission. The ONE thing
// frozen is the Slug, because it is the key AnnouncementSeedLog recorded; renaming it would make the
// next container restart insert the announcement a second time under the old slug. The server enforces
// this (409 slug-immutable); the read-only field here just stops the admin discovering it the hard way.
// ─────────────────────────────────────────────────────────────────────────────────────────────────

// EVERY LANGUAGE, EVERY TIME (KAN-94/KAN-95). Title and Body are authored per language and the server
// refuses a partial write outright — there is no "save the English now, translate later" path, by the
// signed-off decision in design-bilingual-pages §8.1. So the PL|EN toggle below is SCOPED TO THIS FORM:
// it chooses which translation the two text boxes are bound to, and it deliberately does NOT call
// i18n.changeLanguage — re-skinning the whole admin panel because someone wanted to type a Polish title
// would be a surprising side effect, and the draft holds both languages at once anyway.
//
// Save is disabled until every box is filled, which mirrors the server rule rather than discovering it
// on a round trip. The server refusal is still handled (a second admin can add a language between two
// page loads), and it arrives NAMING the empty (field, language) pairs, so it renders next to the box
// rather than as one generic line above a four-box form.

/** The server's refusal for a write that left a configured language empty (AnnouncementTranslationPolicy). */
export const ANNOUNCEMENT_TRANSLATION_INCOMPLETE = "announcement-translation-incomplete";

/** The controller's `{ code }` refusals, mapped to something an instance owner can act on. */
export const ANNOUNCEMENT_SAVE_ERRORS = Object.freeze({
  "body-required": "Nothing was sent — please re-enter the announcement.",
  "title-required": "Give the announcement a title.",
  "title-too-long": "That title is too long (200 characters maximum).",
  "body-markdown-required": "Write a body for the announcement.",
  "expires-before-publish": "The expiry is before the publish time — check the UTC values.",
  "window-ends-before-it-starts": "The maintenance window ends before it starts — check the UTC values.",
  "slug-taken": "Another announcement already uses that slug.",
  "slug-immutable": "This announcement came from a shipped release note — its slug cannot be changed.",
  // The fallback for the incomplete-translation refusal, used ONLY when the server sent that code with
  // no usable `missing` list (an API older or newer than this panel). The normal path is the per-field
  // rendering below, which says which box; this one at least says which rule.
  [ANNOUNCEMENT_TRANSLATION_INCOMPLETE]: "Every language has to be filled in before this can be saved.",
});

/** Turn a failed write into copy. Falls back to the server's own message, then to a generic line. */
export function announcementSaveErrorMessage(err) {
  return ANNOUNCEMENT_SAVE_ERRORS[err?.code] || err?.message || "Could not save the announcement.";
}

/** The two per-language boxes, named as an admin would say them rather than as the wire spells them. */
const FIELD_LABELS = Object.freeze({ title: "title", bodyMarkdown: "body" });

/** One (field, language) pair as a phrase: "Polish title", "English body". */
export const translationPairLabel = (pair) =>
  `${languageLabel(pair?.language)} ${FIELD_LABELS[pair?.field] || pair?.field || ""}`.trim();

/** What goes under the one box that is empty, in the language currently shown. */
export const missingTranslationMessage = (field, language) =>
  `The ${translationPairLabel({ field, language })} is still empty.`;

/** Every empty pair on one line, so nobody has to flip the toggle to discover what is missing. */
export const translationSummaryMessage = (pairs) =>
  `Both languages are required. Still empty: ${pairs.map(translationPairLabel).join(", ")}.`;

/**
 * The (field, language) pairs a 400 named, or an EMPTY list for any other failure.
 *
 * Reads `err.body.missing` — the IncompleteTranslationError payload adminApi now carries through
 * verbatim. Pairs are filtered against the fields and language shapes this panel actually renders, so a
 * server that grows a third text field cannot put an error next to a box that does not exist here.
 */
export function incompleteTranslations(err) {
  if (err?.code !== ANNOUNCEMENT_TRANSLATION_INCOMPLETE) return [];
  return (Array.isArray(err?.body?.missing) ? err.body.missing : [])
    .map((pair) => ({ field: pair?.field, language: normalizeLanguage(pair?.language) }))
    .filter((pair) => ANNOUNCEMENT_TEXT_FIELDS.includes(pair.field) && pair.language !== "");
}

/** Is this exact box among the empty pairs? */
const isMissing = (pairs, field, language) =>
  pairs.some((pair) => pair.field === field && pair.language === language);

const KIND_OPTIONS = [
  { value: ANNOUNCEMENT_KIND.Release, label: "Release — what changed in the product" },
  { value: ANNOUNCEMENT_KIND.Maintenance, label: "Maintenance — a planned window" },
];

const SEVERITY_OPTIONS = [
  { value: ANNOUNCEMENT_SEVERITY.Info, label: "Info — neutral" },
  { value: ANNOUNCEMENT_SEVERITY.Warning, label: "Warning — needs planning around" },
];

const AUDIENCE_OPTIONS = [
  { value: ANNOUNCEMENT_AUDIENCE.AdminOnly, label: "Admin only — the instance owner" },
  { value: ANNOUNCEMENT_AUDIENCE.Subscribers, label: "Paying customers" },
  { value: ANNOUNCEMENT_AUDIENCE.Everyone, label: "Everyone signed in" },
];

/** A blank create form. AdminOnly + Info are the narrow/quiet defaults the backend also defaults to. */
const emptyDraft = () => ({
  id: null,
  source: ANNOUNCEMENT_SOURCE.Admin,
  slug: "",
  kind: ANNOUNCEMENT_KIND.Release,
  // One blank box PER LANGUAGE from the start, so the form is visibly "two of these to fill in" rather
  // than a single field that turns out to have been half a requirement.
  title: blankLocalizedText(),
  bodyMarkdown: blankLocalizedText(),
  publishFromUtc: "",
  expiresUtc: "",
  windowStartUtc: "",
  windowEndUtc: "",
  audience: ANNOUNCEMENT_AUDIENCE.AdminOnly,
  severity: ANNOUNCEMENT_SEVERITY.Info,
});

/**
 * A row from the API -> the form's shape (datetimes as UTC "YYYY-MM-DDTHH:mm").
 *
 * The two text fields are WIDENED to cover every language this SPA publishes, so a row authored before
 * a language existed opens with an empty box for it rather than with that language simply absent — the
 * admin cannot fill in a field they cannot see, and the server would refuse the save either way.
 */
export function draftFromAnnouncement(a) {
  return {
    id: a.id,
    source: a.source,
    slug: a.slug || "",
    kind: a.kind,
    title: localizedDraft(a.title),
    bodyMarkdown: localizedDraft(a.bodyMarkdown),
    publishFromUtc: utcIsoToInputValue(a.publishFromUtc),
    expiresUtc: utcIsoToInputValue(a.expiresUtc),
    windowStartUtc: utcIsoToInputValue(a.windowStartUtc),
    windowEndUtc: utcIsoToInputValue(a.windowEndUtc),
    audience: a.audience,
    severity: a.severity,
  };
}

/**
 * The form -> the UpsertAnnouncementRequest body. Blank datetimes become null ("unset"), and the enums
 * go out as NAMES. Kept pure so the wire shape is testable without rendering the panel — this is the
 * exact place KAN-43's dead toggle was born, one layer down.
 *
 * Title and BodyMarkdown go out as the WHOLE per-language map, NOT pruned to the non-empty languages.
 * Pruning would turn "the admin left Polish blank" into "the admin never had a Polish box", and the
 * server answers those two differently: the first is announcement-translation-incomplete naming the
 * pair, the second is the blunt title-required. Sending what the form holds keeps the refusal specific
 * enough to render next to a box. (The server drops the blanks itself before storing them.)
 */
export function requestFromDraft(draft) {
  return {
    slug: draft.slug?.trim() ? draft.slug.trim() : null,
    kind: draft.kind,
    title: localizedDraft(draft.title),
    bodyMarkdown: localizedDraft(draft.bodyMarkdown),
    publishFromUtc: inputValueToUtcIso(draft.publishFromUtc),
    expiresUtc: inputValueToUtcIso(draft.expiresUtc),
    windowStartUtc: inputValueToUtcIso(draft.windowStartUtc),
    windowEndUtc: inputValueToUtcIso(draft.windowEndUtc),
    audience: draft.audience,
    severity: draft.severity,
  };
}

/** "…and here is what that UTC value means where you are." Null when the field is blank. */
const localPreview = (inputValue) => {
  const local = formatInstantLocal(inputValueToUtcIso(inputValue));
  return local ? `= ${local} your time` : null;
};

const AnnouncementsSection = () => {
  const [rows, setRows] = useState(null);
  const [loadError, setLoadError] = useState(null);
  const [draft, setDraft] = useState(null); // null = list view, otherwise the create/edit form
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState(null);
  const [toast, setToast] = useState(null);
  // The panel's own language, used ONLY to pick which translation the LIST shows in its one-line
  // summaries. The editor has its own, below, which is a different question.
  const appLanguage = useCurrentLanguage();
  // Which translation the two text boxes are bound to. Form-scoped state, never i18n.changeLanguage —
  // see the header note. It opens on whatever language the admin is already reading the app in.
  const [editorLanguage, setEditorLanguage] = useState(() => resolveLanguage(appLanguage));
  // The (field, language) pairs the SERVER named on the last refusal, as opposed to the ones this form
  // can already see are empty. Kept apart because they render differently: the server's are a failure
  // that has happened, the local ones are a button that is not enabled yet.
  const [serverMissing, setServerMissing] = useState([]);

  const load = useCallback(async () => {
    try {
      setLoadError(null);
      setRows(normalizeAdminAnnouncements(await adminApi.getAnnouncements()));
    } catch (err) {
      setLoadError(err.message);
      setRows([]);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  /** Open the form, and start it on the language the admin is reading the panel in. */
  const openDraft = (next) => {
    setDraft(next);
    setEditorLanguage(resolveLanguage(appLanguage));
    setFormError(null);
    setServerMissing([]);
  };

  const closeDraft = () => {
    setDraft(null);
    setFormError(null);
    setServerMissing([]);
  };

  const isSeeded = draft?.source === ANNOUNCEMENT_SOURCE.Seeded;
  const set = (patch) => {
    setDraft((d) => ({ ...d, ...patch }));
    setFormError(null);
    setServerMissing([]);
  };

  /**
   * Write one language of one text field. The OTHER languages are carried forward untouched, which is
   * what makes flipping the toggle mid-edit non-destructive: the draft holds every translation at once
   * and the toggle only decides which one is on screen. Uses the functional form so two edits in the
   * same tick cannot drop one another's language.
   */
  const setLocalized = (field, text) => {
    setDraft((d) => ({ ...d, [field]: { ...d[field], [editorLanguage]: text } }));
    setFormError(null);
    setServerMissing([]);
  };

  const save = async () => {
    setSaving(true);
    setFormError(null);
    setServerMissing([]);
    try {
      const body = requestFromDraft(draft);
      if (draft.id) await adminApi.updateAnnouncement(draft.id, body);
      else await adminApi.createAnnouncement(body);
      setDraft(null);
      setToast({ variant: "success", message: draft.id ? "Announcement updated." : "Announcement created." });
      await load();
    } catch (err) {
      // A translation refusal is rendered per field; everything else keeps the single-line treatment.
      const missing = incompleteTranslations(err);
      setServerMissing(missing);
      setFormError(missing.length ? translationSummaryMessage(missing) : announcementSaveErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  /** A row's headline in the panel's own language — the list is summaries, not the editor. */
  const rowTitle = (row) => resolveLocalizedText(row?.title, appLanguage);

  const remove = async (row) => {
    // eslint-disable-next-line no-alert
    if (!window.confirm(`Delete "${rowTitle(row)}"? This cannot be undone.`)) return;
    try {
      await adminApi.deleteAnnouncement(row.id);
      // A deleted SEEDED row stays deleted across restarts — the seed log remembers the slug
      // independently of whether the row exists, which is what stops the seeder resurrecting it.
      setToast({ variant: "success", message: "Announcement deleted." });
      await load();
    } catch (err) {
      setToast({ variant: "error", message: err.message || "Could not delete the announcement." });
    }
  };

  if (rows === null) return <CircularProgress size={24} />;

  // ── the create/edit form ────────────────────────────────────────────────────────────────────────
  if (draft) {
    const utcField = (label, key, help) => (
      <TextField
        fullWidth
        size="small"
        type="datetime-local"
        label={`${label} (UTC)`}
        value={draft[key]}
        onChange={(e) => set({ [key]: e.target.value })}
        disabled={saving}
        InputLabelProps={{ shrink: true }}
        helperText={localPreview(draft[key]) || help}
        sx={{ mb: 2 }}
      />
    );

    // What is still empty, right now, across BOTH languages — not just the one on screen. This is what
    // disables Save, and it is also the only way the admin can tell that the other tab needs work.
    const stillEmpty = missingTranslations(draft);

    /** One per-language text box. `field` is the wire name; the value shown is `editorLanguage`'s. */
    const localizedField = (field, label, props = {}) => {
      const failed = isMissing(serverMissing, field, editorLanguage);
      return (
        <TextField
          {...props}
          fullWidth
          size="small"
          label={`${label} (${languageLabel(editorLanguage)})`}
          value={draft[field]?.[editorLanguage] ?? ""}
          onChange={(e) => setLocalized(field, e.target.value)}
          disabled={saving}
          InputLabelProps={{ shrink: true }}
          error={failed}
          helperText={failed ? missingTranslationMessage(field, editorLanguage) : props.helperText}
          inputProps={{ "data-testid": `announcement-${field}-${editorLanguage}` }}
          sx={{ mb: 2 }}
        />
      );
    };

    return (
      <Box>
        <Typography variant="subtitle1" sx={{ fontWeight: 700, mb: 2 }}>
          {draft.id ? "Edit announcement" : "New announcement"}
        </Typography>

        {/* Scoped to this form — it swaps which translation the two boxes below show, and nothing else.
            Unsaved text in the other language is held in the draft, not in the input, so flipping back
            and forth cannot lose it. */}
        <ToggleButtonGroup
          exclusive
          size="small"
          value={editorLanguage}
          onChange={(e, next) => next && setEditorLanguage(next)}
          disabled={saving}
          aria-label="Announcement language"
          sx={{ mb: 2 }}
        >
          {SUPPORTED_LANGUAGES.map((code) => (
            <ToggleButton key={code} value={code} aria-label={languageLabel(code)}>
              {code.toUpperCase()}
            </ToggleButton>
          ))}
        </ToggleButtonGroup>

        {localizedField("title", "Title")}

        {localizedField("bodyMarkdown", "Body (Markdown)", {
          multiline: true,
          minRows: 6,
          helperText:
            "Headings, lists, **bold**, `code` and [links](https://…). Raw HTML is not rendered.",
        })}

        {/* Not an error — nothing has failed yet. It is the explanation for the disabled Save button,
            and it names the language so the admin does not have to flip the toggle to go looking. */}
        {stillEmpty.length > 0 && !serverMissing.length && (
          <Alert severity="info" sx={{ mb: 2 }} data-testid="announcement-translation-todo">
            {translationSummaryMessage(stillEmpty)}
          </Alert>
        )}

        <TextField
          fullWidth size="small" label="Slug" value={draft.slug}
          onChange={(e) => set({ slug: e.target.value })}
          // Frozen on a seeded row: it is the seeder's idempotency key. Editable (and optional) on an
          // admin-authored one, which needs no such key at all.
          disabled={saving || isSeeded}
          InputProps={{ readOnly: isSeeded }}
          InputLabelProps={{ shrink: true }}
          helperText={
            isSeeded
              ? "Fixed — this row came from a shipped release note, and its slug is what stops the next restart re-adding it."
              : "Optional. A stable key; leave blank for a one-off notice."
          }
          sx={{ mb: 2 }}
        />

        <Stack direction={{ xs: "column", sm: "row" }} spacing={2} sx={{ mb: 2 }}>
          <TextField
            select fullWidth size="small" label="Kind" value={draft.kind}
            onChange={(e) => set({ kind: e.target.value })}
            disabled={saving} SelectProps={{ native: true }} InputLabelProps={{ shrink: true }}
          >
            {KIND_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </TextField>
          <TextField
            select fullWidth size="small" label="Severity" value={draft.severity}
            onChange={(e) => set({ severity: e.target.value })}
            disabled={saving} SelectProps={{ native: true }} InputLabelProps={{ shrink: true }}
          >
            {SEVERITY_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </TextField>
          <TextField
            select fullWidth size="small" label="Audience" value={draft.audience}
            onChange={(e) => set({ audience: e.target.value })}
            disabled={saving} SelectProps={{ native: true }} InputLabelProps={{ shrink: true }}
          >
            {AUDIENCE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </TextField>
        </Stack>

        {utcField("Publish from", "publishFromUtc", "Blank = publish immediately.")}
        {utcField("Expires", "expiresUtc", "Blank = never expires.")}

        {/* Only meaningful for a maintenance notice — the reader side renders these two, converted to
            the viewer's own timezone, and shows nothing for a Release row. */}
        {draft.kind === ANNOUNCEMENT_KIND.Maintenance && (
          <>
            {utcField("Window start", "windowStartUtc", "When the work begins.")}
            {utcField("Window end", "windowEndUtc", "When service is expected back.")}
          </>
        )}

        {formError && <Alert severity="error" sx={{ mb: 2 }}>{formError}</Alert>}

        <Stack direction="row" spacing={1}>
          {/* Blocked until every language of both fields has text — the same rule the server enforces
              (AnnouncementTranslationPolicy), applied here so the admin is not told about it by a 400. */}
          <Button variant="contained" onClick={save} disabled={saving || stillEmpty.length > 0}>
            {saving ? "Saving…" : "Save"}
          </Button>
          <Button variant="outlined" onClick={closeDraft} disabled={saving}>
            Cancel
          </Button>
        </Stack>
      </Box>
    );
  }

  // ── the list ────────────────────────────────────────────────────────────────────────────────────
  return (
    <Box>
      <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1 }}>
        <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>MyHub news</Typography>
        <Button variant="contained" onClick={() => openDraft(emptyDraft())}>New announcement</Button>
      </Stack>

      <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
        Notices shown to signed-in users in a popup. Release notes arrive automatically with each new
        build; maintenance warnings are written here, usually a few days ahead. All times are UTC.
      </Typography>

      {loadError && <Alert severity="error" sx={{ mb: 2 }}>{loadError}</Alert>}

      {rows.length === 0 && !loadError && (
        <Typography variant="body2" color="text.secondary">No announcements yet.</Typography>
      )}

      {rows.map((row, index) => (
        <Box key={row.id}>
          {index > 0 && <Divider sx={{ my: 1.5 }} />}
          <Stack direction={{ xs: "column", sm: "row" }} justifyContent="space-between" alignItems={{ sm: "center" }} spacing={1}>
            <Box sx={{ minWidth: 0 }}>
              <Typography sx={{ fontWeight: 600 }}>{rowTitle(row)}</Typography>
              <Typography variant="body2" color="text.secondary">
                {row.kind} · {row.severity} · {row.audience}
                {row.source === ANNOUNCEMENT_SOURCE.Seeded ? " · seeded" : ""}
                {row.slug ? ` · ${row.slug}` : ""}
              </Typography>
              <Typography variant="body2" color="text.secondary">
                Published {formatInstantLocal(row.publishFromUtc) || "—"}
                {row.expiresUtc ? ` · expires ${formatInstantLocal(row.expiresUtc)}` : " · never expires"}
              </Typography>
            </Box>
            <Stack direction="row" spacing={1} sx={{ flexShrink: 0 }}>
              <Button size="small" variant="outlined" onClick={() => openDraft(draftFromAnnouncement(row))}>
                Edit
              </Button>
              <Button size="small" color="error" onClick={() => remove(row)}>Delete</Button>
            </Stack>
          </Stack>
        </Box>
      ))}

      <MhToast
        open={!!toast}
        message={toast?.message}
        variant={toast?.variant}
        onClose={() => setToast(null)}
      />
    </Box>
  );
};

export default AnnouncementsSection;
