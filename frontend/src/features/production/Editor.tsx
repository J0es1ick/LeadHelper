import { useEffect, useState, type FormEvent } from "react";
import { Plus, Trash2, TriangleAlert } from "lucide-react";
import { useData } from "../../app/store";
import { api, dateKey } from "../../shared/api";
import { Assignees } from "./Assignees";
import { FileEditor } from "./Media";
import type { Roster } from "./Crew";
import { Modal } from "../../shared/ui";
import {
  amount,
  isWhole,
  byName,
  choices,
  collection,
  deviceLabel,
  statuses,
  lines as workshopLines,
  taskAssignees,
  taskPlan,
  type Assignments,
  type TaskPlan,
  type Media,
  type Inventory,
  type Line,
  type OpenRecord,
} from "./model";

function ProjectField({ initial }: { initial?: string }) {
  const { state } = useData();
  const [input, setInput] = useState(initial || "");
  const [options, setOptions] = useState<string[]>([]);
  const enabled =
    state.access?.projects !== false &&
    state.settings.modules.projects !== false;
  useEffect(() => {
    if (!enabled) return;
    const ctl = new AbortController();
    const timer = setTimeout(() => {
      const query = new URLSearchParams({
        state: "active",
        search: input.trim(),
        page: "1",
        limit: "25",
      });
      api<{ items: { name: string }[] }>(
        "/projects?" + query,
        "GET",
        undefined,
        ctl.signal,
      )
        .then((result) => {
          if (!ctl.signal.aborted)
            setOptions([...new Set((result.items || []).map((p) => p.name))]);
        })
        .catch(() => {
          if (!ctl.signal.aborted) setOptions([]);
        });
    }, 250);
    return () => {
      clearTimeout(timer);
      ctl.abort();
    };
  }, [input, enabled]);
  return (
    <label>
      Проект
      <input
        name="project"
        list="mes-projects"
        value={input}
        onChange={(e) => setInput(e.target.value)}
        placeholder="Проект LeadHelper или название"
        maxLength={96}
      />
      <datalist id="mes-projects">
        {options.map((p) => (
          <option key={p} value={p} />
        ))}
      </datalist>
    </label>
  );
}
function Lines({
  initial,
  inv,
  required,
  onChange,
}: {
  initial: Line[];
  inv: Inventory;
  required: boolean;
  onChange: () => void;
}) {
  const [lines, setLines] = useState(() =>
    initial.map((row, index) => ({ ...row, key: index })),
  );
  const [next, setNext] = useState(initial.length);
  const parts = [...inv.board.parts].sort(byName);
  const [query, setQuery] = useState("");
  const term = query.trim().toLowerCase();
  const used = new Set(lines.map((l) => l.partId));
  const options = term
    ? parts
        .filter(
          (p) =>
            !used.has(p.id) &&
            [p.name, p.code, p.category, p.location]
              .join(" ")
              .toLowerCase()
              .includes(term),
        )
        .slice(0, 8)
    : [];
  function addLine(id = "") {
    onChange();
    setLines([...lines, { partId: id, amount: 1000, key: next }]);
    setQuery("");
    setNext(next + 1);
  }
  return (
    <section className="mes-span mes-lines">
      <div className="mes-row">
        <h3>
          {required ? "Состав поставки" : "Спецификация на одно устройство"}
        </h3>
        <button
          className="mes-btn soft"
          type="button"
          disabled={!parts.length || parts.length <= lines.length}
          onClick={() => addLine()}
        >
          <Plus size={15} />
          Позиция
        </button>
      </div>
      {!parts.length && (
        <p>Сначала добавьте комплектующие в разделе «Склад деталей».</p>
      )}
      {parts.length > 0 && !lines.length && (
        <p>
          {required
            ? "Добавьте хотя бы одну позицию."
            : "Состав можно заполнить и после создания модели."}
        </p>
      )}
      {parts.length > lines.length && (
        <div className="mes-parts-search">
          <input
            aria-label="Быстрый поиск детали"
            type="search"
            placeholder="Добавить по артикулу, названию или категории"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                if (options.length === 1) addLine(options[0].id);
              }
            }}
          />
          {term &&
            (options.length ? (
              options.map((p) => (
                <button type="button" key={p.id} onClick={() => addLine(p.id)}>
                  <span>
                    {p.name} · {p.code}
                    <small>
                      {[p.category, p.location].filter(Boolean).join(" · ")}
                    </small>
                  </span>
                  <span>
                    {amount(inv.parts.get(p.id)!.stock)} {p.unit}{" "}
                    <Plus size={14} />
                  </span>
                </button>
              ))
            ) : (
              <small>Нет совпадений среди ещё не добавленных позиций.</small>
            ))}
        </div>
      )}
      {lines.map((line) => {
        const part = inv.parts.get(line.partId)?.part;
        const whole = part && isWhole(part.unit);
        return (
          <div key={line.key} className="mes-line">
            <select
              name="partId"
              aria-label="Деталь"
              required
              value={line.partId}
              onChange={(e) =>
                setLines(
                  lines.map((l) =>
                    l === line ? { ...l, partId: e.target.value } : l,
                  ),
                )
              }
            >
              <option value="">Выберите деталь</option>
              {parts.map((p) => (
                <option
                  key={p.id}
                  value={p.id}
                  disabled={line.partId !== p.id && used.has(p.id)}
                >
                  {p.name}
                  {p.code && " · " + p.code}
                </option>
              ))}
            </select>
            <input
              aria-label="Количество детали"
              type="number"
              name="amount"
              required
              min={whole ? 1 : 0.001}
              max={1000000}
              step={whole ? 1 : 0.001}
              defaultValue={line.amount / 1000}
            />
            <span>{part?.unit}</span>
            <button
              type="button"
              className="mes-icon"
              aria-label="Убрать позицию"
              onClick={() => {
                onChange();
                setLines(lines.filter((l) => l !== line));
              }}
            >
              <Trash2 size={16} />
            </button>
          </div>
        );
      })}
    </section>
  );
}

