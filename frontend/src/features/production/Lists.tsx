import { useState, type ReactNode } from "react";
import {
  ChevronRight,
  ClipboardList,
  Search,
  X,
  Plus,
  PackageOpen,
} from "lucide-react";
import { dayLabel, dateKey } from "../../shared/api";
import {
  amount,
  byDate,
  byName,
  choices,
  collection,
  statuses,
  type Inventory,
  type Kind,
  type Open,
  type OpenRecord,
  type Order,
  type Tab,
} from "./model";
import { Badge } from "./Details";

export interface ViewProps {
  inv: Inventory;
  open: Open;
  add: (kind: Kind) => void;
  canWrite: boolean;
}

function Grid({
  columns,
  children,
}: {
  columns: string[];
  children: ReactNode;
}) {
  return (
    <div className="mes-scroll">
      <table className="mes-table">
        <thead>
          <tr>
            {columns.map((label) => (
              <th key={label}>{label}</th>
            ))}
            <th aria-label="Подробнее" />
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}
function LineRow({
  open,
  record,
  extra,
  children,
}: {
  open: Open;
  record: OpenRecord;
  extra?: string;
  children: ReactNode;
}) {
  return (
    <tr onClick={() => open(record)}>
      <td>
        <button className="mes-link">{record.value.name}</button>
        {extra && <small>{extra}</small>}
      </td>
      {children}
      <td>
        <ChevronRight size={15} />
      </td>
    </tr>
  );
}
export function OrderTable({
  inv,
  open,
  rows,
  compact = false,
}: {
  inv: Inventory;
  open: Open;
  rows: Order[];
  compact?: boolean;
}) {
  return (
    <Grid
      columns={
        compact
          ? ["Партия", "Срок", "Сборка", "Статус"]
          : ["Партия", "Ответственный", "Срок", "Сборка", "На складе", "Статус"]
      }
    >
      {rows.map((o) => (
        <LineRow
          key={o.id}
          open={open}
          record={{ kind: "orders", value: o }}
          extra={[o.project, inv.model(o)?.name].filter(Boolean).join(" · ")}
        >
          {!compact && <td>{o.owner || "—"}</td>}
          <td
            className={
              o.date < dateKey() && ["planned", "active"].includes(o.status)
                ? "mes-short"
                : ""
            }
          >
            {dayLabel(o.date)}
          </td>
          <td>
            <div className="mes-progress">
              <span>
                {o.completed} / {o.quantity}
              </span>
              <progress max={o.quantity} value={o.completed} />
            </div>
          </td>
          {!compact && (
            <td>{o.completed - inv.orders.get(o.id)!.shipped} шт.</td>
          )}
          <td>
            <Badge status={o.status} />
          </td>
        </LineRow>
      ))}
    </Grid>
  );
}
export function Activity({
  inv,
  open,
  limit,
  search = "",
}: {
  inv: Inventory;
  open: Open;
  limit?: number;
  search?: string;
}) {
  const events = inv.board.activity
    .filter((e) =>
      [e.name, e.author, collection[e.kind].single, e.detail]
        .join(" ")
        .toLowerCase()
        .includes(search),
    )
    .slice(0, limit);
  return (
    <div className="mes-events">
      {events.map((event, i) => {
        const value = inv.board[event.kind].find((v) => v.id === event.id);
        const action = (
          {
            create: "Создание",
            edit: "Изменение",
            remove: "Удаление",
          } as Record<string, string>
        )[event.action];
        return (
          <button
            key={event.at + i}
            disabled={!value}
            onClick={() =>
              value && open({ kind: event.kind, value } as OpenRecord)
            }
          >
            <span className={"mes-dot " + event.action} />
            <span>
              <strong>{event.name}</strong>
              <small>
                {[
                  action,
                  collection[event.kind].single,
                  event.detail,
                  event.author,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </small>
            </span>
            <time>
              {new Date(event.at).toLocaleString("ru-RU", {
                day: "2-digit",
                month: "short",
                hour: "2-digit",
                minute: "2-digit",
              })}
            </time>
          </button>
        );
      })}
      {!events.length && (
        <p className="mes-muted">
          {search
            ? "Нет совпадений"
            : "Здесь появятся изменения с именем автора и временем записи."}
        </p>
      )}
    </div>
  );
}
const help: Record<Kind, string> = {
  tasks: "Создайте задачу для производственной линии.",
  parts: "Добавьте первую деталь и укажите начальный остаток.",
  devices: "Создайте модель и укажите состав на одно устройство.",
  orders: "Запланируйте партию, выберите устройство, срок и ответственного.",
  receipts: "Зарегистрируйте ожидаемую или уже принятую поставку.",
  shipments: "Выберите партию и укажите количество и получателя.",
  guides:
    "Сохраните инструкцию для конкретной модели или для всего производства.",
};
export function ListView({
  inv,
  open,
  add,
  canWrite,
  tab,
  filter,
}: {
  tab: Exclude<Tab, "overview" | "devices" | "stock" | "tasks" | "team">;
  filter: string;
} & ViewProps) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const q = query.toLowerCase().trim();
  const options =
    tab === "orders" || tab === "receipts" || tab === "shipments"
      ? choices[tab].map((s) => [s, statuses[s]])
      : tab === "parts"
        ? [
            ["missing", "Дефицит"],
            ["buy", "К закупке"],
          ]
        : tab === "guides"
          ? [
              ["general", "Общие"],
              ...inv.board.devices.map((d) => [d.id, d.name]),
            ]
          : [];
  const board = inv.board;
  const match = (...values: (string | undefined)[]) =>
    values.join(" ").toLowerCase().includes(q);
  const linesMatch = (lines: { partId: string }[]) =>
    lines.some((l) => {
      const p = inv.parts.get(l.partId)?.part;
      return match(p?.name, p?.code);
    });
  const status = (s: string) => !filter || filter === s;
  function rows() {
    switch (tab) {
      case "activity":
        return <Activity inv={inv} open={open} search={q} />;
      case "parts": {
        const items = inv.items
          .filter(
            ({ part: p, missing, buy }) =>
              (!category || p.category === category) &&
              match(p.name, p.code, p.location, p.category, p.notes) &&
              (!filter || (filter === "missing" ? missing : buy) > 0),
          )
          .sort((a, b) => byName(a.part, b.part));
        return (
          !!items.length && (
            <Grid
              columns={[
                "Деталь",
                "Категория",
                "Хранение",
                "На складе",
                "По норме",
                "Под план",
                "Ожидается",
                "К закупке",
              ]}
            >
              {items.map(
                ({ part: p, stock, needed, expected, buy, missing, used }) => (
                  <LineRow
                    key={p.id}
                    open={open}
                    record={{ kind: "parts", value: p }}
                    extra={p.code}
                  >
                    <td>{p.category || "—"}</td>
                    <td>{p.location || "—"}</td>
                    <td className={missing ? "mes-short" : ""}>
                      {amount(stock)} {p.unit}
                    </td>
                    <td title="Списано при выпуске по спецификации">
                      {amount(used)}
                    </td>
                    <td>{amount(needed)}</td>
                    <td>{amount(expected)}</td>
                    <td className={buy ? "mes-short" : ""}>
                      {buy ? amount(buy) + " " + p.unit : "—"}
                    </td>
                  </LineRow>
                ),
              )}
            </Grid>
          )
        );
      }
      case "orders": {
        const orders = board.orders
          .filter(
            (o) =>
              status(o.status) &&
              match(
                o.name,
                inv.model(o)?.name,
                inv.model(o)?.code,
                o.owner,
                o.project,
                o.notes,
              ),
          )
          .sort(byDate);
        return (
          !!orders.length && <OrderTable inv={inv} open={open} rows={orders} />
        );
      }
      case "receipts": {
        const receipts = board.receipts
          .filter(
            (r) =>
              status(r.status) &&
              (match(r.name, r.code, r.notes) || linesMatch(r.lines)),
          )
          .sort((a, b) => byDate(b, a));
        return (
          !!receipts.length && (
            <Grid columns={["Поставщик", "Состав", "Дата", "Статус"]}>
              {receipts.map((r) => (
                <LineRow
                  key={r.id}
                  open={open}
                  record={{ kind: "receipts", value: r }}
                  extra={r.code}
                >
                  <td>
                    {inv.parts.get(r.lines[0].partId)?.part.name}
                    {r.lines.length > 1 ? " +" + (r.lines.length - 1) : ""}
                  </td>
                  <td>{dayLabel(r.date)}</td>
                  <td>
                    <Badge status={r.status} />
                  </td>
                </LineRow>
              ))}
            </Grid>
          )
        );
      }
      case "shipments": {
        const shipments = board.shipments
          .filter((s) => {
            const o = inv.orders.get(s.orderId)!.order;
            return (
              status(s.status) &&
              match(
                s.name,
                s.tracking,
                s.phone,
                s.contact,
                s.email,
                s.vehicle,
                s.carrier,
                o.project,
                board.tasks.find((t) => t.id === s.taskId)?.name,
                s.serials,
                s.address,
                s.notes,
                o.name,
                inv.model(o)?.name,
              )
            );
          })
          .sort((a, b) => byDate(b, a));
        return (
          !!shipments.length && (
            <Grid
              columns={["Получатель", "Партия", "Количество", "Дата", "Статус"]}
            >
              {shipments.map((s) => {
                const o = inv.orders.get(s.orderId)!.order;
                return (
                  <LineRow
                    key={s.id}
                    open={open}
                    record={{ kind: "shipments", value: s }}
                    extra={[s.address, s.phone || s.contact, s.tracking]
                      .filter(Boolean)
                      .join(" · ")}
                  >
                    <td>
                      {o.name}
                      <small>{inv.model(o)?.name}</small>
                    </td>
                    <td>{s.quantity} шт.</td>
                    <td>{dayLabel(s.date)}</td>
                    <td>
                      <Badge status={s.status} />
                    </td>
                  </LineRow>
                );
              })}
            </Grid>
          )
        );
      }
      case "guides": {
        const guides = board.guides
          .filter(
            (g) =>
              status(g.deviceId || "general") &&
              match(
                g.name,
                g.version,
                g.body,
                g.notes,
                board.devices.find((d) => d.id === g.deviceId)?.name,
              ),
          )
          .sort(byName);
        return (
          !!guides.length && (
            <Grid columns={["Инструкция", "Устройство", "Версия"]}>
              {guides.map((g) => (
                <LineRow
                  key={g.id}
                  open={open}
                  record={{ kind: "guides", value: g }}
                  extra={g.body.slice(0, 78)}
                >
                  <td>
                    {board.devices.find((d) => d.id === g.deviceId)?.name ||
                      "Все модели"}
                  </td>
                  <td>{g.version || "—"}</td>
                </LineRow>
              ))}
            </Grid>
          )
        );
      }
    }
  }
  const content = rows();
  const prerequisite =
    tab === "orders" && !board.devices.length
      ? "devices"
      : tab === "shipments" && !board.orders.length
        ? "orders"
        : tab === "receipts" && !board.parts.length
          ? "parts"
          : null;
  return (
    <section className="mes-panel">
      <div className="mes-tools">
        <label className="mes-search">
          <Search size={16} />
          <input
            aria-label="Поиск по разделу"
            placeholder={
              tab === "shipments"
                ? "Поиск по получателю, партии, серийному номеру"
                : tab === "parts"
                  ? "Название, артикул или ячейка"
                  : "Поиск по разделу"
            }
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          {query && (
            <button aria-label="Очистить поиск" onClick={() => setQuery("")}>
              <X size={15} />
            </button>
          )}
        </label>
        {tab === "parts" && (
          <select
            aria-label="Категория деталей"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
          >
            <option value="">Все категории</option>
            {[
              ...new Set(
                [...board.parts.map((p) => p.category), category].filter(
                  Boolean,
                ),
              ),
            ]
              .sort()
              .map((cat) => (
                <option key={cat}>{cat}</option>
              ))}
          </select>
        )}
        {!!options.length && (
          <select
            aria-label="Фильтр"
            value={filter}
            onChange={(e) =>
              (location.hash =
                "production/" +
                tab +
                (e.target.value ? "/" + e.target.value : ""))
            }
          >
            <option value="">
              {tab === "guides"
                ? "Все устройства"
                : tab === "parts"
                  ? "Все позиции"
                  : "Все статусы"}
            </option>
            {options.map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
        )}
      </div>
      {content || (
        <div className="mes-empty">
          {query || filter || category ? (
            <>
              <PackageOpen size={32} />
              <h3>Ничего не найдено</h3>
              <button
                className="mes-btn"
                onClick={() => {
                  setQuery("");
                  location.hash = "production/" + tab;
                }}
              >
                Сбросить фильтры
              </button>
            </>
          ) : (
            tab !== "activity" && (
              <>
                <ClipboardList size={32} />
                <h3>Пока нет записей</h3>
                <p>{prerequisite ? help[prerequisite] : help[tab]}</p>
                {canWrite && (
                  <button
                    className="mes-btn soft"
                    onClick={() => add(prerequisite || tab)}
                  >
                    <Plus size={16} />
                    {collection[prerequisite || tab].add}
                  </button>
                )}
              </>
            )
          )}
        </div>
      )}
    </section>
  );
}
