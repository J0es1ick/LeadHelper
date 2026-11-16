import { useEffect, useState, useSyncExternalStore } from "react";
import { Check } from "lucide-react";
import {
  customAccent,
  hexFromRgb,
  normalizeHex,
  rgbFromHex,
} from "./accentColor";

export const accentPalettes = [
  { id: "violet", name: "Фиолетовый", color: "#6856b8" },
  { id: "blue", name: "Синий", color: "#346bc1" },
  { id: "teal", name: "Бирюзовый", color: "#207a80" },
  { id: "green", name: "Зелёный", color: "#387858" },
  { id: "coral", name: "Коралловый", color: "#b75a42" },
  { id: "graphite", name: "Графитовый", color: "#5e6878" },
] as const;
type Accent = (typeof accentPalettes)[number]["id"] | `#${string}`;
const key = "leadhelper.accent";
const event = "leadhelper-accent";
let fallback: Accent = "violet";
let volatilePreference: Accent | null = null;

function preference(): Accent {
  if (volatilePreference) return volatilePreference;
  try {
    const value = localStorage.getItem(key);
    return (
      accentPalettes.find((palette) => palette.id === value)?.id ||
      (value?.startsWith("#") ? (normalizeHex(value) as Accent) : null) ||
      "violet"
    );
  } catch {
    return fallback;
  }
}
export function applyAccent() {
  const selected = preference();
  const root = document.documentElement;
  root.dataset.accent = selected.startsWith("#") ? "custom" : selected;
  const palette = selected.startsWith("#") ? customAccent(selected) : null;
  for (const role of ["base", "deep", "tint", "wash"] as const) {
    if (palette) root.style.setProperty("--accent-" + role, palette[role]);
    else root.style.removeProperty("--accent-" + role);
  }
  if (palette) root.style.setProperty("--accent-source", selected);
  else root.style.removeProperty("--accent-source");
}
function subscribe(update: () => void) {
  const sync = () => {
    applyAccent();
    update();
  };
  window.addEventListener(event, sync);
  window.addEventListener("storage", sync);
  return () => {
    window.removeEventListener(event, sync);
    window.removeEventListener("storage", sync);
  };
}
function changeAccent(value: Accent) {
  fallback = value;
  try {
    localStorage.setItem(key, value);
    volatilePreference = null;
  } catch {
    volatilePreference = value;
  }
  applyAccent();
  window.dispatchEvent(new Event(event));
}
export function AccentChooser() {
  const selected = useSyncExternalStore(subscribe, preference);
  const color =
    accentPalettes.find((p) => p.id === selected)?.color || selected;
  const [hex, setHex] = useState(color.toUpperCase());
  const [rgb, setRgb] = useState(() => rgbFromHex(color).map(String));
  const [invalid, setInvalid] = useState(false);
  useEffect(() => {
    setHex(color.toUpperCase());
    setRgb(rgbFromHex(color).map(String));
    setInvalid(false);
  }, [color]);
  function commitHex() {
    const normalized = normalizeHex(hex);
    setInvalid(!normalized);
    if (normalized) {
      changeAccent(normalized as Accent);
      setHex(normalized.toUpperCase());
    }
  }
  function commitRgb(index: number, value: string) {
    const next = [...rgb];
    next[index] = value;
    setRgb(next);
    if (next.every((c) => /^\d{1,3}$/.test(c) && Number(c) <= 255))
      changeAccent(hexFromRgb(next.map(Number)) as Accent);
  }
  return (
    <fieldset className="accent-fieldset">
      <legend>Акцентный цвет</legend>
      <p>Любой цвет для кнопок, активных вкладок и выделений.</p>
      <div className="custom-accent">
        <label className="color-picker-label">
          <input
            type="color"
            aria-label="Выбрать акцентный цвет"
            value={color}
            onChange={(e) => changeAccent(e.target.value as Accent)}
          />
          <span>Палитра</span>
        </label>
        <div className="color-values">
          <label className="hex-field">
            HEX
            <input
              value={hex}
              aria-label="Акцентный цвет HEX"
              aria-invalid={invalid}
              maxLength={7}
              spellCheck={false}
              onChange={(e) => {
                setHex(e.target.value);
                setInvalid(false);
              }}
              onBlur={commitHex}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  commitHex();
                }
              }}
            />
          </label>
          <div className="rgb-fields" role="group" aria-label="Цвет RGB">
            {["R", "G", "B"].map((channel, index) => (
              <label key={channel}>
                {channel}
                <input
                  type="text"
                  inputMode="numeric"
                  aria-label={"Канал " + channel}
                  value={rgb[index]}
                  maxLength={3}
                  onChange={(e) => commitRgb(index, e.target.value)}
                  onBlur={() => setRgb(rgbFromHex(color).map(String))}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      e.currentTarget.blur();
                    }
                  }}
                />
              </label>
            ))}
          </div>
        </div>
      </div>
      {invalid && (
        <p className="color-error" role="alert">
          Введите HEX: например, #3B82F6.
        </p>
      )}
      <p className="color-hint">
        Оттенки адаптируются к теме, чтобы текст оставался читаемым.
      </p>
      <div className="accent-presets-label">Быстрый выбор</div>
      <div className="accent-options">
        {accentPalettes.map((palette) => (
          <label
            className={
              "accent-option " + (selected === palette.id ? "selected" : "")
            }
            key={palette.id}
          >
            <input
              type="radio"
              name="workspace-accent"
              value={palette.id}
              checked={selected === palette.id}
              onChange={() => changeAccent(palette.id)}
            />
            <span
              className="accent-swatch"
              style={{ backgroundColor: palette.color }}
              aria-hidden="true"
            >
              {selected === palette.id && <Check size={15} />}
            </span>
            <span>{palette.name}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
