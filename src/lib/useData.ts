import { translateMessage } from "./errors";
import { useCallback, useEffect, useState } from "react";

/** IPC okuması + yazma sarmalayıcı: hata gösterir, işlem sonrası yeniler. Eski yanıtlar yok sayılır. */
export function useData<T>(load: () => Promise<T>, deps: unknown[], initial: T) {
  const [data, setData] = useState(initial);
  const [error, setError] = useState("");
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let stale = false;
    load().then(
      (d) => !stale && setData(d),
      (e) => !stale && setError(String(e)),
    );
    return () => {
      stale = true;
    };
  }, [...deps, version]);

  const reload = useCallback(() => setVersion((v) => v + 1), []);

  const run = useCallback(
    async (action: () => Promise<unknown>) => {
      try {
        await action();
        setError("");
        return true;
      } catch (e) {
        setError(String(e));
        return false;
      } finally {
        reload();
      }
    },
    [reload],
  );

  return { data, error: translateMessage(error), run, reload };
}
