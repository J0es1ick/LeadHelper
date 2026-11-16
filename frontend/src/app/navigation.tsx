import { useSyncExternalStore } from "react";
import { Check } from "lucide-react";

type Navigation = "rail" | "expanded";
const key = "leadhelper.navigation";
const event = "leadhelper-navigation";
let volatilePreference: Navigation | null = null;
function preference(): Navigation {
  if (volatilePreference) return volatilePreference;
  try {
    return localStorage.getItem(key) === "expanded" ? "expanded" : "rail";
  } catch {
    return "rail";
  }
}
function applyNavigation() {
  document.documentElement.dataset.navigation = preference();
}
applyNavigation();
function subscribe(update: () => void) {
  const sync = () => {
    applyNavigation();
    update();
  };
  window.addEventListener(event, sync);
  window.addEventListener("storage", sync);
  return () => {
    window.removeEventListener(event, sync);
    window.removeEventListener("storage", sync);
  };
}
function changeNavigation(value: Navigation) {
  try {
    localStorage.setItem(key, value);
    volatilePreference = null;
  } catch {
    volatilePreference = value;
  }
  applyNavigation();
  window.dispatchEvent(new Event(event));
}
export function useNavigation() {
  return useSyncExternalStore(subscribe, preference);
}
export function NavigationChooser() {
  const selected = useNavigation();
  return (
    <fieldset className="appearance-fieldset navigation-fieldset">
      <legend>Навигация</legend>
      <p>Выберите удобное расположение разделов и инструментов.</p>
      <div className="navigation-options">
        {(
          [
            {
              id: "rail",
              name: "Компактная",
              description: "Иконки сбоку и вкладки сверху",
            },
            {
              id: "expanded",
              name: "Развёрнутый сайдбар",
              description: "Разделы с подписями, без хедера",
            },
          ] as const
        ).map((option) => (
          <label
            key={option.id}
            className={
              "navigation-option " + (selected === option.id ? "selected" : "")
            }
          >
            <input
              type="radio"
              name="workspace-navigation"
              value={option.id}
              checked={selected === option.id}
              onChange={() => changeNavigation(option.id)}
            />
            <span
              className={"navigation-preview " + option.id}
              aria-hidden="true"
            >
              <i />
              <span>
                <i />
                <i />
                <i />
              </span>
            </span>
            <strong>
              {option.name}
              {selected === option.id && <Check size={15} />}
            </strong>
            <small>{option.description}</small>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
