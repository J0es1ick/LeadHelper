import { useState } from "react";
import { api, endpoint } from "../../shared/api";
import { Modal } from "../../shared/ui";
import { useData } from "../../app/store";
import { workspaceAccess } from "../../shared/access";
import { useDebounced } from "../../shared/taskPages";
import { workspaceTimezone, zonedTime } from "../../shared/work-rules";
import { usePersonalPage } from "./use-personal";
import { actionStates, type ActionItem } from "./model";

function wallTime(value?: string) {
  if (!value) return "";
  const p = new Intl.DateTimeFormat("en-CA", {
    timeZone: workspaceTimezone(),
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(value));
  const get = (k: string) => p.find((x) => x.type === k)?.value;
  return `${get("year")}-${get("month")}-${get("day")}T${get("hour")}:${get("minute")}`;
}
export function ActionEditor({
  value,
  close,
  saved,
}: {
  value: Partial<ActionItem>;
  close: () => void;
  saved: () => void;
}) {
  const { state, notify } = useData();
  const [form, setForm] = useState<Partial<ActionItem>>(() => ({
    title: "",
    body: "",
    status: "open",
    version: 0,
    requestId: crypto.randomUUID(),
    ...value,
  }));
  const [remind, setRemind] = useState(wallTime(value.remindAt));
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const projects = usePersonalPage<{
    items: { id: string; name: string }[];
    total: number;
  }>(
    "/projects?state=all&limit=25&search=" + endpoint(useDebounced(search)),
    !!state.settings.modules.projects && workspaceAccess(state).projects,
  );
  async function save() {
    setBusy(true);
    setError("");
    try {
      let remindAt: string | undefined;
      if (remind) {
        const [day, clock] = remind.split("T");
        const [h, m] = clock.split(":").map(Number);
        remindAt = zonedTime(day, h, m).toISOString();
      }
      await api(
        "/actions" + (form.id ? "/" + endpoint(form.id) : ""),
        form.id ? "PUT" : "POST",
        { ...form, remindAt },
      );
      notify("Действие сохранено");
      saved();
      close();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      title={form.id ? "Личное действие" : "Добавить действие по проекту"}
      onClose={() => {
        if (!busy) close();
      }}
    >
      <form
        className="personal-form"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <label>
          Что нужно сделать
          <input
            required
            maxLength={300}
            value={form.title}
            onChange={(e) => setForm({ ...form, title: e.target.value })}
          />
        </label>
        <label>
          Подробности
          <textarea
            rows={5}
            maxLength={30000}
            value={form.body}
            onChange={(e) => setForm({ ...form, body: e.target.value })}
          />
        </label>
        <div className="form-grid">
          <label>
            Состояние
            <select
              aria-label="Состояние"
              value={form.status}
              onChange={(e) =>
                setForm({
                  ...form,
                  status: e.target.value as ActionItem["status"],
                })
              }
            >
              {Object.entries(actionStates).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </label>
          <label>
            Срок
            <input
              type="date"
              value={form.dueDate || ""}
              onChange={(e) => setForm({ ...form, dueDate: e.target.value })}
            />
          </label>
        </div>
        <label>
          Напомнить · {workspaceTimezone()}
          <input
            type="datetime-local"
            required={form.status === "snoozed"}
            value={remind}
            onChange={(e) => setRemind(e.target.value)}
          />
        </label>
        {state.settings.modules.projects && workspaceAccess(state).projects && (
          <fieldset>
            <legend>Проект</legend>
            <input
              aria-label="Поиск проекта для действия"
              placeholder="Найти проект по названию"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <select
              aria-label="Связанный проект"
              value={form.projectId || ""}
              onChange={(e) => setForm({ ...form, projectId: e.target.value })}
            >
              <option value="">Без проекта</option>
              {form.projectId &&
                !projects.data?.items.some((p) => p.id === form.projectId) && (
                  <option value={form.projectId}>Текущий проект</option>
                )}
              {projects.data?.items.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            {projects.error && (
              <small className="inline-warning">{projects.error}</small>
            )}
          </fieldset>
        )}
        {form.source && (
          <p className="muted">
            Источник сохранён: {form.source.provider || form.source.kind}.
            Прочтение источника не закрывает это действие.
          </p>
        )}
        {error && (
          <p className="inline-warning" role="alert">
            {error}
          </p>
        )}
        <div className="modal-actions">
          <button
            type="button"
            className="button"
            disabled={busy}
            onClick={close}
          >
            Отмена
          </button>
          <button className="button primary" disabled={busy}>
            {busy ? "Сохранение…" : "Сохранить"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
