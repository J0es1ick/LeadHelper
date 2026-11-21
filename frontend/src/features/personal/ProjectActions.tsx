import { useEffect, useState } from "react";
import {
  Plus,
  Check,
  Clock,
  ArrowUpRight,
  ListTodo,
  Pencil,
} from "lucide-react";
import { api, dayLabel, endpoint } from "../../shared/api";
import { useData } from "../../app/store";
import { Empty } from "../../shared/ui";
import { useDebounced } from "../../shared/taskPages";
import {
  openActionSource,
  actionStates,
  type ActionItem,
  type ActionPage,
} from "./model";
import { usePersonalPage } from "./use-personal";
import { ActionEditor } from "./ActionEditor";

export function ActionCapture() {
  const [value, setValue] = useState<Partial<ActionItem> | null>(null);
  useEffect(() => {
    const open = (e: Event) =>
      setValue((e as CustomEvent<Partial<ActionItem>>).detail);
    window.addEventListener("leadhelper:capture-action", open);
    return () => window.removeEventListener("leadhelper:capture-action", open);
  }, []);
  return value ? (
    <ActionEditor
      value={value}
      close={() => setValue(null)}
      saved={() =>
        window.dispatchEvent(new Event("leadhelper:actions-changed"))
      }
    />
  ) : null;
}
export function ProjectActions({ projectId }: { projectId: string }) {
  const { act, notify, state } = useData();
  const [status, setStatus] = useState("open");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [edit, setEdit] = useState<Partial<ActionItem> | null>(null);
  const [busy, setBusy] = useState("");
  const query = useDebounced(search);
  const { data, error, refresh } = usePersonalPage<ActionPage>(
    `/actions?status=${status}&page=${page}&limit=10&search=${endpoint(query)}&project=${endpoint(projectId)}`,
  );
  useEffect(() => {
    const load = () => refresh();
    window.addEventListener("leadhelper:actions-changed", load);
    return () => window.removeEventListener("leadhelper:actions-changed", load);
  }, [refresh]);
  useEffect(() => {
    if (data && data.page > 1 && data.items.length === 0)
      setPage(Math.max(1, Math.ceil(data.total / data.limit)));
  }, [data]);
  async function change(v: ActionItem, next: ActionItem["status"]) {
    setBusy(v.id);
    try {
      await api("/actions/" + endpoint(v.id), "PUT", {
        ...v,
        status: next,
        remindAt: next === "open" ? undefined : v.remindAt,
      });
      refresh();
    } catch (e) {
      notify((e as Error).message, true);
    } finally {
      setBusy("");
    }
  }
  async function task(v: ActionItem) {
    setBusy(v.id);
    try {
      await act(
        () => api("/actions/" + endpoint(v.id) + "/task", "POST"),
        "Задача добавлена в личный план",
      );
      refresh();
    } catch {
    } finally {
      setBusy("");
    }
  }
  return (
    <section className="project-actions">
      <div className="personal-heading">
        <div>
          <h3>Действия по проекту</h3>
        </div>
        <button
          className="button primary"
          onClick={() => setEdit({ projectId })}
        >
          <Plus size={17} />
          Добавить
        </button>
      </div>
      <div className="personal-toolbar">
        <div className="segmented" role="group" aria-label="Состояния действий">
          {Object.entries(actionStates).map(([k, v]) => (
            <button
              key={k}
              className={status === k ? "active" : ""}
              aria-pressed={status === k}
              onClick={() => {
                setStatus(k);
                setPage(1);
              }}
            >
              {v}
              <small>{data?.counts[k] || 0}</small>
            </button>
          ))}
        </div>
        <input
          aria-label="Поиск действий проекта"
          placeholder="Поиск"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
        />
      </div>
      {error && (
        <p className="inline-warning" role="alert">
          {error}
          <button className="text-button" onClick={refresh}>
            Повторить
          </button>
        </p>
      )}
      {!data && !error ? (
        <p className="muted">Загрузка…</p>
      ) : data?.items.length === 0 ? (
        <Empty
          title="Нет действий в этом состоянии"
          description="Здесь можно записать следующий шаг или ожидаемый результат по проекту."
        />
      ) : (
        <div className="action-list">
          {data?.items.map((v) => (
            <article className="panel action-card" key={v.id}>
              <div className="action-card-main">
                <span className="action-kind">
                  <ListTodo size={18} />
                  {v.source?.provider || "Личное"}
                </span>
                <button className="action-title" onClick={() => setEdit(v)}>
                  {v.title}
                </button>
                {v.body && <p>{v.body}</p>}
                <div className="action-meta">
                  {v.dueDate && (
                    <span>
                      <Clock size={14} />
                      {dayLabel(v.dueDate)}
                    </span>
                  )}
                  {v.remindAt && (
                    <span>
                      Напомнить{" "}
                      {new Date(v.remindAt).toLocaleString("ru", {
                        timeZone:
                          state.settings.workRules?.timezone || "Europe/Moscow",
                      })}
                    </span>
                  )}
                  {v.source &&
                    !v.source.url &&
                    ["mail", "bitrix"].includes(v.source.provider || "") && (
                      <button
                        className="text-button"
                        onClick={() => openActionSource(v.source!)}
                      >
                        Открыть источник
                      </button>
                    )}
                  {v.source?.url && (
                    <a href={v.source.url} target="_blank" rel="noreferrer">
                      Источник
                      <ArrowUpRight size={14} />
                    </a>
                  )}
                </div>
              </div>
              <div className="action-controls">
                <button
                  className="icon-button"
                  aria-label="Редактировать действие"
                  onClick={() => setEdit(v)}
                >
                  <Pencil size={17} />
                </button>
                <button
                  className="button small"
                  disabled={
                    busy === v.id ||
                    !state.settings.modules.planner ||
                    !!v.taskId
                  }
                  onClick={() => void task(v)}
                >
                  <ListTodo size={16} />
                  {v.taskId ? "В плане" : "В план"}
                </button>
                {v.status !== "done" ? (
                  <button
                    className="button small"
                    disabled={busy === v.id}
                    onClick={() => void change(v, "done")}
                  >
                    <Check size={16} />
                    Готово
                  </button>
                ) : (
                  <button
                    className="button small"
                    disabled={busy === v.id}
                    onClick={() => void change(v, "open")}
                  >
                    Вернуть
                  </button>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
      {data && data.total > data.limit && (
        <div className="personal-pagination">
          <span>Всего: {data.total}</span>
          <button
            className="icon-button"
            disabled={page <= 1}
            onClick={() => setPage(page - 1)}
            aria-label="Предыдущая страница"
          >
            ‹
          </button>
          <span>
            {page} / {Math.ceil(data.total / data.limit)}
          </span>
          <button
            className="icon-button"
            disabled={page * data.limit >= data.total}
            onClick={() => setPage(page + 1)}
            aria-label="Следующая страница"
          >
            ›
          </button>
        </div>
      )}
      {edit && (
        <ActionEditor
          value={edit}
          close={() => setEdit(null)}
          saved={refresh}
        />
      )}
    </section>
  );
}
