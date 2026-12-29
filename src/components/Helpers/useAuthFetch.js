import { useCallback } from "react";
import { authFetch } from "../Account/authSession";

// Hook form of the shared auth module's authFetch (KAN-155), kept for the featured shelf and the tile
// delete flow. The 401 -> refresh -> retry now lives in ONE place (authSession), with a single-flight
// refresh shared by every caller in the app. When the session has really ended, AuthContext routes to
// login; this returns null in that case so the callers' existing "session gone" branch still applies.
export function useAuthFetch() {
  return useCallback(async function authFetchOrNull(url, options) {
    const res = await authFetch(url, options);
    return res.status === 401 ? null : res;
  }, []);
}
