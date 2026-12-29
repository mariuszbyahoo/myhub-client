import { useCallback, useEffect, useRef, useState } from "react";

/**
 * KAN-166: an on/off state (like, saved) with an optional counter, flipped OPTIMISTICALLY. A click updates the UI
 * at once; `request(next)` then runs and
 *  - resolves -> its `{ on, count }` (either may be omitted) becomes the truth (the server's like total wins);
 *  - rejects  -> the state before the click is restored and `onError` is called.
 * While a request is in flight further toggles are ignored (`pending` = true), so a double click cannot race two
 * requests whose answers arrive out of order.
 *
 * `initial` is re-applied whenever its values change (e.g. the metadata arrives after the first render), but never
 * while a request is in flight.
 */
export function useOptimisticToggle(initial, request, { onError } = {}) {
  const initialOn = !!initial.on;
  const initialCount = initial.count ?? null;
  const [state, setState] = useState({ on: initialOn, count: initialCount });
  const [pending, setPending] = useState(false);
  const pendingRef = useRef(false);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    if (!pendingRef.current) setState({ on: initialOn, count: initialCount });
  }, [initialOn, initialCount]);

  const toggle = useCallback(async () => {
    if (pendingRef.current) return;
    const before = state;
    const next = !before.on;
    const delta = next ? 1 : -1;
    const optimistic = {
      on: next,
      count: before.count == null ? null : Math.max(0, before.count + delta),
    };
    pendingRef.current = true;
    setPending(true);
    setState(optimistic);
    try {
      const result = (await request(next)) || {};
      if (!mounted.current) return;
      setState({
        on: result.on ?? optimistic.on,
        count: result.count ?? optimistic.count,
      });
    } catch (err) {
      if (!mounted.current) return;
      setState(before);
      if (onError) onError(err);
    } finally {
      pendingRef.current = false;
      if (mounted.current) setPending(false);
    }
  }, [state, request, onError]);

  return { on: state.on, count: state.count, pending, toggle };
}
