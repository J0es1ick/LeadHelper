import { useCallback, useEffect, useState } from "react";
import { api } from "../../shared/api";
import { poll, unchanged } from "../../shared/live";
import { useData } from "../../app/store";

export function usePersonalPage<T>(path: string, enabled = true) {
  const { state } = useData();
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState("");
  const [tick, reload] = useState(0);
  useEffect(() => {
    setData(null);
    setError("");
    if (!enabled) return;
    const c = new AbortController();
    poll(
      async () => {
        try {
          const v = await api<T>(path, "GET", undefined, c.signal);
          if (!c.signal.aborted) {
            setData((old) => unchanged(old, v));
            setError("");
          }
        } catch (e) {
          if (!c.signal.aborted) setError((e as Error).message);
          throw e;
        }
      },
      { signal: c.signal, interval: 10000 },
    );
    return () => c.abort();
  }, [path, enabled, tick, state.settings.demo]);
  const refresh = useCallback(() => reload((x) => x + 1), []);
  return { data, error, refresh };
}
