import { authFetch } from "../Account/authSession";
import runtimeConfig from "../../runtimeConfig";
// Shared fetch helpers for the admin panel. Admin endpoints are cookie-authenticated (the stac JWT
// rides in a cookie), so every call is credentials:include. Kept in one place so a section component
// never hand-rolls a URL or forgets the credentials flag.
const API = `https://${runtimeConfig.apiAddress}`;

async function request(path, options = {}) {
  const res = await authFetch(`${API}${path}`, { credentials: "include", ...options });
  if (!res.ok) {
    // Surface the server's message when it sent one — admin errors are actionable, not generic.
    let detail = "";
    let code = null;
    let body = null;
    try {
      body = await res.json();
      detail = body?.error || body?.title || "";
      // Machine-readable failure code (`{"code":"key-rejected"}`). Kept OFF the message on purpose:
      // a raw slug is not admin-readable, so callers that know the codes map them to real copy and
      // everyone else still gets the generic text.
      code = typeof body?.code === "string" ? body.code : null;
    } catch {
      /* non-JSON body — fall through to the status text */
    }
    const err = new Error(detail || `Request failed (${res.status})`);
    err.status = res.status;
    err.code = code;
    // The PARSED refusal body, for the minority of codes that carry more than a code. Generic on
    // purpose: `announcement-translation-incomplete` needs its `missing: [{field, language}]` array to
    // say WHICH box is empty, and teaching this shared helper about that one shape — or, worse, adding
    // a bespoke `err.missing` per feature — is how a fetch wrapper turns into a switch statement. The
    // caller that knows the code knows what travels with it; everyone else keeps ignoring this.
    err.body = body && typeof body === "object" ? body : null;
    throw err;
  }
  return res.status === 204 ? null : res.json().catch(() => null);
}

// Page size for the video listing. The films endpoint paginates, so we loop on hasMore rather than
// trusting one page — a picker that silently omits videos is worse than a slow one. PAGE_CAP is a
// runaway guard only.
const VIDEO_PAGE_SIZE = 100;
const PAGE_CAP = 50;

