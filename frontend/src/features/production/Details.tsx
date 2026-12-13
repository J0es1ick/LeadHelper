import { Operations, Trace, type PostOperation } from "./Operations";
import { ProjectDocs } from "./ProjectDocs";
import { Gallery } from "./Media";
import { DeviceReference } from "./DeviceCatalog";
import { useState, type ReactNode } from "react";
import { ArrowUpRight, ChevronRight, Pencil, Plus } from "lucide-react";
import { Modal } from "../../shared/ui";
import { dateKey, dayLabel } from "../../shared/api";
import {
  amount,
  collection,
  createRecord,
  deviceLabel,
  statuses,
  taskAssignees,
  taskDone,
  orderUsage,
  type Inventory,
  type Open,
  type OpenRecord,
} from "./model";

export function Badge({ status }: { status: string }) {
  return (
    <span className={"mes-badge " + status}>{statuses[status] ?? status}</span>
  );
}
function Fact({ label, children }: { label: string; children?: ReactNode }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{children || children === 0 ? children : "—"}</dd>
    </div>
  );
}
function Related({ label, children }: { label: string; children: ReactNode }) {
  return (
    <section className="mes-related">
      <h3>{label}</h3>
      {children}
    </section>
  );
}
export function Details({
  inv,
  record,
  post,
  open,
  close,
  canWrite,
}: {
  inv: Inventory;
  record: OpenRecord;
  post: PostOperation;
  open: Open;
  close: () => void;
  canWrite: boolean;
}) {
  const { kind, value } = record;
  const [count, setCount] = useState("1");
  const board = inv.board;
  const model =
    record.kind === "orders"
      ? inv.model(record.value)
      : record.kind === "devices"
        ? record.value
        : undefined;
  const usage =
    record.kind === "orders" ? orderUsage(inv, record.value) : undefined;
  const lines =
    record.kind === "receipts" ? record.value.lines : (usage ?? model?.lines);
  const multiple =
    record.kind === "orders"
      ? record.value.status === "cancelled"
        ? 0
        : record.value.quantity - record.value.completed
      : record.kind === "devices"
        ? Math.min(100000, Math.max(1, Math.trunc(Number(count))))
        : 1;
  const item = inv.parts.get(value.id);
  const batch = inv.orders.get(value.id);
  const shipmentOrder =
    record.kind === "shipments" || record.kind === "tasks"
      ? inv.orders.get(record.value.orderId)?.order
      : undefined;
  const project = batch?.order ?? shipmentOrder;
  const linkedModel =
    model ??
    (shipmentOrder
      ? inv.model(shipmentOrder)
      : record.kind === "tasks"
        ? board.devices.find((d) => d.id === record.value.deviceId)
        : undefined);
  const task =
    record.kind === "shipments"
      ? board.tasks.find((t) => t.id === record.value.taskId)
      : undefined;
  const linkedTasks = board.tasks.filter((t) =>
    kind === "orders"
      ? t.orderId === value.id
      : kind === "devices" && t.deviceId === value.id,
  );
  const guides = linkedModel
    ? board.guides.filter((g) => g.deviceId === linkedModel.id || !g.deviceId)
    : [];
  const shipments = board.shipments.filter(
    (s) => s.orderId === value.id || s.taskId === value.id,
  );
  const models = board.devices.filter((d) =>
    d.lines.some((line) => line.partId === value.id),
  );
  const purchases = board.receipts.filter((r) =>
    r.lines.some((l) => l.partId === value.id),
  );
  const orders = board.orders.filter((o) => o.deviceId === value.id);
  function related(row: OpenRecord, description?: string) {
    return (
      <button key={row.value.id} onClick={() => open(row)}>
        <span>
          {row.value.name}
          <small>{description}</small>
        </span>
        <ChevronRight size={16} />
      </button>
    );
  }
  function addRelated(
    target: "tasks" | "orders" | "shipments" | "receipts" | "guides",
  ) {
    const row = createRecord(target, dateKey());
    if (row.kind === "orders" || row.kind === "guides")
      row.value.deviceId = value.id;
    if (row.kind === "shipments") {
      row.value.orderId = project?.id || "";
      if (kind === "tasks") row.value.taskId = value.id;
    }
    if (row.kind === "tasks" && linkedModel) {
      row.value.deviceId = linkedModel.id;
      if (project) {
        row.value.orderId = project.id;
        row.value.date = project.date;
        row.value.owner = project.owner;
        row.value.quantity = project.quantity;
      }
    }
    if (row.kind === "receipts" && item)
      row.value.lines = [
        { partId: value.id, amount: item.buy || item.missing || 1000 },
      ];
    open(row, true);
  }
  return (
    <Modal title={value.name} wide className="mes-modal" onClose={close}>
      <div className="mes-detail">
        <div className="mes-row">
          <h3>{collection[kind].single}</h3>
          {"status" in value && <Badge status={value.status} />}
        </div>
        <dl className="mes-facts">
          {"code" in value && (
            <Fact
              label={
                kind === "parts"
                  ? "Артикул"
                  : kind === "receipts"
                    ? "Документ"
                    : "Код"
              }
            >
              {value.code}
            </Fact>
          )}
          {"version" in value && <Fact label="Версия">{value.version}</Fact>}
          {item && (
            <>
              <Fact label="Категория">{item.part.category}</Fact>
              <Fact label="Хранение">{item.part.location}</Fact>
              <Fact label="На складе">
                {amount(item.stock)} {item.part.unit}
              </Fact>
              <Fact label="Под план">
                {amount(item.needed)} {item.part.unit}
              </Fact>
              <Fact label="Ожидается">
                {amount(item.expected)} {item.part.unit}
              </Fact>
              <Fact label="К закупке">
                {amount(item.buy)} {item.part.unit}
              </Fact>
              <Fact label="Начальный остаток">
                {amount(item.part.opening)} {item.part.unit}
              </Fact>
              <Fact label="По нормам сборки">
                {amount(item.used)} {item.part.unit}
              </Fact>
              <Fact label="Ручные операции">
                {item.adjusted > 0 ? "+" : ""}
                {amount(item.adjusted)} {item.part.unit}
              </Fact>
            </>
          )}
          {record.kind === "guides" && (
            <Fact label="Устройство">
              {board.devices.find((d) => d.id === record.value.deviceId)
                ?.name || "Все модели"}
            </Fact>
          )}
          {record.kind === "orders" && batch && (
            <>
              <Fact
                label={record.value.snapshot ? "Модель при запуске" : "Модель"}
              >
                {deviceLabel(model)}
              </Fact>
              <Fact label="Ответственный">{record.value.owner}</Fact>
              <Fact label="Начало">{dayLabel(record.value.start)}</Fact>
              <Fact label="Собрано">
                {record.value.completed} из {record.value.quantity}
              </Fact>
              <Fact label="Отгружено">{batch.shipped} шт.</Fact>
              <Fact label="На складе">
                {record.value.completed - batch.shipped} шт.
              </Fact>
            </>
          )}
          {project?.project && <Fact label="Проект">{project.project}</Fact>}
          {record.kind === "tasks" && (
            <>
              <Fact label="Линия">{record.value.line}</Fact>
              <Fact label="Исполнители">
                {taskAssignees(record.value).join(", ") || "Не назначено"}
              </Fact>
              <Fact label="Выполнено на линии">
                {taskDone(record.value)} из {record.value.quantity} шт.
              </Fact>
              <Fact label="Модель">{linkedModel?.name}</Fact>
              {(
                [
                  ["Создана", record.value.createdAt],
                  ["Начата", record.value.startedAt],
                  ["Выполнена", record.value.finishedAt],
                ] as const
              ).map(
                ([name, at]) =>
                  at && (
                    <Fact key={name} label={name}>
                      {new Date(at).toLocaleString("ru-RU")}
                    </Fact>
                  ),
              )}
            </>
          )}
          {"date" in value && (
            <Fact
              label={
                kind === "orders"
                  ? "Срок сборки"
                  : kind === "tasks"
                    ? "Срок выполнения"
                    : kind === "shipments"
                      ? "Отгрузка по плану"
                      : "Дата"
              }
            >
              {dayLabel(value.date, {
                day: "numeric",
                month: "long",
                year: "numeric",
              })}
            </Fact>
          )}
          {record.kind === "shipments" && (
            <>
              <Fact label="Количество">{record.value.quantity} шт.</Fact>
              <Fact label="Устройство">{linkedModel?.name}</Fact>
              <Fact label="Контактное лицо">{record.value.contact}</Fact>
              <Fact label="Телефон">{record.value.phone}</Fact>
              <Fact label="Электронная почта">{record.value.email}</Fact>
              <Fact label="Транспорт">{record.value.vehicle}</Fact>
              <Fact label="Водитель / перевозчик">{record.value.carrier}</Fact>
              {(
                [
                  ["Доставка по плану", record.value.eta],
                  ["Отправлено", record.value.sentDate],
                  ["Доставлено", record.value.deliveredDate],
                ] as const
              ).map(
                ([label, date]) =>
                  date && (
                    <Fact key={label} label={label}>
                      {dayLabel(date, {
                        day: "numeric",
                        month: "long",
                        year: "numeric",
                      })}
                    </Fact>
                  ),
              )}
              <Fact label="Адрес">{record.value.address}</Fact>
              <Fact label="Накладная или трек">{record.value.tracking}</Fact>
              <Fact label="Серийные номера">{record.value.serials}</Fact>
            </>
          )}
        </dl>
        {canWrite && board.movements && (item || batch) && (
          <Operations
            inv={inv}
            part={item?.part}
            order={batch?.order}
            post={post}
          />
        )}
        {item && <Trace inv={inv} part={item.part} open={open} />}
        <Gallery files={value.files} />
        {task && (
          <Related label="Задача">
            {related(
              { kind: "tasks", value: task },
              task.line + " · " + statuses[task.status],
            )}
          </Related>
        )}
        {!!linkedTasks.length && (
          <Related label={"Задачи по линиям · " + linkedTasks.length}>
            {linkedTasks.map((t) =>
              related(
                { kind: "tasks", value: t },
                [
                  t.line,
                  statuses[t.status],
                  taskDone(t) + " из " + t.quantity + " шт.",
                  taskAssignees(t).join(", "),
                  dayLabel(t.date),
                ]
                  .filter(Boolean)
                  .join(" · "),
              ),
            )}
          </Related>
        )}
        {record.kind === "guides" && (
          <>
            {record.value.body && (
              <div className="mes-instruction">{record.value.body}</div>
            )}
            {record.value.link && (
              <a
                className="mes-btn soft"
                href={record.value.link}
                rel="noreferrer"
                target="_blank"
              >
                Открыть документ
                <ArrowUpRight size={16} />
              </a>
            )}
          </>
        )}
        {value.notes && kind !== "devices" && (
          <p className="mes-note">{value.notes}</p>
        )}
        {!!model?.steps?.length && (
          <section className="mes-steps">
            <h3>
              Этапы производства{" "}
              {record.kind === "orders" &&
                " · " +
                  (record.value.checks?.length || 0) +
                  " из " +
                  model.steps.length}
            </h3>
            {model.steps.map((step, i) => (
              <div key={i}>
                {record.kind === "orders" ? (
                  <input
                    aria-label={step}
                    type="checkbox"
                    disabled
                    checked={!!record.value.checks?.includes(i)}
                  />
                ) : (
                  <span>{i + 1}.</span>
                )}
                {step}
              </div>
            ))}
          </section>
        )}
        {lines && (
          <section>
            <div className="mes-row">
              <h3>
                {kind === "receipts"
                  ? "Состав поставки"
                  : kind === "orders"
                    ? "Состав партии"
                    : "Расчёт комплектующих"}
              </h3>
              {kind === "devices" && lines.length > 0 && (
                <label className="mes-count">
                  Устройств
                  <input
                    type="number"
                    min={1}
                    max={100000}
                    value={count}
                    onChange={(e) => setCount(e.target.value)}
                    onBlur={() => setCount(String(multiple))}
                  />
                </label>
              )}
            </div>
            {lines.length === 0 ? (
              <p className="mes-muted">
                {kind === "devices" && canWrite
                  ? "Укажите детали и расход на одно устройство в разделе «Изменить»."
                  : "Спецификация пока пустая"}
              </p>
            ) : (
              <div className="mes-scroll">
                <table className="mes-table mini">
                  <thead>
                    <tr>
                      <th>Деталь</th>
                      {kind !== "receipts" && <th>На 1 шт.</th>}
                      {usage && <th>Списано</th>}
                      <th>
                        {kind === "orders"
                          ? "Ещё нужно"
                          : kind === "devices"
                            ? "Нужно"
                            : "Количество"}
                      </th>
                      {kind !== "receipts" && (
                        <>
                          <th>На складе</th>
                          <th>Не хватает</th>
                        </>
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {lines.map((l, i) => {
                      const { part, stock } = inv.parts.get(l.partId)!;
                      const needed = l.amount * multiple;
                      return (
                        <tr key={l.partId}>
                          <td>
                            <button
                              className="mes-link"
                              onClick={() =>
                                open({ kind: "parts", value: part })
                              }
                            >
                              {part.name}
                            </button>
                            <small>{part.code}</small>
                          </td>
                          {kind !== "receipts" && (
                            <td data-field="На 1 шт.">{amount(l.amount)}</td>
                          )}
                          {usage && (
                            <td data-field="Списано">
                              {amount(usage[i].used)} {part.unit}
                            </td>
                          )}
                          <td
                            data-field={
                              kind === "orders"
                                ? "Ещё нужно"
                                : kind === "devices"
                                  ? "Нужно"
                                  : "Количество"
                            }
                          >
                            {amount(needed)} {part.unit}
                          </td>
                          {kind !== "receipts" && (
                            <>
                              <td data-field="На складе">{amount(stock)}</td>
                              <td
                                data-field="Не хватает"
                                className={stock < needed ? "mes-short" : ""}
                              >
                                {stock < needed ? amount(needed - stock) : "—"}
                              </td>
                            </>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}
        {kind === "devices" && value.notes && (
          <DeviceReference notes={value.notes} />
        )}
        {batch && <Trace inv={inv} order={batch.order} open={open} />}
        {shipmentOrder && (
          <Related label="Партия">
            {related(
              { kind: "orders", value: shipmentOrder },
              deviceLabel(inv.model(shipmentOrder)),
            )}
          </Related>
        )}
        {linkedModel && <ProjectDocs device={linkedModel} order={project} />}
        {!!guides.length && (
          <Related label="Инструкции">
            {guides.map((g) =>
              related({ kind: "guides", value: g }, g.version),
            )}
          </Related>
        )}
        {!!orders.length && (
          <Related label="Партии">
            {orders.map((o) =>
              related({ kind: "orders", value: o }, statuses[o.status]),
            )}
          </Related>
        )}
        {!!models.length && (
          <Related label="Используется в устройствах">
            {models.map((d) =>
              related(
                { kind: "devices", value: d },
                [
                  d.code,
                  amount(d.lines.find((l) => l.partId === value.id)!.amount) +
                    " " +
                    item?.part.unit +
                    " на устройство",
                ]
                  .filter(Boolean)
                  .join(" · "),
              ),
            )}
          </Related>
        )}
        {!!purchases.length && (
          <Related label="Поставки">
            {purchases.map((r) =>
              related(
                { kind: "receipts", value: r },
                statuses[r.status] + " · " + dayLabel(r.date),
              ),
            )}
          </Related>
        )}
        {!!shipments.length && (
          <Related label="Отгрузки">
            {shipments.map((s) =>
              related(
                { kind: "shipments", value: s },
                statuses[s.status] + " · " + s.quantity + " шт.",
              ),
            )}
          </Related>
        )}
      </div>
      {canWrite && (
        <div className="mes-actions">
          {kind === "devices" && (
            <>
              <button
                className="mes-btn soft"
                onClick={() => addRelated("orders")}
              >
                <Plus size={16} />
                Партия
              </button>
              <button
                className="mes-btn soft"
                onClick={() => addRelated("guides")}
              >
                <Plus size={16} />
                Инструкция
              </button>
            </>
          )}
          {(kind === "devices" ||
            (batch && ["planned", "active"].includes(batch.order.status))) && (
            <button
              className="mes-btn soft"
              onClick={() => addRelated("tasks")}
            >
              <Plus size={15} />
              Задача
            </button>
          )}
          {record.kind === "tasks" &&
            shipmentOrder &&
            record.value.status !== "cancelled" &&
            shipmentOrder.status !== "cancelled" && (
              <button
                className="mes-btn soft"
                onClick={() => addRelated("shipments")}
              >
                <Plus size={15} />
                Отгрузка
              </button>
            )}
          {batch &&
            batch.order.status !== "cancelled" &&
            batch.shipped + batch.reserved < batch.order.quantity && (
              <button
                className="mes-btn soft"
                onClick={() => addRelated("shipments")}
              >
                <Plus size={16} />
                Отгрузка
              </button>
            )}
          {item && (
            <button
              className="mes-btn soft"
              onClick={() => addRelated("receipts")}
            >
              <Plus size={16} />
              Поставка
            </button>
          )}
          <button
            className="mes-btn primary"
            onClick={() => open(record, true)}
          >
            <Pencil size={15} />
            Изменить
          </button>
        </div>
      )}
    </Modal>
  );
}
