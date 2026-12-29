import { authFetch } from "../Account/authSession";
import runtimeConfig from "../../runtimeConfig";

// Engagement calls made by the player (KAN-165). Fire-and-forget: they never throw and never surface to the
// user; a failure is only logged to the console outside production builds. All go through the S9 auth module
// (authFetch), so an expired access token is refreshed once and the call retried.

const apiBase = () => `https://${runtimeConfig.apiAddress}`;

function devLog(...args) {
  if (process.env.NODE_ENV !== "production") console.warn(...args);
}

/** POST /Films/{id}/view (KAN-159). Always 204 server-side unless something is actually wrong. */
export async function reportView(videoId) {
  try {
    const res = await authFetch(`${apiBase()}/Films/${encodeURIComponent(videoId)}/view`, {
      method: "POST",
      keepalive: true,
    });
    if (!res.ok) devLog(`View report for ${videoId} failed: HTTP ${res.status}`);
  } catch (err) {
    devLog(`View report for ${videoId} failed:`, err);
  }
}

/** PUT /me/progress/{id} { positionSeconds } (KAN-162). Authenticated viewers only. */
export async function saveProgress(videoId, positionSeconds, { keepalive = false } = {}) {
  try {
    const res = await authFetch(`${apiBase()}/me/progress/${encodeURIComponent(videoId)}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ positionSeconds }),
      keepalive,
    });
    if (!res.ok) devLog(`Progress save for ${videoId} failed: HTTP ${res.status}`);
  } catch (err) {
    devLog(`Progress save for ${videoId} failed:`, err);
  }
}

// ── KAN-166: user-initiated engagement (like / watchlist) ────────────────────────────────────────────────
// Unlike the player's fire-and-forget calls above, these back a button the user just pressed, so they THROW
// on failure: the caller rolls its optimistic state back.

/** PUT|DELETE /Films/{id}/like (KAN-160). Resolves to the server's { liked, likeCount }. */
export async function setLike(videoId, liked) {
  const res = await authFetch(`${apiBase()}/Films/${encodeURIComponent(videoId)}/like`, {
    method: liked ? "PUT" : "DELETE",
  });
  if (!res.ok) throw new Error(`Like ${liked ? "add" : "remove"} for ${videoId} failed: HTTP ${res.status}`);
  const body = await res.json();
  return { liked: !!body.liked, likeCount: Number(body.likeCount) || 0 };
}

/** PUT|DELETE /me/watchlist/{id} (KAN-161). Both are idempotent 204s. */
export async function setInWatchlist(videoId, saved) {
  const res = await authFetch(`${apiBase()}/me/watchlist/${encodeURIComponent(videoId)}`, {
    method: saved ? "PUT" : "DELETE",
  });
  if (!res.ok) throw new Error(`Watchlist ${saved ? "add" : "remove"} for ${videoId} failed: HTTP ${res.status}`);
  return { saved };
}