export const adminApi = {
  getCommentsSettings: () => request("/api/comments/settings"),

  /**
   * Every video, as { id, title }, for the per-video picker. Uses the SAME listing the library and
   * player already use (/blobs/films). Paginates to exhaustion so no video is missing.
   *
   * Caveat inherited from that endpoint: it anti-joins AboutPromoVideos, so /about promo films are
   * not listed anywhere by it — they won't appear here either. Changing that is a backend decision.
   */
  getVideos: async () => {
    const out = [];
    for (let page = 1; page <= PAGE_CAP; page++) {
      const data = await request(
        `/blobs/films?search=&pageNumber=${page}&pageSize=${VIDEO_PAGE_SIZE}`
      );
      const films = Array.isArray(data?.films) ? data.films : [];
      out.push(...films.map((f) => ({ id: f.id, title: f.name })));
      if (!data?.hasMore || films.length === 0) break;
    }
    return out;
  },

  /** A single video's metadata — the only place commentsEnabled is exposed (the tile DTO omits it). */
  getVideoMeta: (videoId) => request(`/blobs/getMetadata?Id=${encodeURIComponent(videoId)}`),
  setCommentsEnabled: (enabled) =>
    request("/api/comments/settings", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ enabled }),
    }),
  setVideoCommentsEnabled: (videoId, enabled) =>
    request(`/api/comments/video/${encodeURIComponent(videoId)}/enabled`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ enabled }),
    }),
  /** Live moderation health for the admin badge — server-probed, never inferred client-side. */
  getModerationStatus: () => request("/api/admin/moderation/status"),

  // ── BYO OpenAI key (KAN-38/39) ─────────────────────────────────────────────────────────────────
  // WRITE-ONLY by design. There is no getter and there never will be: the server does not return the
  // key, a prefix, a suffix, a length or a hash. Anything the panel shows about it comes from
  // getModerationStatus() instead. Do not add a read here, do not cache the value, do not log it.
  //
  // The server probes the candidate key against OpenAI BEFORE storing it, so a save can fail with
  // 400 api-key-required, 400 key-rejected (bad credential — not stored) or 503 provider-unreachable
  // (could not verify — also not stored). Those arrive as err.code; see KEY_SAVE_ERRORS.
  setModerationApiKey: (apiKey) =>
    request("/api/admin/moderation/api-key", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ apiKey }),
    }),
  /** Clears the stored key; idempotent. The instance falls back to its OPENAI_API_KEY env value. */
  removeModerationApiKey: () =>
    request("/api/admin/moderation/api-key", { method: "DELETE" }),

  getReports: () => request("/api/comments/reports"),
  dismissReports: (commentId) =>
    request(`/api/comments/reports/${encodeURIComponent(commentId)}/dismiss`, { method: "POST" }),
  deleteComment: (commentId) =>
    request(`/api/comments/${encodeURIComponent(commentId)}`, { method: "DELETE" }),

  // ── Collections (courses) ──────────────────────────────────────────────────────────────────────
  // A collection is a purchasable target exactly like a video (ContentTargetType.Collection). Reads
  // are anonymous server-side; mutations are admin-gated (JwtBearer + AdminPolicy) — the cookie stac
  // carries the admin role, so credentials:include (baked into request()) is all that's needed.
  getCollections: () => request("/Collections"),
  getCollection: (id) => request(`/Collections/${encodeURIComponent(id)}`),
  createCollection: (name, description) =>
    request("/Collections", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, description }),
    }),
  renameCollection: (id, name, description) =>
    request(`/Collections/${encodeURIComponent(id)}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, description }),
    }),
  deleteCollection: (id) =>
    request(`/Collections/${encodeURIComponent(id)}`, { method: "DELETE" }),
  assignVideoToCollection: (id, videoId) =>
    request(`/Collections/${encodeURIComponent(id)}/videos/${encodeURIComponent(videoId)}`, { method: "POST" }),
  unassignVideoFromCollection: (id, videoId) =>
    request(`/Collections/${encodeURIComponent(id)}/videos/${encodeURIComponent(videoId)}`, { method: "DELETE" }),
  // Amount is in the currency's MINOR unit (grosze), mirroring the video one-time price.
  setCollectionPrice: (id, amount, currency) =>
    request(`/Collections/${encodeURIComponent(id)}/price`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ amount, currency }),
    }),
  removeCollectionPrice: (id) =>
    request(`/Collections/${encodeURIComponent(id)}/price`, { method: "DELETE" }),

  // ── Instance settings (MyHubSettings singleton) ────────────────────────────────────────────────
  // GET /Settings returns the WHOLE typed settings model and PUT /Settings REPLACES it — there is no
  // patch endpoint. So a caller must read-modify-write the full model; sending only the fields it
  // cares about would reset every other setting to its default. updateSettings takes the complete
  // model for exactly that reason.
  getSettings: () => request("/Settings"),
  updateSettings: (model) =>
    request("/Settings", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(model),
    }),

  // ── Announcements / "MyHub news" (KAN-55/56) ───────────────────────────────────────────────────
  // The MANAGEMENT view: unlike the reader's /api/announcements/active, GET here returns EVERY row
  // including expired ones, with Source and CreatedByUserId attached (admin-only by construction).
  //
  // Enum fields (kind, audience, severity) travel as NAMES in BOTH directions — each announcement enum
  // carries its own type-level [JsonConverter] server-side and there is deliberately no global one.
  // Send "Warning", never 1.
  //
  // TITLE AND BODYMARKDOWN ARE PER-LANGUAGE MAPS on these routes (KAN-94) — `{"en":"…","pl":"…"}`, not
  // strings. The reader's /api/announcements/active resolves one language and sends a string instead;
  // these do not, because the editor has to show and write every language at once.
  //
  // Refusals arrive as `{ code }` and reach the caller as err.code: slug-taken, slug-immutable,
  // title-required, title-too-long, body-markdown-required, expires-before-publish,
  // window-ends-before-it-starts. See ANNOUNCEMENT_SAVE_ERRORS in AnnouncementsSection. The one refusal
  // that carries MORE than a code is announcement-translation-incomplete, whose body also names the
  // empty (field, language) pairs — read off err.body.missing.
  getAnnouncements: () => request("/api/admin/announcements"),
  createAnnouncement: (model) =>
    request("/api/admin/announcements", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(model),
    }),
  updateAnnouncement: (id, model) =>
    request(`/api/admin/announcements/${encodeURIComponent(id)}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(model),
    }),
  deleteAnnouncement: (id) =>
    request(`/api/admin/announcements/${encodeURIComponent(id)}`, { method: "DELETE" }),
};

export default adminApi;
