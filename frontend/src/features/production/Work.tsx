import { useState } from "react";
import {
  ListChecks,
  Play,
  Pause,
  Check,
  Clock,
  Search,
  Download,
  PackageCheck,
  Boxes,
  ChevronRight,
  Paperclip,
} from "lucide-react";
import { dateKey, dayLabel } from "../../shared/api";
import {
  amount,
  byDate,
  choices,
  lines,
  statuses,
  taskAssignees,
  taskDone,
  type LineTask,
} from "./model";
import type { ViewProps } from "./Lists";
import { Badge } from "./Details";
import { Gallery } from "./Media";

function exportTickets(rows: string[][]) {
  const cell = (value: string) =>
    '"' +
    (/^[\s]*[+=@-]/.test(value) ? "'" : "") +
    value.replaceAll('"', '""') +
    '"';
  const url = URL.createObjectURL(
    new Blob(
      ["\uFEFF" + rows.map((row) => row.map(cell).join(";")).join("\r\n")],
      { type: "text/csv;charset=utf-8" },
    ),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = "Задачи производства " + dateKey() + ".csv";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
const outstanding = (task: LineTask) =>
  !["cancelled", "finished"].includes(task.status);
export function ownerFilter(value: string) {
  try {
    return decodeURIComponent(value);
  } catch {
    return "";
  }
}
export function WorkTasks({
  inv,
  open,
  canWrite,
  filter,
  line,
  setLine,
  device,
  setDevice,
  update,
}: ViewProps & {
  line: string;
  setLine: (s: string) => void;
  device: string;
  setDevice: (v: string) => void;
  filter: string;
  update: (task: LineTask) => Promise<void>;
}) {
  const { tasks, devices } = inv.board;
  const [query, setQuery] = useState(""),
    [status, setStatus] = useState(line ? "open" : ""),
    [selected, setSelected] = useState("");
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const owner = ownerFilter(filter);
  const changeOwner = (name: string) => {
    location.hash =
      "production/tasks" + (name ? "/" + encodeURIComponent(name) : "");
  };
  const model = (t: LineTask) => devices.find((d) => d.id === t.deviceId);
  const order = (t: LineTask) => inv.orders.get(t.orderId)?.order;
  const owners = Array.from(
    new Set([owner, ...tasks.flatMap(taskAssignees)].filter(Boolean)),
  ).sort();
  const today = dateKey();
  const doneToday = (t: LineTask) =>
    !!t.finishedAt && dateKey(new Date(t.finishedAt)) === today;
  const scoped = tasks.filter(
    (t) =>
      (!owner || taskAssignees(t).includes(owner)) &&
      (!device || t.deviceId === device) &&
      [
        t.name,
        ...taskAssignees(t),
        t.line,
        t.notes,
        model(t)?.name,
        order(t)?.name,
        order(t)?.project,
      ]
        .join(" ")
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  const filtered = scoped.filter(
    (t) =>
      !status ||
      (status === "open"
        ? outstanding(t)
        : status === "today"
          ? doneToday(t)
          : t.status === status),
  );
  const rows = filtered
    .filter((t) => !line || line === t.line)
    .sort(
      (a, b) => Number(outstanding(b)) - Number(outstanding(a)) || byDate(a, b),
    );
  const current = rows.find((t) => t.id === selected) ?? rows[0];
  async function move(t: LineTask, status: string, completed = taskDone(t)) {
    setBusy(true);
    setError("");
    try {
      await update({ ...t, status, completed });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function csv() {
    exportTickets([
      [
        "Задача",
        "Линия",
        "Модель",
        "Партия",
        "Проект",
        "Количество",
        "Выполнено",
        "Исполнители",
        "Статус",
        "Срок",
        "Создана",
        "Начата",
        "Завершена",
        "Заметка",
      ],
      ...rows.map((t) => [
        t.name,
        t.line,
        model(t)?.name || "",
        order(t)?.name || "",
        order(t)?.project || "",
        String(t.quantity),
        String(taskDone(t)),
        taskAssignees(t).join(", "),
        statuses[t.status],
        t.date,
        t.createdAt || "",
        t.startedAt || "",
        t.finishedAt || "",
        t.notes,
      ]),
    ]);
  }
  const counts = [
    { id: "active", label: "В работе", icon: Play, color: "blue" },
    { id: "paused", label: "На паузе", icon: Pause, color: "amber" },
    { id: "today", label: "Выполнено сегодня", icon: Check, color: "green" },
  ];
  return (
    <>
      <div className="mes-metrics mes-task-counts">
        {counts.map(({ id, icon: Icon, label, color }) => (
          <button
            key={id}
            className={"mes-metric " + color}
            aria-pressed={status === id}
            onClick={() => setStatus(status === id ? "" : id)}
          >
            <span>
              <Icon size={16} />
              {label}
            </span>
            <strong>
              {
                scoped.filter(
                  (t) =>
                    (!line || line === t.line) &&
                    (id === "today" ? doneToday(t) : t.status === id),
                ).length
              }
            </strong>
          </button>
        ))}
      </div>
      <section className="mes-panel">
        <div className="mes-tools mes-task-filters">
          <label className="mes-search">
            <Search size={16} />
            <input
              aria-label="Поиск задач"
              placeholder="Задача, партия или проект"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
          <select
            aria-label="Статус задач"
            value={status}
            onChange={(e) => setStatus(e.target.value)}
          >
            <option value="">Все статусы</option>
            <option value="open">Незакрытые</option>
            {choices.tasks.map((k) => (
              <option key={k} value={k}>
                {statuses[k]}
              </option>
            ))}
            <option value="today">Выполнено сегодня</option>
          </select>
          <select
            aria-label="Модель задачи"
            value={device}
            onChange={(e) => setDevice(e.target.value)}
          >
            <option value="">Все устройства</option>
            {devices.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
          <select
            aria-label="Ответственный за задачи"
            value={owner}
            onChange={(e) => changeOwner(e.target.value)}
          >
            <option value="">Все исполнители</option>
            {owners.map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
          <button
            className="mes-link"
            onClick={() => {
              setStatus("");
              setDevice("");
              changeOwner("");
              setQuery("");
              setLine("");
            }}
          >
            Сбросить
          </button>
          <button
            className="mes-btn soft"
            disabled={!rows.length}
            onClick={csv}
          >
            <Download size={15} />
            CSV
          </button>
        </div>
        <div className="mes-line-picker">
          {["", ...lines].map((l) => (
            <button
              key={l}
              aria-pressed={line === l}
              onClick={() => {
                setLine(l);
                setError("");
              }}
            >
              {l || "Все"}{" "}
              <small>{filtered.filter((t) => !l || l === t.line).length}</small>
            </button>
          ))}
        </div>
      </section>
      {!current ? (
        <section className="mes-panel mes-empty">
          <ListChecks size={32} />
          <h3>
            {!tasks.length
              ? "Пока нет задач"
              : "По выбранным условиям задач нет"}
          </h3>
          {!tasks.length && canWrite && (
            <p>Создайте задачу или выберите нужные линии в карточке партии.</p>
          )}
        </section>
      ) : (
        <div className="mes-work">
          <section className="mes-panel mes-ticket-list">
            {rows.map((t) => (
              <button
                className="mes-ticket"
                aria-pressed={t.id === current.id}
                key={t.id}
                onClick={() => {
                  setSelected(t.id);
                  setError("");
                  if (matchMedia("(max-width: 860px)").matches)
                    open({ kind: "tasks", value: t });
                }}
              >
                <span>
                  <strong>{t.name}</strong>
                  <Badge status={t.status} />
                </span>
                <span>
                  <b>{t.line}</b>
                  {model(t)?.name || "Без устройства"} · {taskDone(t)} из{" "}
                  {t.quantity} шт.{" "}
                  {!!t.files?.length && <Paperclip size={13} />}
                </span>
                <span>
                  {taskAssignees(t).join(", ") || "Не назначено"}
                  <time
                    className={
                      outstanding(t) && t.date < today ? "mes-short" : ""
                    }
                  >
                    <Clock size={13} /> {dayLabel(t.date)}
                  </time>
                </span>
              </button>
            ))}
          </section>
          <aside className="mes-panel mes-ticket-detail">
            <div className="mes-row">
              <Badge status={current.status} />
              <small>{current.line}</small>
            </div>
            <h2>{current.name}</h2>
            <p>
              {[
                order(current)?.project,
                order(current)?.name,
                model(current)?.name,
              ]
                .filter(Boolean)
                .join(" · ") || "Отдельная задача"}
            </p>
            <dl>
              <dt>Выполнено</dt>
              <dd>
                {taskDone(current)} из {current.quantity} шт.
              </dd>
              <dt>Исполнители</dt>
              <dd>{taskAssignees(current).join(", ") || "Не назначено"}</dd>
              <dt>Срок</dt>
              <dd>
                {dayLabel(current.date, {
                  day: "numeric",
                  month: "long",
                  year: "numeric",
                })}
              </dd>
            </dl>
            {current.notes && <p className="mes-note">{current.notes}</p>}
            <Gallery files={current.files} />
            {canWrite &&
              current.status === "active" &&
              current.quantity > 1 && (
                <form
                  className="mes-ticket-progress"
                  key={current.id + ":" + taskDone(current)}
                  onSubmit={(e) => {
                    e.preventDefault();
                    const n = Number(
                      new FormData(e.currentTarget).get("delta"),
                    );
                    if (n > 0 && !busy)
                      void move(current, "active", taskDone(current) + n);
                  }}
                >
                  <label>
                    Сделано сейчас, шт.
                    <input
                      name="delta"
                      type="number"
                      defaultValue="1"
                      min="1"
                      max={current.quantity - taskDone(current)}
                      required
                    />
                  </label>
                  <button className="mes-btn soft" disabled={busy}>
                    Записать
                  </button>
                  <small>
                    Осталось · {current.quantity - taskDone(current)} шт. Выпуск
                    устройства отмечается в партии.
                  </small>
                </form>
              )}
            {canWrite && outstanding(current) && (
              <div className="mes-work-actions">
                {current.status === "active" ? (
                  <button
                    className="mes-btn soft"
                    disabled={busy}
                    onClick={() => void move(current, "paused")}
                  >
                    <Pause size={14} />
                    На паузу
                  </button>
                ) : (
                  <button
                    className="mes-btn soft"
                    disabled={busy}
                    onClick={() => void move(current, "active")}
                  >
                    <Play size={14} />
                    {current.status === "paused" ? "Продолжить" : "Начать"}
                  </button>
                )}
                <button
                  className="mes-btn primary"
                  disabled={busy}
                  onClick={() => void move(current, "finished")}
                >
                  <Check size={15} />
                  Завершить
                </button>
              </div>
            )}
            {error && (
              <p role="alert" className="mes-alert">
                {error}
              </p>
            )}
            <button
              className="mes-link"
              onClick={() => open({ kind: "tasks", value: current })}
            >
              Открыть карточку <ChevronRight size={15} />
            </button>
          </aside>
        </div>
      )}
    </>
  );
}
export function Stock({ inv, open }: ViewProps) {
  const [query, setQuery] = useState(""),
    [parts, setParts] = useState(false);
  const matches = (...s: (string | undefined)[]) =>
    s.join(" ").toLowerCase().includes(query.trim().toLowerCase());
  const finished = inv.finished.filter((f) =>
    matches(f.order.name, f.order.project, f.model?.name, f.model?.code),
  );
  const materials = inv.items.filter((i) =>
    matches(i.part.name, i.part.code, i.part.location, i.part.category),
  );
  return (
    <section className="mes-panel">
      <div className="mes-tools">
        <div className="mes-line-picker">
          <button aria-pressed={!parts} onClick={() => setParts(false)}>
            <PackageCheck size={15} />
            Устройства · {inv.ready} шт.
          </button>
          <button aria-pressed={parts} onClick={() => setParts(true)}>
            <Boxes size={16} />
            Детали · {inv.items.length}
          </button>
        </div>
        <label className="mes-search">
          <Search size={16} />
          <input
            aria-label="Поиск по остаткам"
            placeholder="Название, партия или артикул"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
      </div>
      <div className="mes-scroll">
        <table className="mes-table">
          <thead>
            <tr>
              {(parts
                ? [
                    "Деталь",
                    "На складе",
                    "Под план",
                    "Свободно",
                    "Ожидается",
                    "К закупке",
                  ]
                : [
                    "Устройство и партия",
                    "Собрано",
                    "Отправлено",
                    "На складе",
                    "В плане отгрузки",
                    "Свободно",
                  ]
              ).map((c) => (
                <th key={c}>{c}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {parts
              ? materials.map((i) => (
                  <tr
                    key={i.part.id}
                    onClick={() => open({ kind: "parts", value: i.part })}
                  >
                    <td>
                      <button>{i.part.name}</button>
                      <small>
                        {i.part.code} {i.part.location}
                      </small>
                    </td>
                    {[
                      i.stock,
                      i.needed,
                      Math.max(0, i.stock - i.needed),
                      i.expected,
                      i.buy,
                    ].map((n, k) => (
                      <td key={k} className={k === 4 && n ? "mes-short" : ""}>
                        {amount(n)} {i.part.unit}
                      </td>
                    ))}
                  </tr>
                ))
              : finished.map((i) => (
                  <tr
                    key={i.order.id}
                    onClick={() => open({ kind: "orders", value: i.order })}
                  >
                    <td>
                      <button>{i.model?.name}</button>
                      <small>
                        {[i.order.name, i.order.project]
                          .filter(Boolean)
                          .join(" · ")}
                      </small>
                    </td>
                    {[
                      i.order.completed,
                      i.shipped,
                      i.onHand,
                      i.reserved,
                      i.free,
                    ].map((n, k) => (
                      <td key={k}>{n} шт.</td>
                    ))}
                  </tr>
                ))}
          </tbody>
        </table>
      </div>
      {!(parts ? materials : finished).length && (
        <p className="mes-muted">
          {query
            ? "Нет совпадений"
            : parts
              ? "Добавьте позиции в «Склад деталей»."
              : "Здесь появятся собранные устройства и партии с плановыми отгрузками."}
        </p>
      )}
    </section>
  );
}
