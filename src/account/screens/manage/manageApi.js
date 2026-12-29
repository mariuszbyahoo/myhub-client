import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import accountApi from "../../accountApi";
import { useAccountSession } from "../../AccountSessionContext";
import { ACCOUNT_PATHS } from "../../routes";
import { formErrorsFor } from "../formErrors";

// Shared request handling of the signed-in /account/manage screens.

export const EMPTY_ERRORS = Object.freeze({ fields: {}, banner: null });

/** Cancelled, or already answered by leaving for /login: the caller shows nothing. */
const isHandled = (err) => err?.name === "AbortError";

const redirectedToLogin = () => {
  const err = new Error("redirected to login");
  err.name = "AbortError";
  return err;
};

/**
 * Returns `api(method, path, body?, opts?)`: accountApi.request plus the 401 rule. The API answers 401 before
 * it does anything, so a retry is safe: the app re-establishes the session once, the call is repeated once,
 * and if that does not help the user goes to /login.
 */
export function useManageApi() {
  const navigate = useNavigate();
  const session = useAccountSession();
  // Read at call time, so `api` keeps its identity when the app's auth state changes mid-request.
  const latest = useRef({ navigate, session });
  latest.current = { navigate, session };

  return useCallback(async (method, path, body, opts) => {
    const send = () => accountApi.request(method, path, { ...opts, body });
    try {
      return await send();
    } catch (err) {
      if (err?.status !== 401) throw err;
    }
    if (await latest.current.session.resync()) {
      try {
        return await send();
      } catch (err) {
        if (err?.status !== 401) throw err;
      }
    }
    if (!opts?.signal?.aborted) latest.current.navigate(ACCOUNT_PATHS.login, { replace: true });
    throw redirectedToLogin();
  }, []);
}

/** GETs `path` on mount: { status: "loading" | "ready" | "error", data, errors, reload }. */
export function useManageResource(path) {
  const api = useManageApi();
  const [state, setState] = useState({ status: "loading", data: null });

  const reload = useCallback(
    async (signal) => {
      setState({ status: "loading", data: null });
      try {
        const data = await api("GET", path, undefined, { signal });
        if (!signal?.aborted) setState({ status: "ready", data });
      } catch (err) {
        if (!isHandled(err) && !signal?.aborted) setState({ status: "error", data: null, errors: formErrorsFor(err) });
      }
    },
    [api, path]
  );

  useEffect(() => {
    const controller = new AbortController();
    reload(controller.signal);
    return () => controller.abort();
  }, [reload]);

  return { ...state, reload: useCallback(() => reload(), [reload]) };
}

/**
 * Submit state of one form: `run(fn)` ignores a second submit while one is running, turns a thrown error into
 * form errors and resolves to true on success.
 */
export function useFormSubmit() {
  const [submitting, setSubmitting] = useState(false);
  const [errors, setErrors] = useState(EMPTY_ERRORS);
  const busy = useRef(false);

  const run = useCallback(async (fn) => {
    if (busy.current) return false;
    busy.current = true;
    setSubmitting(true);
    setErrors(EMPTY_ERRORS);
    try {
      await fn();
      return true;
    } catch (err) {
      if (!isHandled(err)) setErrors(formErrorsFor(err));
      return false;
    } finally {
      busy.current = false;
      setSubmitting(false);
    }
  }, []);

  return { submitting, errors, setErrors, run };
}
