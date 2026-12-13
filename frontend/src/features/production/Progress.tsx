import { useState } from "react";
import { ChevronRight, ArrowRight } from "lucide-react";
import { dateKey, plural } from "../../shared/api";
import { modelOutput, workload, type Inventory, type Open } from "./model";

function startOfPeriod(days: number) {
  if (!days) return undefined;
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  return start.setDate(start.getDate() - days + 1);
}

export function Progress({
  inv,
  open,
  showLine,
}: {
  inv: Inventory;
  open: Open;
  showLine: (line: string) => void;
}) {
  const [period, setPeriod] = useState(0);
  const production = modelOutput(inv, startOfPeriod(period));
  const loads = workload(inv.board.tasks, dateKey());
  const scale = Math.max(1, ...loads.map((l) => l.quantity));
  const made = production.reduce((n, r) => n + r.made, 0);
  const left = production.reduce((n, r) => n + r.left, 0);
  const missingSpec = inv.openOrders.filter((o) => !inv.model(o)?.lines.length);
  const periods = Array.isArray(inv.board.movements);
  return (
    <div className="mes-grid mes-summary-panels">
      <section className="mes-panel">
        <div className="mes-panel-head">
          <h2>Выпуск по моделям</h2>
          {periods && (
            <select
              aria-label="Период выпуска"
              value={period}
              onChange={(e) => setPeriod(Number(e.target.value))}
            >
              <option value="0">За всё время</option>
              <option value="1">Сегодня</option>
              <option value="7">За 7 дней</option>
              <option value="30">За 30 дней</option>
            </select>
          )}
        </div>
        <div className="mes-output-summary">
          <span>
            <strong>{made}</strong> выпущено
          </span>
          <span>
            <strong>{left}</strong> осталось собрать
          </span>
        </div>
        {production.length ? (
          <div className="mes-output">
            <div>
              <span>Модель</span>
              <span>Выпуск</span>
              <span>Осталось</span>
              <span>На складе</span>
            </div>
            {production.map(({ device, made, left, stock }) => (
              <button
                key={device.id}
                onClick={() => open({ kind: "devices", value: device })}
              >
                <span>
                  {device.name}
                  <small>
                    {[device.code, device.version].filter(Boolean).join(" · ")}
                  </small>
                </span>
                <strong>{made}</strong>
                <span>{left}</span>
                <span>{stock}</span>
              </button>
            ))}
          </div>
        ) : (
          <p className="mes-muted">
            Здесь появятся модели из плана производства.
          </p>
        )}
        {period > 0 && (
          <small className="mes-period-note">
            Выпуск за период учитывает исправления. План и остатки показаны на
            сегодня. Выпуск без даты виден за всё время.
          </small>
        )}
        {missingSpec.length > 0 && (
          <button
            className="mes-missing-spec"
            onClick={() =>
              open({ kind: "devices", value: inv.model(missingSpec[0])! })
            }
          >
            Без состава · {missingSpec.length}{" "}
            {plural(missingSpec.length, "партия", "партии", "партий")}.
            Заполнить состав <ArrowRight size={14} />
          </button>
        )}
      </section>
      <section className="mes-panel">
        <div className="mes-panel-head">
          <h2>Загрузка линий</h2>
          <a href="#production/tasks">
            Задачи <ArrowRight size={15} />
          </a>
        </div>
        <div className="mes-load">
          <div className="mes-legend">
            <span>В работе</span>
            <span>В плане</span>
            <span>На паузе</span>
          </div>
          {loads.map((l) => (
            <button
              key={l.line}
              onClick={() => showLine(l.line)}
              title={`Осталось в работе · ${l.volume[0]} шт., в плане · ${l.volume[1]} шт., на паузе · ${l.volume[2]} шт.`}
            >
              <span>{l.line}</span>
              <span className="mes-load-bar" aria-hidden="true">
                {l.volume.map((n, i) => (
                  <i key={i} style={{ width: (n / scale) * 100 + "%" }} />
                ))}
              </span>
              <span className="mes-right">
                {l.total
                  ? l.total +
                    " " +
                    plural(l.total, "задача", "задачи", "задач") +
                    " · осталось " +
                    l.quantity +
                    " шт."
                  : "Свободно"}
                {l.unassigned > 0 && (
                  <small>Без исполнителя · {l.unassigned}</small>
                )}
                {l.overdue > 0 && (
                  <small className="mes-short">Просрочено · {l.overdue}</small>
                )}
              </span>
              <ChevronRight size={14} />
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
