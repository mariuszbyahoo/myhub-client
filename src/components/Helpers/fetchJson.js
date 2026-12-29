import { authFetch } from "../Account/authSession";
// fetch that REJECTS after `timeoutMs` (default 10 s) instead of hanging forever, and rejects on a
// non-2xx status — so a slow/unreachable origin surfaces an error state (with Retry) rather than an
// infinite "Loading…" spinner. This is the incident fix: on 2026-07-28 the UK origin dropped ~26-50% of
// inbound connections, so list fetches hung and /library showed "Loading…" for 15 s+ with no way out.
//
// Uses AbortController + setTimeout (not AbortSignal.timeout) for older-Safari compatibility. Threads any
// caller-supplied AbortSignal through too, so a component unmount can still cancel.
export async function fetchJson(url, { timeoutMs = 10000, signal, ...opts } = {}) {
  const controller = new AbortController();
  const onAbort = () => controller.abort();
  if (signal) {
    if (signal.aborted) controller.abort();
    else signal.addEventListener("abort", onAbort, { once: true });
  }
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await authFetch(url, { credentials: "include", ...opts, signal: controller.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
    if (signal) signal.removeEventListener("abort", onAbort);
  }
}
