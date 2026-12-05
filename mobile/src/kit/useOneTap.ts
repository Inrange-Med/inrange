import { useCallback, useRef } from "react";

/**
 * Wraps a handler that navigates or pays so a fast double tap runs it once: a second tap within `ms` is
 * ignored (two taps used to push two checkouts, found in review).
 */
export function useOneTap<A extends unknown[]>(handler: (...args: A) => unknown, ms = 1200) {
  const last = useRef(0);
  const ref = useRef(handler);
  ref.current = handler;
  return useCallback(
    (...args: A) => {
      const now = Date.now();
      if (now - last.current < ms) return;
      last.current = now;
      ref.current(...args);
    },
    [ms],
  );
}
