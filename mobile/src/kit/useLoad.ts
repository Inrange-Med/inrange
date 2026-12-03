import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { errorMessage, onDataChanged } from "@/lib/http/apiClient";

/**
 * Loads a screen's data: loading, error and data states; reloads when the screen comes back into focus
 * and after any write elsewhere in the app. Health records are never served from an old cache: each
 * load goes to the server (failure mode 2 in the plan).
 */
export function useLoad<T>(load: () => Promise<T>, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const loadRef = useRef(load);
  loadRef.current = load;
  const alive = useRef(true);

  const run = useCallback(async () => {
    setError(null);
    try {
      const next = await loadRef.current();
      if (alive.current) setData(next);
    } catch (caught) {
      if (alive.current) setError(errorMessage(caught));
    } finally {
      if (alive.current) setLoading(false);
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
      run();
    }, [run]),
  );
  useEffect(() => onDataChanged(() => run()), [run]);

  return { data, error, loading, reload: run };
}
