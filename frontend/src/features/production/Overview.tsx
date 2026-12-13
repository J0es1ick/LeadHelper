import {
  ArrowUpRight,
  ArrowDownLeft,
  ArrowRight,
  Box,
  Boxes,
  ChevronRight,
  ClipboardList,
  PackageCheck,
  PackageMinus,
  Truck,
  type LucideIcon,
} from "lucide-react";
import { dayLabel, dateKey, plural } from "../../shared/api";
import { amount, byDate, collection, createRecord, type Kind } from "./model";
import { Progress } from "./Progress";
import { Activity, OrderTable, type ViewProps } from "./Lists";

function Metric({
  icon: Icon,
  label,
  number,
  href,
  tone,
  detail,
}: {
  icon: LucideIcon;
  label: string;
  number: number;
  href: string;
  tone: string;
  detail: string;
}) {
  return (
    <a className={"mes-metric " + tone} href={"#production/" + href}>
      <span>
        <Icon size={18} />
        {label}
      </span>
      <strong>{number}</strong>
      <small>{detail}</small>
    </a>
  );
}
function Section({ title, to }: { title: string; to: string }) {
  return (
    <div className="mes-panel-head">
      <h2>{title}</h2>
      <a href={"#production/" + to}>
        Все
        <ArrowRight size={15} />
      </a>
    </div>
  );
}
export function Overview({
  inv,
  open,
  add,
  canWrite,
  showLine,
}: ViewProps & { showLine: (line: string) => void }) {
  const { board, shortages, openOrders, ready } = inv;
  const overdue = openOrders.filter((o) => o.date < dateKey()).length;
  const inbound = board.receipts.filter((r) => r.status === "expected");
  const outbound = board.shipments.filter(
    (s) => s.status === "planned" || s.status === "sent",
  );
  const toBuy = shortages.filter((i) => i.buy > 0);
  const schedule = [
    ...inbound.map((value) => ({ kind: "receipts" as const, value })),
    ...outbound.map((value) => ({ kind: "shipments" as const, value })),
  ].sort((a, b) => byDate(a.value, b.value));
  const setup: {
    target: Kind;
    icon: LucideIcon;
    description: string;
    catalog?: boolean;
  }[] = [
    {
      target: "parts",
      icon: Boxes,
      description: "Укажите артикул, единицу измерения и остаток.",
    },
    {
      target: "devices",
      icon: Box,
      catalog: board.devices.length > 0,
      description: board.devices.length
        ? "Моделей в каталоге · " + board.devices.length
        : "Соберите спецификацию на одно устройство.",
    },
    {
      target: "orders",
      icon: ClipboardList,
      description: "Задайте объём, срок и ответственного за сборку.",
    },
  ];
  function orderMaterials() {
    const row = createRecord("receipts", dateKey());
    if (row.kind === "receipts") {
      row.value.lines = toBuy.map((item) => ({
        partId: item.part.id,
        amount: item.buy,
      }));
      open(row, true);
    }
  }
  return (
    <>
      <div className="mes-metrics">
        <Metric
          icon={ClipboardList}
          label="Партии в плане и работе"
          number={openOrders.length}
          href="orders"
          tone="blue"
          detail={
            overdue
              ? "Просрочено · " + overdue
              : "В работе · " +
                openOrders.filter((o) => o.status === "active").length
          }
        />
        <Metric
          icon={PackageCheck}
          label="Готово на складе"
          number={ready}
          href="stock"
          tone="green"
          detail={
            "Отгружено · " +
            inv.finished.reduce((n, f) => n + f.shipped, 0) +
            " шт."
          }
        />
        <Metric
          icon={PackageMinus}
          label="Дефицит по плану"
          number={shortages.length}
          href="parts/missing"
          tone="amber"
          detail={"К закупке · " + toBuy.length}
        />
        <Metric
          icon={Truck}
          label="Ожидаем поставки"
          number={inbound.length}
          href="receipts/expected"
          tone="violet"
          detail={
            inbound.length
              ? "Ближайшая · " + dayLabel([...inbound].sort(byDate)[0].date)
              : "Нет открытых поставок"
          }
        />
      </div>
      {!board.orders.length && canWrite && (
        <section className="mes-panel mes-setup">
          <h2>Подготовка первой партии</h2>
          <div>
            {setup.map(({ target, icon: Icon, description, catalog }) => (
              <button
                key={target}
                onClick={() => {
                  if (catalog) window.location.hash = "production/devices";
                  else add(target);
                }}
              >
                <Icon size={21} />
                <span>
                  <strong>
                    {catalog ? "Выбрать устройство" : collection[target].add}
                  </strong>
                  <small>{description}</small>
                </span>
                <ChevronRight size={15} />
              </button>
            ))}
          </div>
        </section>
      )}
      {(!!board.orders.length || !!board.tasks.length) && (
        <Progress inv={inv} open={open} showLine={showLine} />
      )}
      <div className="mes-grid">
        {!!board.orders.length && (
          <section className="mes-panel">
            <Section title="План производства" to="orders" />
            {openOrders.length ? (
              <OrderTable
                inv={inv}
                open={open}
                rows={openOrders.slice(0, 6)}
                compact
              />
            ) : (
              <p className="mes-muted">Все партии закрыты</p>
            )}
          </section>
        )}
        {!!board.orders.length && (
          <section className="mes-panel">
            <Section title="Не хватает для сборки" to="parts/missing" />
            {shortages.length ? (
              <div className="mes-feed">
                {shortages.slice(0, 5).map((item) => (
                  <button
                    key={item.part.id}
                    onClick={() => open({ kind: "parts", value: item.part })}
                  >
                    <span>
                      <strong>{item.part.name}</strong>
                      <small>
                        На складе {amount(item.stock)} из {amount(item.needed)}{" "}
                        {item.part.unit}
                      </small>
                    </span>
                    <span className="mes-right">
                      <strong className="mes-short">
                        −{amount(item.missing)} {item.part.unit}
                      </strong>
                      <small>
                        {item.buy ? "Купить " + amount(item.buy) : "В поставке"}
                      </small>
                    </span>
                  </button>
                ))}
                {!!toBuy.length && canWrite && (
                  <button className="mes-purchase" onClick={orderMaterials}>
                    Создать поставку на недостающее
                    <ArrowRight size={15} />
                  </button>
                )}
              </div>
            ) : (
              <p className="mes-muted">
                {openOrders.some((o) => !inv.model(o)?.lines.length)
                  ? "Заполните состав устройств для расчёта."
                  : "Все позиции плана есть на складе."}
              </p>
            )}
          </section>
        )}
        <section className="mes-panel">
          <div className="mes-panel-head">
            <h2>Поставки и отгрузки</h2>
            <div className="mes-schedule-links">
              <a href="#production/receipts">Приход</a>
              <a href="#production/shipments">Отправка</a>
            </div>
          </div>
          {schedule.length ? (
            <div className="mes-feed">
              {schedule.slice(0, 5).map((row) => {
                const incoming = row.kind === "receipts";
                const Icon = incoming ? ArrowDownLeft : ArrowUpRight;
                const summary = incoming
                  ? row.value.lines.length +
                    " " +
                    plural(
                      row.value.lines.length,
                      "позиция",
                      "позиции",
                      "позиций",
                    )
                  : row.value.quantity +
                    " шт. · " +
                    inv.orders.get(row.value.orderId)?.order.name;
                return (
                  <button key={row.value.id} onClick={() => open(row)}>
                    <span
                      className={"mes-direction " + (incoming ? "in" : "out")}
                    >
                      <Icon size={18} />
                    </span>
                    <span>
                      <strong>{row.value.name}</strong>
                      <small>
                        {incoming
                          ? "Поставка"
                          : row.value.status === "sent"
                            ? "В пути"
                            : "Отгрузка"}{" "}
                        · {summary}
                      </small>
                    </span>
                    <span className="mes-right">
                      {dayLabel(row.value.date)}
                    </span>
                    <ChevronRight size={16} />
                  </button>
                );
              })}
            </div>
          ) : (
            <p className="mes-muted">Ближайших поставок и отгрузок пока нет.</p>
          )}
        </section>
        <section className="mes-panel">
          <Section title="Последние изменения" to="activity" />
          <Activity inv={inv} open={open} limit={5} />
        </section>
      </div>
    </>
  );
}
