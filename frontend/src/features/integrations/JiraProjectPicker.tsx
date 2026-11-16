import { useEffect, useId, useRef, useState } from "react";
import { Check, ChevronDown, Search, X } from "lucide-react";
import "./jira-project-picker.css";

type Project = { id: string; name: string; key?: string };
const label = (project: Project) =>
  project.key ? `${project.name} · ${project.key}` : project.name;
const normalize = (value: string) =>
  value.toLocaleLowerCase("ru").replaceAll("ё", "е").trim();

export function JiraProjectPicker({
  options,
  value,
  onChange,
  disabled,
  loading,
}: {
  options: Project[];
  value: string;
  onChange: (value: string) => void;
  disabled: boolean;
  loading: boolean;
}) {
  const id = useId(),
    listId = id + "-options";
  const input = useRef<HTMLInputElement>(null),
    list = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState<string | null>(null);
  const [open, setOpen] = useState(false),
    [active, setActive] = useState(0);
  const selected = options.find((project) => project.id === value);
  const words = normalize(query || "")
    .split(/\s+/)
    .filter(Boolean);
  const matches = options.filter((project) =>
    words.every((word) =>
      normalize(`${project.name} ${project.key || ""}`).includes(word),
    ),
  );
  // Reopening a chosen project keeps it under Enter instead of selecting a
  // different project merely because it is first in the unfiltered list.
  const shown = (
    selected && query === null
      ? [selected, ...matches.filter((project) => project.id !== selected.id)]
      : matches
  ).slice(0, 50);
  const activeIndex = Math.min(active, shown.length - 1);
  const expanded = open && !disabled && !loading;
  useEffect(() => {
    input.current?.setCustomValidity(
      value ? "" : "Выберите проект из подсказок",
    );
  }, [value]);
  useEffect(() => {
    if (expanded && activeIndex >= 0)
      list.current
        ?.querySelector<HTMLElement>(`[data-index="${activeIndex}"]`)
        ?.scrollIntoView({ block: "nearest" });
  }, [expanded, activeIndex]);
  function choose(project: Project) {
    onChange(project.id);
    setQuery(null);
    setOpen(false);
    setActive(0);
  }
  return (
    <div
      className="jira-project-picker"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null))
          setOpen(false);
      }}
    >
      <label htmlFor={id}>Проект *</label>
      <div className="jira-project-input">
        <Search size={17} aria-hidden="true" />
        <input
          ref={input}
          id={id}
          role="combobox"
          aria-label="Проект *"
          aria-autocomplete="list"
          aria-expanded={expanded}
          aria-controls={expanded ? listId : undefined}
          aria-activedescendant={
            expanded && activeIndex >= 0
              ? `${id}-option-${activeIndex}`
              : undefined
          }
          aria-describedby={id + "-hint"}
          required
          autoComplete="off"
          disabled={disabled || loading}
          placeholder={
            loading ? "Загружаем проекты…" : "Введите название или ключ проекта"
          }
          value={query ?? (selected ? label(selected) : "")}
          onFocus={() => {
            setOpen(true);
            setActive(0);
          }}
          onChange={(event) => {
            setQuery(event.target.value);
            setOpen(true);
            setActive(0);
            if (value) onChange("");
          }}
          onKeyDown={(event) => {
            if (
              event.nativeEvent.isComposing ||
              event.nativeEvent.keyCode === 229
            )
              return;
            if (event.key === "ArrowDown" || event.key === "ArrowUp") {
              event.preventDefault();
              setOpen(true);
              setActive((previous) =>
                !expanded
                  ? 0
                  : Math.max(
                      0,
                      Math.min(
                        shown.length - 1,
                        previous + (event.key === "ArrowDown" ? 1 : -1),
                      ),
                    ),
              );
            } else if (event.key === "Enter") {
              event.preventDefault();
              if (expanded && shown[activeIndex]) choose(shown[activeIndex]);
              else setOpen(true);
            } else if (event.key === "Escape" && expanded) {
              event.preventDefault();
              event.stopPropagation();
              setOpen(false);
            }
          }}
        />
        {(query || value) && (
          <button
            type="button"
            className="icon-button"
            aria-label="Очистить проект"
            disabled={disabled || loading}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              setQuery("");
              onChange("");
              setOpen(true);
              setActive(0);
              input.current?.focus();
            }}
          >
            <X size={15} />
          </button>
        )}
        <button
          type="button"
          className="icon-button"
          aria-label="Показать проекты"
          disabled={disabled || loading}
          tabIndex={-1}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            input.current?.focus();
            setOpen(!expanded);
          }}
        >
          <ChevronDown size={17} />
        </button>
      </div>
      <small className="jira-project-hint" id={id + "-hint"}>
        {selected
          ? `Выбран проект ${selected.key || selected.name}`
          : "Поиск по названию и ключу проекта"}
      </small>
      {expanded && (
        <div className="jira-project-menu">
          <div
            ref={list}
            id={listId}
            role="listbox"
            aria-label="Проекты Jira"
            className="jira-project-options"
          >
            {shown.map((project, index) => (
              <div
                key={project.id}
                id={`${id}-option-${index}`}
                data-index={index}
                role="option"
                aria-selected={value === project.id}
                className={
                  "jira-project-option " +
                  (activeIndex === index ? "active" : "")
                }
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => choose(project)}
              >
                <span>
                  <strong>{project.name}</strong>
                  <small>{project.key || project.id}</small>
                </span>
                {value === project.id && <Check size={16} />}
              </div>
            ))}
          </div>
          {!shown.length && (
            <p role="status">
              {options.length
                ? "Проект не найден. Попробуйте другое название или ключ."
                : "Нет доступных проектов Jira"}
            </p>
          )}
          {matches.length > shown.length && (
            <p role="status">
              Показаны первые 50 из {matches.length}. Уточните название.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
