import { useEffect, useState } from "react";
import { useAuth } from "../Account/AuthContext";
import { computeAccess, isPublicVideo } from "./access";
import { authFetch } from "../Account/authSession";
import runtimeConfig from "../../runtimeConfig";

// Derives the current viewer's capabilities ONCE (auth + subscription + entitlements), so every tile asks
// { isAdmin, hasAccessTo(v), canBuy(v) } instead of re-implementing the rules. Owns the Entitlements/mine
// fetch. The client is a display concern — the server (ContentAccessResolver) still gates playback.
export function useViewerCapabilities() {
  const { isAuthenticated, isAwaitingForSubscription, subscriptionEndDateLocal, userRole } = useAuth();
  const [ownedIds, setOwnedIds] = useState(() => new Set());
  const [ownedCollectionIds, setOwnedCollectionIds] = useState(() => new Set());

  useEffect(() => {
    if (!isAuthenticated) {
      setOwnedIds(new Set());
      setOwnedCollectionIds(new Set());
      return undefined;
    }
    let active = true;
    (async () => {
      try {
        const res = await authFetch(
          `https://${runtimeConfig.apiAddress}/Entitlements/mine`,
          { credentials: "include" }
        );
        if (active && res.ok) {
          const data = await res.json();
          const rows = Array.isArray(data) ? data : [];
          const idsOf = (isCollection) =>
            new Set(
              rows
                .filter((e) =>
                  isCollection
                    ? e.targetType === 1 || e.targetType === "Collection"
                    : e.targetType === 0 || e.targetType === "Video"
                )
                .map((e) => String(e.targetId))
            );
          setOwnedIds(idsOf(false));
          // Collection purchases were previously DROPPED here. They are what "My content" groups by, and
          // (server-side) what makes their member videos owned = true on the tiles.
          setOwnedCollectionIds(idsOf(true));
        }
      } catch {
        // ignore — a viewer with no fetched entitlements simply owns nothing
      }
    })();
    return () => {
      active = false;
    };
  }, [isAuthenticated]);

  // Client isAdmin comes from the role claim — fine for showing/hiding icons; every mutation is still
  // gated server-side, so a tampered claim reveals controls but achieves nothing.
  const isAdmin = userRole === "admin" || userRole === "ADMIN";
  const hasSubscription = isAuthenticated && !isAwaitingForSubscription && !!subscriptionEndDateLocal;
  const viewer = { isAdmin, hasSubscription, ownedIds };

  return {
    isAdmin,
    hasSubscription,
    ownedIds,
    ownedCollectionIds,
    isFree: isPublicVideo,
    // Goes through computeAccess so the "Purchased" badge keys off the SAME rule as the tile choice —
    // server `owned` first, per-video entitlement ids as the fallback. Anonymous viewers: server sends
    // owned = false for every tile and ownedIds is empty, so nothing is ever labelled purchased.
    owns: (v) => computeAccess(viewer, v).owns,
    hasAccessTo: (v) => computeAccess(viewer, v).hasAccess,
    canBuy: (v) => computeAccess(viewer, v).canBuy,
  };
}