interface EditorProps {
  inv: Inventory;
  record: OpenRecord;
  close: () => void;
  crew: Roster;
  save: (
    data: Record<string, unknown>,
    remove: boolean,
    uploads: File[],
    plan: TaskPlan,
  ) => Promise<void>;
  conflict: boolean;
  reload: () => void;
  continueEditing?: () => void;
}
export function Editor({
  inv,
  record,
  crew,
  close,
  save,
  conflict,
  reload,
  continueEditing,
}: EditorProps) {
  const { kind, value } = record;
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [status, setStatus] = useState("status" in value ? value.status : "");
  const [deviceId, setDeviceId] = useState(
    "deviceId" in value ? value.deviceId : "",
  );
  const [orderId, setOrderId] = useState(
    "orderId" in value ? value.orderId : "",
  );
  const [quantity, setQuantity] = useState(
    "quantity" in value ? String(value.quantity) : "1",
  );
  const [completed, setCompleted] = useState(
    record.kind === "orders"
      ? String(record.value.completed)
      : record.kind === "tasks" && record.value.status !== "finished"
        ? String(record.value.completed ?? 0)
        : "0",
  );
  const [unit, setUnit] = useState(
    record.kind === "parts" ? record.value.unit : "шт",
  );
  const [dirty, setDirty] = useState(false);
  const [files, setFiles] = useState<(File | Media)[]>(value.files ?? []);
  const [generate, setGenerate] = useState<string[]>([]);
  const [assignments, setAssignments] = useState<Assignments>({});
  const [owner, setOwner] = useState(
    record.kind === "orders" ? record.value.owner : "",
  );
  const [assignees, setAssignees] = useState(() =>
    record.kind === "tasks" ? taskAssignees(record.value) : [],
  );
  const [taskLine, setTaskLine] = useState(
    record.kind === "tasks" ? record.value.line : "",
  );
  function assign(line: string, names?: string[]) {
    setAssignments((prev) => ({ ...prev, [line]: names }));
    setDirty(true);
  }
  const [dueDate, setDueDate] = useState("date" in value ? value.date : "");
  const [sent, setSent] = useState(
    record.kind === "shipments" ? record.value.sentDate || "" : "",
  );
  const [delivered, setDelivered] = useState(
    record.kind === "shipments" ? record.value.deliveredDate || "" : "",
  );
  const supportsFiles = ["devices", "orders", "tasks", "shipments"].includes(
    kind,
  );
  const existingTasks =
    record.kind === "orders" && value.id
      ? inv.board.tasks.filter(
          (t) => t.orderId === value.id && t.status !== "cancelled",
        )
      : [];
  const availableLines = workshopLines.filter(
    (line) => !existingTasks.some((t) => t.line === line),
  );
  const selectedLines = availableLines.filter((l) => generate.includes(l));
  function selectOrder(id: string) {
    setOrderId(id);
    if (kind === "tasks" && id) {
      const o = inv.orders.get(id)?.order;
      if (o) {
        setDeviceId(o.deviceId);
        if (!value.id) {
          setQuantity(String(o.quantity));
          setDueDate(o.date);
        }
      }
    }
  }
  const isEdit = !!value.id;
  const title = isEdit
    ? collection[kind].single + " · " + value.name
    : collection[kind].add;
  const items = inv.board;
  const order = inv.orders.get(orderId);
  const snapshot = record.kind === "orders" ? record.value.snapshot : undefined;
  const device = snapshot ?? items.devices.find((d) => d.id === deviceId);
  const available = order
    ? order.order.completed -
      order.shipped +
      (record.kind === "shipments" &&
      orderId === record.value.orderId &&
      ["sent", "delivered"].includes(record.value.status)
        ? record.value.quantity
        : 0)
    : 0;
  function dismiss() {
    if (!busy && (!dirty || window.confirm("Закрыть форму и отменить правки?")))
      close();
  }
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy || conflict) return;
    const form = new FormData(e.currentTarget);
    const data: Record<string, unknown> = {};
    for (const [key, v] of form.entries()) {
      if (key === "partId" || key === "amount") continue;
      data[key] = String(v).trim();
    }
    if (kind === "devices" || kind === "receipts") {
      const amounts = form.getAll("amount");
      data.lines = form.getAll("partId").map((partId, i) => ({
        partId,
        amount: Math.round(Number(amounts[i]) * 1000),
      }));
    }
    if (kind === "devices")
      data.steps = String(data.steps || "")
        .split("\n")
        .map((step) => step.trim())
        .filter(Boolean);
    if (kind === "parts")
      data.opening = Math.round(Number(data.opening) * 1000);
    if (kind === "orders" || kind === "shipments" || kind === "tasks")
      data.quantity = Number(quantity);
    if (kind === "orders") {
      data.checks = form.getAll("checks").map(Number);
      data.deviceId = deviceId;
      data.completed =
        status === "done"
          ? Number(quantity)
          : status === "active"
            ? Number(completed)
            : 0;
    }
    setBusy(true);
    setError("");
    try {
      if (kind === "tasks") {
        data.deviceId = deviceId;
        data.assignees = assignees;
        data.completed =
          status === "finished" ? Number(quantity) : Number(completed);
      }
      if (supportsFiles) data.files = files.filter((f) => "id" in f);
      const uploads = removing
        ? []
        : files.filter((f): f is File => !("id" in f));
      await save(
        data,
        removing,
        uploads,
        !removing && kind === "orders" && ["planned", "active"].includes(status)
          ? taskPlan(selectedLines, assignments)
          : { generate: [] },
      );
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }
  const names = {
    tasks: "Название задачи",
    orders: "Номер партии",
    parts: "Название детали",
    devices: "Модель устройства",
    receipts: "Поставщик",
    shipments: "Клиент / получатель",
    guides: "Название инструкции",
  };
  return (
    <Modal title={title} className="mes-modal" wide onClose={dismiss}>
      <form
        onSubmit={submit}
        onChange={() => setDirty(true)}
        noValidate={removing}
      >
        <fieldset
          disabled={busy || removing}
          hidden={removing}
          className="mes-fields"
        >
          <label className={kind === "guides" ? "mes-span" : ""}>
            {names[kind]}
            <input
              required
              name="name"
              maxLength={180}
              defaultValue={value.name}
              placeholder={
                {
                  tasks: "Например, Стойка для Visioner",
                  orders: "Например, П-001",
                  parts: "Например, Винт М4 × 12",
                  devices: "Название модели",
                  receipts: "Компания или склад",
                  shipments: "Клиент или подразделение",
                  guides: "Например, Проверка перед отгрузкой",
                }[kind]
              }
            />
          </label>
          {"code" in value && (
            <label>
              {kind === "parts"
                ? "Артикул"
                : kind === "receipts"
                  ? "Номер документа"
                  : "Код модели"}
              <input name="code" maxLength={96} defaultValue={value.code} />
            </label>
          )}
          {record.kind === "parts" && (
            <>
              <label>
                Категория
                <input
                  name="category"
                  list="mes-categories"
                  defaultValue={record.value.category}
                  maxLength={96}
                />
                <datalist id="mes-categories">
                  {[
                    ...new Set([
                      "Метизы",
                      "Электроника",
                      "Корпус",
                      "Крепёж",
                      "Расходники",
                      ...items.parts.map((p) => p.category).filter(Boolean),
                    ]),
                  ].map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </datalist>
              </label>
              <label>
                Единица измерения
                <input
                  name="unit"
                  list="mes-units"
                  required
                  maxLength={10}
                  value={unit}
                  onChange={(e) => setUnit(e.target.value)}
                />
                <datalist id="mes-units">
                  {["шт", "компл", "м", "кг", "л", "мм"].map((u) => (
                    <option key={u}>{u}</option>
                  ))}
                </datalist>
              </label>
              <label>
                Начальный остаток
                <input
                  name="opening"
                  type="number"
                  min={0}
                  step={isWhole(unit) ? 1 : 0.001}
                  max={1000000}
                  required
                  defaultValue={record.value.opening / 1000}
                />
              </label>
              <label>
                Место хранения
                <input
                  name="location"
                  maxLength={140}
                  defaultValue={record.value.location}
                  placeholder="Стеллаж, ячейка"
                />
              </label>
            </>
          )}
          {record.kind === "tasks" && (
            <label>
              Линия
              <select
                name="line"
                value={taskLine}
                onChange={(e) => setTaskLine(e.target.value)}
              >
                {workshopLines.map((l) => (
                  <option key={l}>{l}</option>
                ))}
              </select>
            </label>
          )}
          {record.kind === "orders" && (
            <>
              <ProjectField initial={record.value.project} />
              <label className="mes-span">
                Страница проекта или чертежей
                <input
                  type="url"
                  pattern="https://.*"
                  name="projectUrl"
                  defaultValue={record.value.projectUrl}
                  placeholder="https://"
                  maxLength={1800}
                />
              </label>
            </>
          )}
          {"deviceId" in value && (
            <label>
              Устройство
              <select
                name="deviceId"
                required={kind === "orders"}
                disabled={!!snapshot || (kind === "tasks" && !!orderId)}
                value={deviceId}
                onChange={(e) => setDeviceId(e.target.value)}
              >
                <option value="">
                  {kind === "orders"
                    ? "Выберите устройство"
                    : kind === "tasks"
                      ? "Без устройства"
                      : "Общая инструкция"}
                </option>
                {[...items.devices].sort(byName).map((d) => (
                  <option key={d.id} value={d.id}>
                    {deviceLabel(d)}
                  </option>
                ))}
              </select>
            </label>
          )}
          {"version" in value && (
            <label>
              Версия
              <input
                name="version"
                defaultValue={value.version}
                placeholder="Например, 1.0"
                maxLength={80}
              />
            </label>
          )}
          {record.kind === "tasks" && (
            <section className="mes-span mes-task-people">
              <h3>Исполнители</h3>
              <Assignees
                crew={crew}
                line={taskLine}
                value={assignees}
                change={(next) => {
                  setAssignees(next);
                  setDirty(true);
                }}
              />
            </section>
          )}
          {record.kind === "orders" && (
            <>
              <label>
                Ответственный за партию
                <input
                  name="owner"
                  value={owner}
                  onChange={(e) => setOwner(e.target.value)}
                  maxLength={120}
                  list="mes-owners"
                  placeholder="Сотрудник или участок"
                />
                <datalist id="mes-owners">
                  {[
                    ...new Set(
                      [
                        ...crew.people.map((p) => p.name),
                        ...(crew.people.length
                          ? []
                          : [
                              ...items.orders.map((o) => o.owner),
                              ...items.tasks.flatMap(taskAssignees),
                            ]),
                      ].filter(Boolean),
                    ),
                  ].map((v) => (
                    <option key={v} value={v}>
                      {crew.people.find((p) => p.name === v)?.department}
                    </option>
                  ))}
                </datalist>
              </label>
              <label>
                Начало работ
                <input
                  type="date"
                  name="start"
                  defaultValue={record.value.start}
                />
              </label>
            </>
          )}
          {(record.kind === "shipments" || record.kind === "tasks") && (
            <label>
              Партия
              <select
                name="orderId"
                required={kind === "shipments"}
                value={orderId}
                onChange={(e) => selectOrder(e.target.value)}
              >
                <option value="">
                  {kind === "tasks"
                    ? "Без привязки"
                    : "Выберите партию и устройство"}
                </option>
                {items.orders
                  .filter(
                    (o) =>
                      o.id === orderId ||
                      (o.status !== "cancelled" &&
                        (kind !== "tasks" || o.status !== "done")),
                  )
                  .map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.name} · {inv.model(o)?.name}
                    </option>
                  ))}
              </select>
            </label>
          )}
          {record.kind === "shipments" && (
            <label className="mes-span">
              Задача по партии
              <select
                name="taskId"
                key={orderId}
                defaultValue={
                  orderId === record.value.orderId ? record.value.taskId : ""
                }
                disabled={!orderId}
              >
                <option value="">Без привязки</option>
                {items.tasks
                  .filter(
                    (t) =>
                      t.orderId === orderId &&
                      (t.status !== "cancelled" ||
                        t.id === record.value.taskId),
                  )
                  .map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.line} · {t.name}
                    </option>
                  ))}
              </select>
            </label>
          )}
          {"date" in value && (
            <label>
              {kind === "orders"
                ? "Срок сборки"
                : kind === "receipts"
                  ? "Дата поставки"
                  : kind === "tasks"
                    ? "Срок выполнения"
                    : "Плановая дата отгрузки"}
              <input
                name="date"
                type="date"
                required
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
              />
            </label>
          )}
          {(kind === "orders" ||
            kind === "shipments" ||
            kind === "receipts" ||
            kind === "tasks") && (
            <label>
              Статус
              <select
                name="status"
                value={status}
                onChange={(e) => {
                  const next = e.target.value;
                  setStatus(next);
                  if (kind === "shipments") {
                    if (["sent", "delivered"].includes(next) && !sent)
                      setSent(dateKey());
                    if (next === "delivered" && !delivered)
                      setDelivered(dateKey());
                  }
                }}
              >
                {choices[kind].map((s) => (
                  <option
                    key={s}
                    value={s}
                    disabled={s === "planned" && !!snapshot}
                  >
                    {statuses[s]}
                  </option>
                ))}
              </select>
            </label>
          )}
          {"quantity" in value && (
            <label>
              {kind === "tasks" ? "Количество, шт." : "Количество устройств"}
              <input
                type="number"
                min="1"
                max="100000"
                required
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
              />
            </label>
          )}
          {record.kind === "tasks" && (
            <label>
              Всего выполнено на линии, шт.
              <input
                type="number"
                min="0"
                max={Number(quantity)}
                value={status === "finished" ? quantity : completed}
                disabled={status === "finished"}
                required
                onChange={(e) => setCompleted(e.target.value)}
              />
              {status !== "finished" && Number(completed) > 0 && (
                <small>
                  {Number(completed) === Number(quantity)
                    ? "Задача будет завершена."
                    : status === "planned"
                      ? "Задача перейдёт в работу."
                      : "Выпуск устройства отмечается в партии."}
                </small>
              )}
            </label>
          )}
          {record.kind === "orders" && (
            <>
              <label>
                Собрано
                <input
                  type="number"
                  min="0"
                  max={Number(quantity)}
                  value={
                    status === "done"
                      ? quantity
                      : status === "active"
                        ? completed
                        : "0"
                  }
                  disabled={status !== "active"}
                  required
                  onChange={(e) => setCompleted(e.target.value)}
                />
              </label>
              {["active", "planned"].includes(status) && (
                <section className="mes-span mes-generate">
                  <div className="mes-row">
                    <h3>Задачи по линиям</h3>
                    {availableLines.length > 0 && (
                      <button
                        type="button"
                        className="mes-link"
                        onClick={() => {
                          setGenerate(
                            selectedLines.length === availableLines.length
                              ? []
                              : availableLines,
                          );
                          setDirty(true);
                        }}
                      >
                        {selectedLines.length === availableLines.length
                          ? "Снять выделение"
                          : "Выбрать все"}
                      </button>
                    )}
                  </div>
                  <small>
                    Выберите линии и отметьте одного или нескольких исполнителей
                    для каждой задачи.
                  </small>
                  <div className="mes-assignments">
                    {workshopLines.map((line) => {
                      const existing = existingTasks.filter(
                        (t) => t.line === line,
                      );
                      const selected = selectedLines.includes(line);
                      return (
                        <div key={line} className="mes-assignment">
                          <label>
                            <input
                              type="checkbox"
                              checked={!!existing.length || selected}
                              disabled={!!existing.length}
                              onChange={(e) =>
                                setGenerate(
                                  e.target.checked
                                    ? [...generate, line]
                                    : generate.filter((v) => v !== line),
                                )
                              }
                            />
                            {line}
                          </label>
                          {existing.length > 0 ? (
                            <small>
                              Уже создано ·{" "}
                              {[
                                ...new Set(existing.flatMap(taskAssignees)),
                              ].join(", ") || "Без исполнителей"}
                            </small>
                          ) : selected ? (
                            <Assignees
                              line={line}
                              crew={crew}
                              orderOwner={owner}
                              value={assignments[line]}
                              change={(next) => assign(line, next)}
                              inherit={() => assign(line)}
                            />
                          ) : (
                            <button
                              className="mes-enable-line"
                              type="button"
                              aria-label={"Добавить задачу · " + line}
                              onClick={() => {
                                setGenerate([...generate, line]);
                                setDirty(true);
                              }}
                            >
                              Добавить задачу
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                  {selectedLines.length > 0 && (
                    <small>
                      Новых задач · {selectedLines.length}. Количество и срок
                      будут взяты из партии.
                    </small>
                  )}
                </section>
              )}
              {!!device?.steps?.length &&
                (status === "active" || status === "done") && (
                  <section className="mes-span mes-steps" key={device.id}>
                    <h3>Этапы партии</h3>
                    {device.steps.map((step, i) => (
                      <label key={i}>
                        <input
                          type="checkbox"
                          name="checks"
                          value={i}
                          defaultChecked={record.value.checks?.includes(i)}
                        />
                        {step}
                      </label>
                    ))}
                  </section>
                )}
              {device && status !== "cancelled" && (
                <div className="mes-span mes-info">
                  {snapshot
                    ? "Состав партии зафиксирован при запуске."
                    : "При запуске сохранится текущая спецификация."}
                  {device.lines.length === 0 ? (
                    " Заполните состав модели перед сборкой."
                  ) : (
                    <div>
                      {device.lines.map((l) => {
                        const { part, stock } = inv.parts.get(l.partId)!;
                        const need =
                          l.amount *
                          Math.max(
                            0,
                            Number(quantity) - record.value.completed,
                          );
                        const shortage = need - stock;
                        return (
                          <span
                            key={l.partId}
                            className={shortage > 0 ? "mes-short" : ""}
                          >
                            {part.name} · нужно {amount(need)} из{" "}
                            {amount(stock)} {part.unit}
                            {shortage > 0
                              ? " · не хватает " + amount(shortage)
                              : ""}
                          </span>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </>
          )}
          {record.kind === "shipments" && (
            <>
              <label>
                Плановая дата доставки
                <input
                  type="date"
                  name="eta"
                  min={dueDate}
                  defaultValue={record.value.eta}
                />
              </label>
              {["sent", "delivered"].includes(status) && (
                <label>
                  Фактическая отгрузка
                  <input
                    type="date"
                    name="sentDate"
                    required
                    value={sent}
                    onChange={(e) => setSent(e.target.value)}
                  />
                </label>
              )}
              {status === "delivered" && (
                <label>
                  Фактическая доставка
                  <input
                    type="date"
                    name="deliveredDate"
                    required
                    min={sent}
                    value={delivered}
                    onChange={(e) => setDelivered(e.target.value)}
                  />
                </label>
              )}
              <label>
                Контактное лицо
                <input
                  name="contact"
                  maxLength={180}
                  defaultValue={record.value.contact}
                />
              </label>
              <label>
                Телефон
                <input
                  type="tel"
                  name="phone"
                  maxLength={80}
                  defaultValue={record.value.phone}
                />
              </label>
              <label>
                Электронная почта
                <input
                  type="email"
                  name="email"
                  maxLength={254}
                  defaultValue={record.value.email}
                />
              </label>
              <label>
                Транспорт
                <input
                  name="vehicle"
                  placeholder="Марка, госномер"
                  maxLength={160}
                  defaultValue={record.value.vehicle}
                />
              </label>
              <label>
                Водитель / перевозчик
                <input
                  name="carrier"
                  maxLength={220}
                  defaultValue={record.value.carrier}
                />
              </label>
              <label>
                Накладная или трек-номер
                <input
                  name="tracking"
                  defaultValue={record.value.tracking}
                  maxLength={160}
                />
              </label>
              {order && (
                <p className="mes-span mes-info">
                  Готово к отгрузке из партии «{order.order.name}» — {available}{" "}
                  шт.
                </p>
              )}
              <label className="mes-span">
                Адрес доставки
                <input
                  name="address"
                  defaultValue={record.value.address}
                  maxLength={500}
                />
              </label>
              <label className="mes-span">
                Серийные номера
                <textarea
                  name="serials"
                  defaultValue={record.value.serials}
                  rows={2}
                  placeholder="По одному на строку или через запятую"
                />
              </label>
            </>
          )}
          {record.kind === "guides" && (
            <>
              <label className="mes-span">
                Текст инструкции
                <textarea
                  name="body"
                  rows={10}
                  maxLength={160000}
                  defaultValue={record.value.body}
                  placeholder="Опишите шаги, инструменты и критерии проверки"
                />
              </label>
              <label className="mes-span">
                Ссылка на документ или чертёж
                <input
                  type="url"
                  name="link"
                  defaultValue={record.value.link}
                  placeholder="https://"
                  maxLength={1800}
                />
              </label>
            </>
          )}
          {record.kind === "devices" && (
            <label className="mes-span">
              Этапы производства
              <textarea
                name="steps"
                defaultValue={record.value.steps?.join("\n")}
                rows={3}
                maxLength={15000}
                placeholder="Каждый этап с новой строки. В партии их можно отмечать по мере выполнения."
              />
            </label>
          )}
          {"lines" in value && (
            <Lines
              inv={inv}
              onChange={() => setDirty(true)}
              initial={value.lines}
              required={kind === "receipts"}
            />
          )}
          <label className="mes-span">
            Примечание
            <textarea
              name="notes"
              rows={2}
              maxLength={9000}
              defaultValue={value.notes}
            />
          </label>
          {supportsFiles && (
            <FileEditor
              files={files}
              onChange={(next) => {
                setDirty(true);
                setFiles(next);
              }}
            />
          )}
        </fieldset>
        {removing && (
          <div className="mes-confirm">
            <TriangleAlert size={20} />
            Удалить запись «{value.name}»? Склад и план будут пересчитаны.
          </div>
        )}
        {conflict ? (
          <div className="mes-alert" role="alert">
            Данные изменились во время редактирования.{" "}
            {continueEditing ? (
              <button
                type="button"
                onClick={() => {
                  setError("");
                  continueEditing();
                }}
              >
                Проверить и продолжить с моими правками
              </button>
            ) : (
              <button type="button" onClick={reload}>
                Открыть актуальную версию заново
              </button>
            )}
          </div>
        ) : (
          error && (
            <div className="mes-alert" role="alert">
              {error}
            </div>
          )
        )}
        <div className="mes-actions">
          {isEdit && !removing && (
            <button
              type="button"
              className="mes-btn danger"
              disabled={busy}
              onClick={() => {
                setError("");
                setRemoving(true);
              }}
            >
              <Trash2 size={15} />
              Удалить
            </button>
          )}
          <button
            className="mes-btn"
            type="button"
            disabled={busy}
            onClick={() => (removing ? setRemoving(false) : dismiss())}
          >
            Отмена
          </button>
          <button
            className={"mes-btn " + (removing ? "remove" : "primary")}
            disabled={busy || conflict}
            type="submit"
          >
            {busy
              ? "Сохранение…"
              : removing
                ? "Подтвердить удаление"
                : "Сохранить"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
