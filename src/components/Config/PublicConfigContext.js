import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import {
  coolingOffUi,
  DEFAULT_PUBLIC_CONFIG,
  normalizePublicConfig,
} from "./coolingOff";
import { authFetch } from "../Account/authSession";
import runtimeConfig from "../../runtimeConfig";

// The instance's ANONYMOUS public configuration (GET /Settings/public — KAN-27), fetched ONCE per app
// load and shared. Anonymous by design: the purchase copy has to be right before anyone logs in.
//
// Failure is not fatal and never blocks rendering — consumers fall back to DEFAULT_PUBLIC_CONFIG
// (cooling-off None), which is the honest fallback: the app stays silent about withdrawal rights
// rather than promising a window the server may not honour. `ready` lets a screen that would
// otherwise flash the wrong purchase copy wait for the real answer.
const PublicConfigContext = createContext(null);

export const PublicConfigProvider = ({ children, value }) => {
  const [config, setConfig] = useState(DEFAULT_PUBLIC_CONFIG);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState(null);

  const load = useCallback(async () => {
    try {
      const res = await authFetch(
        `https://${runtimeConfig.apiAddress}/Settings/public`,
        { credentials: "include" }
      );
      if (!res.ok) throw new Error(`Request failed (${res.status})`);
      setConfig(normalizePublicConfig(await res.json()));
      setError(null);
    } catch (err) {
      // Keep the None fallback already in state; record why, so a screen can say "unavailable"
      // instead of silently behaving as if the creator had chosen None.
      setError(err?.message || "unavailable");
    } finally {
      setReady(true);
    }
  }, []);

  // `value` is an escape hatch for tests and for a caller that already has the config; when supplied
  // no fetch happens at all.
  useEffect(() => {
    if (value) return;
    load();
  }, [load, value]);

  const provided = useMemo(() => {
    if (value) {
      const config = normalizePublicConfig(value);
      return { config, coolingOff: coolingOffUi(config), ready: true, error: null, reload: () => {} };
    }
    return { config, coolingOff: coolingOffUi(config), ready, error, reload: load };
  }, [config, ready, error, load, value]);

  return (
    <PublicConfigContext.Provider value={provided}>{children}</PublicConfigContext.Provider>
  );
};

/**
 * The whole public config. Safe outside the provider (unit tests rendering one component, the
 * standalone island builds): falls back to the same None default instead of throwing.
 */
export const usePublicConfig = () => {
  const ctx = useContext(PublicConfigContext);
  if (ctx) return ctx;
  return {
    config: DEFAULT_PUBLIC_CONFIG,
    coolingOff: coolingOffUi(DEFAULT_PUBLIC_CONFIG),
    ready: true,
    error: null,
    reload: () => {},
  };
};

/** The flags every cooling-off affordance reads. See coolingOffUi. */
export const useCoolingOff = () => usePublicConfig().coolingOff;

export default PublicConfigContext;
