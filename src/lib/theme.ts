import { useEffect, useRef, useState } from "react";
import { ipc } from "./ipc";

export type Theme = "light" | "dark";
const KEY = "theme";

const isTheme = (v: unknown): v is Theme => v === "light" || v === "dark";

function initialTheme(): Theme {
  try {
    const saved = localStorage.getItem(KEY);
    if (isTheme(saved)) return saved;
  } catch {
    /* localStorage kapalı olabilir */
  }
  return "light"; // Gündüz Aero varsayılan
}

export function useTheme() {
  const [theme, setTheme] = useState<Theme>(initialTheme);
  const touched = useRef(false);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark");
    try {
      localStorage.setItem(KEY, theme);
    } catch {
      /* yok say */
    }
  }, [theme]);

  // DB kalıcı kaynak; kullanıcı bu arada tıkladıysa ezme.
  useEffect(() => {
    ipc
      .getSettings()
      .then((s) => {
        if (!touched.current && isTheme(s[KEY])) setTheme(s[KEY]);
      })
      .catch(console.error);
  }, []);

  const choose = (next: Theme) => {
    touched.current = true;
    setTheme(next);
    ipc.setSetting(KEY, next).catch(console.error);
  };

  return { theme, choose };
}
