import { useState, useRef, useEffect, type FormEvent } from "react";
import { ArrowDownUp, PackageCheck, ChevronRight } from "lucide-react";
import {
  amount,
  byName,
  isOpen,
  isWhole,
  partHistory,
  type Inventory,
  type Order,
  type Part,
  type Open,
  type Movement,
} from "./model";

export type PostOperation = (
  kind: "orders" | "adjustments",
  id: string,
  data: unknown,
  revision: string,
) => Promise<void>;
type Context = { inv: Inventory; order?: Order; part?: Part };
function stamp(m: Movement) {
  return m.at
    ? [
        new Date(m.at).toLocaleString("ru-RU", {
          day: "2-digit",
          month: "short",
          year: "numeric",
          hour: "2-digit",
          minute: "2-digit",
        }),
        m.author,
      ]
        .filter(Boolean)
        .join(" · ")
    : "До начала учёта движений";
}
const signed = (n: number) => (n > 0 ? "+" : "") + amount(n);
function description(m: Movement) {
  if (m.kind === "adjustments") return m.reason;
  if (m.kind === "parts") return "Начальный остаток";
  if (m.kind === "receipts") return "Поставка · " + m.name;
  return (
    "Партия " +
    m.name +
    " · " +
    (m.quantity! > 0 ? "+" : "") +
    m.quantity +
    " шт."
  );
}

