import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { errorMessage, onDataChanged } from "@/lib/http/apiClient";

/**
 * Loads a screen's data: loading, error and data states; reloads when the screen comes back into focus
 * and, while it is on screen, after any write elsewhere in the app. Health records are never served from
 * an old cache: each load goes to the server (failure mode 2 in the plan). Only the newest request's
 * answer is shown, so a slow older response never overwrites newer data.
 */
export function useLoad<T>(load: () => Promise<T>, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const loadRef = useRef(load);
  loadRef.current = load;
  const alive = useRef(true);
  const seq = useRef(0);
  const focused = useRef(false);

  const run = useCallback(async () => {
    const mine = ++seq.current;
    setError(null);
    try {
      const next = await loadRef.current();
      if (alive.current && mine === seq.current) setData(next);
    } catch (caught) {
      if (alive.current && mine === seq.current) setError(errorMessage(caught));
    } finally {
      if (alive.current && mine === seq.current) setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  useFocusEffect(
    useCallback(() => {
      focused.current = true;
      run();
      return () => {
        focused.current = false;
      };
    }, [run]),
  );
  // a write elsewhere: reload now if this screen is showing; a hidden screen reloads when it comes back
  useEffect(
    () =>
      onDataChanged(() => {
        if (focused.current) run();
      }),
    [run],
  );

  return { data, error, loading, reload: run };
}
