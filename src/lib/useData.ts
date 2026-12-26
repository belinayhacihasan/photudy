import { translateMessage } from "./errors";
import { useCallback, useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { today } from "./date";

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

/** Seçili gün: "bugün"e bakılıyorsa gece yarısı (ve pencere odaklanınca) yeni güne geçer. */
export function useFollowToday(): [string, Dispatch<SetStateAction<string>>, string] {
  const [now, setNow] = useState(today);
  const [day, setDay] = useState(now);
  const previous = useRef(now);

  useEffect(() => {
    const check = () => setNow(today());
    const timer = setInterval(check, 30_000);
    window.addEventListener("focus", check);
    document.addEventListener("visibilitychange", check);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", check);
      document.removeEventListener("visibilitychange", check);
    };
  }, []);

  useEffect(() => {
    const was = previous.current;
    previous.current = now;
    setDay((d) => (d === was ? now : d));
  }, [now]);

  return [day, setDay, now];
}