export function Trace({ inv, part, order, open }: Context & { open: Open }) {
  const [limit, setLimit] = useState(10);
  if (order) {
    const history =
      inv.board.movements
        ?.filter(
          (m) =>
            (m.kind === "orders" && m.id === order.id) ||
            m.orderId === order.id,
        )
        .reverse() ?? [];
    if (!history.length) return null;
    return (
      <details className="mes-trace">
        <summary>История выпуска и расхода · {history.length}</summary>
        {history.slice(0, limit).map((m, i) => (
          <div key={i}>
            <strong>
              {m.kind === "orders"
                ? (m.quantity! > 0 ? "Выпуск · +" : "Корректировка · ") +
                  m.quantity +
                  " шт."
                : m.reason}
            </strong>
            <small>{stamp(m)}</small>
            <div className="mes-trace-lines">
              {m.lines.map((l) => {
                const p = inv.parts.get(l.partId)?.part;
                return (
                  p && (
                    <button
                      className="mes-link"
                      key={p.id}
                      onClick={() => open({ kind: "parts", value: p })}
                    >
                      {p.name} · {signed(l.amount)} {p.unit}
                    </button>
                  )
                );
              })}
            </div>
          </div>
        ))}
        {history.length > limit && (
          <button className="mes-link" onClick={() => setLimit(limit + 20)}>
            Показать ещё
          </button>
        )}
      </details>
    );
  }
  if (!part) return null;
  const history = partHistory(inv.board, part.id);
  const orders = inv.openOrders.flatMap((o) => {
    const norm =
      inv.model(o)?.lines.find((l) => l.partId === part.id)?.amount ?? 0;
    return norm ? [{ o, needed: norm * (o.quantity - o.completed) }] : [];
  });
  return (
    <>
      {orders.length > 0 && (
        <section className="mes-related">
          <h3>Потребность по партиям</h3>
          {orders.map(({ o, needed }) => (
            <button
              key={o.id}
              onClick={() => open({ kind: "orders", value: o })}
            >
              <span>
                {o.name} · {inv.model(o)?.name}
                <small>Осталось собрать · {o.quantity - o.completed} шт.</small>
              </span>
              <span>
                {amount(needed)} {part.unit} <ChevronRight size={14} />
              </span>
            </button>
          ))}
        </section>
      )}
      {inv.board.movements && (
        <section>
          <h3>Движение по складу · {part.unit}</h3>
          {history.length ? (
            <div className="mes-scroll">
              <table className="mes-table mini">
                <thead>
                  <tr>
                    <th>Операция</th>
                    <th>Изменение</th>
                    <th>Остаток</th>
                  </tr>
                </thead>
                <tbody>
                  {history
                    .slice(0, limit)
                    .map(({ movement: m, delta, stock }, i) => {
                      const batch = inv.orders.get(m.orderId || m.id)?.order;
                      const receipt =
                        m.kind === "receipts" &&
                        inv.board.receipts.find((r) => r.id === m.id);
                      const title = [description(m), m.orderId && batch?.name]
                        .filter(Boolean)
                        .join(" · ");
                      return (
                        <tr key={i}>
                          <td>
                            {batch || receipt ? (
                              <button
                                className="mes-link"
                                onClick={() =>
                                  batch
                                    ? open({ kind: "orders", value: batch })
                                    : receipt &&
                                      open({ kind: "receipts", value: receipt })
                                }
                              >
                                {title}
                              </button>
                            ) : (
                              title
                            )}
                            <small>{stamp(m)}</small>
                          </td>
                          <td data-field="Изменение">{signed(delta)}</td>
                          <td data-field="Остаток">{amount(stock)}</td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            </div>
          ) : (
            <small>Операций пока нет.</small>
          )}
          {history.length > limit && (
            <button className="mes-link" onClick={() => setLimit(limit + 20)}>
              Показать ещё
            </button>
          )}
        </section>
      )}
    </>
  );
}

export function Operations({
  inv,
  order,
  part,
  post,
}: Context & { post: PostOperation }) {
  const [success, setSuccess] = useState("");
  const form = useRef<HTMLFormElement>(null);
  const [operation, setOperation] = useState<"release" | "adjust" | null>(null);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  useEffect(() => {
    form.current?.scrollIntoView({ block: "nearest" });
  }, [operation]);
  const [version, setVersion] = useState("");
  const [partId, setPart] = useState(part?.id ?? "");
  const [orderId, setOrder] = useState(order?.id ?? "");
  const [direction, setDirection] = useState(-1),
    [qty, setQty] = useState("1");
  const [checks, setChecks] = useState<number[]>([]);
  const model = order && inv.model(order);
  const item = inv.parts.get(partId);
  const stale = version !== inv.board.revision;
  const out = operation === "release";
  const delta = direction * Math.round(Number(qty) * 1000);
  const stock = item && item.stock + delta;
  const completed = (order?.completed ?? 0) + Number(qty);
  const done = !!order && completed === order.quantity;
  const remaining = order ? order.quantity - order.completed : 0;
  const openTasks =
    done && out
      ? inv.board.tasks.filter(
          (t) =>
            t.orderId === order?.id &&
            !["finished", "cancelled"].includes(t.status),
        )
      : [];
  const preview = out
    ? (model?.lines.map((l) => {
        const p = inv.parts.get(l.partId)!;
        const needed = Number(qty) * l.amount;
        return { part: p.part, needed, left: p.stock - needed };
      }) ?? [])
    : [];
  const short =
    preview.some((p) => p.left < 0) ||
    (stock !== undefined && stock < 0 && !out);
  const whole = out || !item || isWhole(item.part.unit);
  const start = (type: "release" | "adjust") => {
    setError("");
    setSuccess("");
    setQty("1");
    setChecks(order?.checks ?? []);
    setDirection(-1);
    setOperation(type);
    setVersion(inv.board.revision);
  };
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy || stale || short || openTasks.length) return;
    const reason = String(
      new FormData(e.currentTarget).get("reason") ?? "",
    ).trim();
    setError("");
    setBusy(true);
    try {
      if (out && order)
        await post(
          "orders",
          order.id,
          { ...order, status: done ? "done" : "active", completed, checks },
          version,
        );
      else if (item)
        await post(
          "adjustments",
          item.part.id,
          { orderId, amount: delta, reason },
          version,
        );
      setSuccess(
        out
          ? "Выпуск записан · " + qty + " шт. Склад обновлён."
          : item?.part.name +
              " · " +
              signed(delta) +
              " " +
              item?.part.unit +
              ". Остаток обновлён.",
      );
      setOperation(null);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  if (!operation)
    return (
      <div className="mes-inline-actions">
        {success && (
          <small className="mes-operation-success" role="status">
            {success}
          </small>
        )}
        {order && isOpen(order) && !!model?.lines.length && (
          <button className="mes-btn primary" onClick={() => start("release")}>
            <PackageCheck size={16} />
            Отметить выпуск
          </button>
        )}
        {(part || (order?.snapshot && order.status !== "cancelled")) && (
          <button className="mes-btn soft" onClick={() => start("adjust")}>
            <ArrowDownUp size={15} />
            Списание или возврат
          </button>
        )}
      </div>
    );
  return (
    <form ref={form} className="mes-operation" onSubmit={submit}>
      <h3>{out ? "Выпуск из партии" : "Складская операция"}</h3>
      <small>
        {out
          ? "Укажите, сколько собрали сейчас. Материалы спишутся по нормам партии."
          : "Расход по норме уже учитывается при выпуске. Здесь укажите только разницу, например брак или возврат."}
      </small>
      <fieldset disabled={busy || stale}>
        {!out && (
          <>
            {order ? (
              <label className="mes-span">
                Деталь или расходник
                <select
                  required
                  value={partId}
                  onChange={(e) => setPart(e.target.value)}
                >
                  <option value="">Выберите позицию</option>
                  {[...inv.board.parts].sort(byName).map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} · {p.code} · {amount(inv.parts.get(p.id)!.stock)}{" "}
                      {p.unit}
                    </option>
                  ))}
                </select>
              </label>
            ) : (
              <label className="mes-span">
                Партия
                <select
                  value={orderId}
                  onChange={(e) => setOrder(e.target.value)}
                >
                  <option value="">Без партии · склад</option>
                  {inv.board.orders
                    .filter((o) => o.snapshot && o.status !== "cancelled")
                    .map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.name} · {inv.model(o)?.name}
                      </option>
                    ))}
                </select>
              </label>
            )}
            <label>
              Действие
              <select
                value={direction}
                onChange={(e) => setDirection(Number(e.target.value))}
              >
                <option value="-1">Списать со склада</option>
                <option value="1">Вернуть на склад</option>
              </select>
            </label>
          </>
        )}
        <label>
          {out
            ? "Собрано сейчас, шт."
            : "Количество" + (item ? ", " + item.part.unit : "")}
          <input
            required
            type="number"
            step={whole ? 1 : 0.001}
            min={whole ? 1 : 0.001}
            max={out ? remaining : 1000000}
            value={qty}
            onChange={(e) => setQty(e.target.value)}
          />
        </label>
        {out ? (
          <div className="mes-new-total">
            Итого · {completed} из {order?.quantity}
          </div>
        ) : (
          <label className="mes-span">
            Причина
            <input
              name="reason"
              maxLength={500}
              required
              pattern=".*\S.*"
              placeholder="Например, повреждена резьба"
            />
          </label>
        )}
        {out && done && !!model?.steps?.length && (
          <div className="mes-steps mes-span">
            <strong>Подтвердите этапы для закрытия партии</strong>
            {model.steps.map((s, i) => (
              <label key={i}>
                <input
                  type="checkbox"
                  required
                  checked={checks.includes(i)}
                  onChange={(e) =>
                    setChecks(
                      e.target.checked
                        ? [...checks, i]
                        : checks.filter((c) => c !== i),
                    )
                  }
                />
                {s}
              </label>
            ))}
          </div>
        )}
      </fieldset>
      {out ? (
        <div className="mes-scroll">
          <table className="mes-table mini">
            <thead>
              <tr>
                <th>Позиция</th>
                <th>Спишется</th>
                <th>Останется</th>
              </tr>
            </thead>
            <tbody>
              {preview.map(({ part: p, needed, left }) => (
                <tr key={p.id}>
                  <td>
                    {p.name}
                    <small>{p.code}</small>
                  </td>
                  <td data-field="Спишется">
                    {amount(needed)} {p.unit}
                  </td>
                  <td
                    data-field="Останется"
                    className={left < 0 ? "mes-short" : ""}
                  >
                    {amount(left)} {p.unit}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        item && (
          <strong>
            На складе · {amount(item.stock)} → {amount(stock!)} {item.part.unit}
          </strong>
        )
      )}
      {(short || stale || error || !!openTasks.length) && (
        <p role="alert" className="mes-short">
          {stale
            ? "Сведения изменились. Закройте операцию и откройте её заново."
            : short
              ? "На складе не хватает материалов. Сначала оформите поступление."
              : openTasks.length
                ? "Перед закрытием партии завершите задачи · " +
                  openTasks.map((t) => t.name).join(", ")
                : error}
        </p>
      )}
      <div className="mes-inline-actions">
        <button
          type="button"
          className="mes-btn soft"
          disabled={busy}
          onClick={() => setOperation(null)}
        >
          Отмена
        </button>
        <button
          type="submit"
          className="mes-btn primary"
          disabled={busy || short || stale || !!openTasks.length}
        >
          {out
            ? done
              ? "Выпустить и закрыть партию"
              : "Записать выпуск"
            : direction < 0
              ? "Списать"
              : "Вернуть на склад"}
        </button>
      </div>
    </form>
  );
}
