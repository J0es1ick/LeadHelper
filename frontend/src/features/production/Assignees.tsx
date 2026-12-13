import { useRef, useState } from "react";
import { ChevronDown, Search, Users, X } from "lucide-react";
import type { Roster } from "./Crew";

const key = (name: string) => name.trim().toLowerCase();
const departments: Record<string, RegExp> = {
  Резка: /заготов|резк/i,
  Гибка: /заготов|гибк/i,
  Сварка: /свар/i,
  Покраска: /маляр|покрас/i,
  Сборка: /сбороч|сборк/i,
};

interface Props {
  crew: Roster;
  line: string;
  value: string[] | undefined;
  change: (next: string[]) => void;
  inherit?: () => void;
  orderOwner?: string;
}

export function Assignees({
  crew,
  line,
  value,
  change,
  inherit,
  orderOwner,
}: Props) {
  const dropdown = useRef<HTMLDetailsElement>(null);
  const [query, setQuery] = useState("");
  const chosen = value ?? [];
  const selected = new Set(chosen.map(key));
  const term = key(query);
  const owner = orderOwner?.trim();
  const people = new Map<
    string,
    { name: string; department: string; role: string }
  >();
  for (const p of crew.people) people.set(key(p.name), p);
  // Include the supervisor even if their name was entered manually.
  if (owner && !people.has(key(owner)))
    people.set(key(owner), {
      name: owner,
      department: "Ответственный за партию",
      role: "",
    });
  const preferred = (department: string) =>
    Number(!!departments[line]?.test(department));
  const options = [...people.values()]
    .filter((p) =>
      [p.name, p.department, p.role].some((s) => key(s).includes(term)),
    )
    .sort(
      (a, b) =>
        preferred(b.department) - preferred(a.department) ||
        a.name.localeCompare(b.name, "ru"),
    );
  const add = (name: string) => {
    if (name.trim() && !selected.has(key(name)))
      change([...chosen, name.trim()]);
    setQuery("");
  };
  const remove = (name: string) =>
    change(chosen.filter((n) => key(n) !== key(name)));
  const summary =
    value === undefined && inherit
      ? owner
        ? "Как у партии · " + owner
        : "Выбрать исполнителей"
      : chosen.join(", ") || "Без исполнителей";
  return (
    <details
      className="mes-assignees"
      ref={dropdown}
      name="mes-assignees"
      onToggle={(e) => {
        const panel = e.currentTarget;
        if (!panel.open) setQuery("");
        else
          requestAnimationFrame(() => {
            if (panel.open) panel.scrollIntoView({ block: "nearest" });
          });
      }}
    >
      <summary aria-label={"Исполнители · " + line} title={summary}>
        <Users size={15} />
        <span>{summary}</span>
        <ChevronDown size={16} />
      </summary>
      <div className="mes-picker">
        {chosen.length > 0 && (
          <div className="mes-selected">
            {chosen.map((person) => (
              <button
                type="button"
                key={person}
                aria-label={"Убрать " + person}
                onClick={() => remove(person)}
              >
                {person}
                <X size={12} />
              </button>
            ))}
          </div>
        )}
        <div className="mes-picker-search">
          <Search size={15} />
          <input
            aria-label={"Поиск исполнителей · " + line}
            maxLength={120}
            placeholder="Имя, участок или должность"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                if (term) add(people.get(term)?.name || query);
              }
            }}
          />
        </div>
        <div className="mes-candidates">
          {options.map((p) => (
            <label key={p.name}>
              <input
                type="checkbox"
                aria-label={p.name}
                checked={selected.has(key(p.name))}
                onChange={(e) =>
                  e.target.checked ? add(p.name) : remove(p.name)
                }
              />
              <span>
                {p.name}
                <small>
                  {[p.department, p.role].filter(Boolean).join(" · ")}
                </small>
              </span>
            </label>
          ))}
          {crew.loading && <small>Загружаем сотрудников…</small>}
          {!options.length && !term && !crew.loading && (
            <small>Введите имя вручную и нажмите «Добавить».</small>
          )}
          {term && !people.has(term) && !selected.has(term) && (
            <button
              type="button"
              className="mes-link"
              onClick={() => add(query)}
            >
              Добавить «{query.trim()}»
            </button>
          )}
        </div>
        <div className="mes-picker-footer">
          {inherit && (
            <button
              type="button"
              className="mes-link"
              aria-pressed={value === undefined}
              onClick={inherit}
            >
              Как у партии
            </button>
          )}
          <button
            type="button"
            className="mes-link"
            aria-pressed={value?.length === 0}
            onClick={() => change([])}
          >
            Без исполнителей
          </button>
          <button
            type="button"
            className="mes-btn soft"
            onClick={() => {
              if (dropdown.current) dropdown.current.open = false;
            }}
          >
            Готово
          </button>
        </div>
      </div>
    </details>
  );
}
