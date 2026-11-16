import { useEffect, useState } from "react";
import { Sun, Moon, Monitor } from "lucide-react";
import { applyAccent } from "./accent";
type Theme = "light" | "dark" | "system";
const key = "leadhelper.theme";
let fallback: Theme = "system";
let themeTransition: { skipTransition: () => void } | undefined;
const preference = (): Theme => {
  try {
    const t = localStorage.getItem(key);
    return t === "light" || t === "dark" ? t : "system";
  } catch {
    return fallback;
  }
};
function paintTheme(theme: Theme) {
  const resolved =
    theme === "system"
      ? matchMedia("(prefers-color-scheme: dark)").matches
        ? "dark"
        : "light"
      : theme;
  document.documentElement.dataset.theme = resolved;
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute("content", resolved === "dark" ? "#15171c" : "#f1f2f5");
}
export function applyTheme() {
  applyAccent();
  paintTheme(preference());
}
applyTheme();
function useTheme() {
  const [theme, setTheme] = useState<Theme>(preference);
  const [systemDark, setSystemDark] = useState(
    () => matchMedia("(prefers-color-scheme: dark)").matches,
  );
  useEffect(() => {
    const media = matchMedia("(prefers-color-scheme: dark)");
    const sync = () => {
      setTheme(preference());
      setSystemDark(media.matches);
      applyTheme();
    };
    window.addEventListener("leadhelper-theme", sync);
    window.addEventListener("storage", sync);
    media.addEventListener("change", sync);
    return () => {
      window.removeEventListener("leadhelper-theme", sync);
      window.removeEventListener("storage", sync);
      media.removeEventListener("change", sync);
    };
  }, []);
  const change = (value: Theme) => {
    fallback = value;
    try {
      localStorage.setItem(key, value);
    } catch {
      /* Theme still applies in this tab. */
    }
    const update = () => {
      setTheme(value);
      paintTheme(value);
      window.dispatchEvent(new Event("leadhelper-theme"));
    };
    themeTransition?.skipTransition();
    if (
      document.startViewTransition &&
      !matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      themeTransition = document.startViewTransition(update);
    } else {
      update();
    }
  };
  return { theme, change, systemDark };
}
export function ThemeChooser() {
  const { theme, change } = useTheme();
  return (
    <div className="theme-options" role="group" aria-label="Тема оформления">
      {(
        [
          { id: "light", name: "Светлая", icon: Sun },
          { id: "dark", name: "Тёмная", icon: Moon },
          { id: "system", name: "Как в системе", icon: Monitor },
        ] as const
      ).map((t) => (
        <button
          type="button"
          className={"theme-option " + (theme === t.id ? "active" : "")}
          aria-pressed={theme === t.id}
          key={t.id}
          onClick={() => change(t.id)}
        >
          <t.icon size={22} />
          <span>{t.name}</span>
        </button>
      ))}
    </div>
  );
}
export function ThemeToggle() {
  const { theme, change, systemDark } = useTheme();
  const dark = theme === "dark" || (theme === "system" && systemDark);
  return (
    <button
      className="icon-button"
      aria-label={dark ? "Включить светлую тему" : "Включить тёмную тему"}
      title={dark ? "Светлая тема" : "Тёмная тема"}
      onClick={() => change(dark ? "light" : "dark")}
    >
      {dark ? <Sun size={20} /> : <Moon size={20} />}
    </button>
  );
}
