import { workspaceTimezone } from "../../shared/work-rules";
import { useState } from "react";
import { Clock3, RefreshCw, ArrowUpRight } from "lucide-react";
import { useData } from "../../app/store";
import { api, dayLabel, shiftDay, weekStart } from "../../shared/api";
import { workspaceAccess } from "../../shared/access";
import {
  useTaskPage,
  TaskPageFeedback,
  TaskPagination,
} from "../../shared/taskPages";
import { Empty } from "../../shared/ui";
import { statuses, type Task } from "../../shared/types";
import { WorklogDay, useWorklogs, hoursText } from "../team/Worklogs";
import "./personal-jira.css";

export function PersonalJira({
  day,
  edit,
}: {
  day: string;
  edit: (task: Task) => void;
}) {
  const { state, act } = useData();
  const access = workspaceAccess(state);
  const self = state.self || state.members.find((m) => m.id === access.selfId);
  const ready = !!self?.jiraUserId && !state.settings.demo;
  const [status, setStatus] = useState("active");
  const [detail, setDetail] = useState("");
  const [busy, setBusy] = useState(false);
  const tasks = useTaskPage(
    { source: "jira", assignee: "me", personal: "false", status, limit: 8 },
    ready,
  );
  const week = weekStart(day);
  const worklogs = useWorklogs(
    week,
    ready,
    [
      self?.id,
      self?.jiraSite,
      self?.jiraUserId,
      JSON.stringify(state.access),
    ].join(":"),
  );
  const cells = worklogs.data.cells.filter((c) => c.memberId === self?.id);
  const total = cells.reduce((n, c) => n + c.seconds, 0) / 3600;
  const selected = cells.find((c) => c.date === day);
  async function sync() {
    setBusy(true);
    try {
      await act(async () => {
        await api("/sync/jira", "POST");
      }, "Личные данные Jira обновлены");
      worklogs.refresh();
    } catch {
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="panel personal-jira">
      <div className="section-heading">
        <div>
          <h2>Моя работа в Jira</h2>
          <p>{self?.jiraName || "Ваши задачи и фактически списанное время"}</p>
        </div>
        <button
          className="button small"
          onClick={() => void sync()}
          disabled={busy || state.settings.demo || !state.access}
        >
          <RefreshCw size={15} className={busy ? "spin" : ""} />
          {busy ? "Обновление…" : "Обновить"}
        </button>
      </div>
      {!state.access ? (
        <div className="pad muted">
          Обновите сервер LeadHelper, чтобы загрузить личные задачи и часы.
        </div>
      ) : !ready ? (
        <Empty
          title={
            state.settings.demo
              ? "Личная Jira доступна в рабочем режиме"
              : "Подключите свой аккаунт Jira"
          }
          description="После подключения нажмите «Обновить»: задачи и списания определяются по вашему аккаунту Jira."
        />
      ) : (
        <div className="personal-jira-grid">
          <div className="personal-issues">
            <div className="personal-section-heading">
              <strong>Мои задачи · {tasks.data?.total ?? "…"}</strong>
              <select
                aria-label="Статус моих задач Jira"
                value={status}
                onChange={(e) => setStatus(e.target.value)}
              >
                <option value="active">Активные</option>
                <option value="all">Все</option>
                {Object.entries(statuses).map(([id, name]) => (
                  <option value={id} key={id}>
                    {name}
                  </option>
                ))}
              </select>
            </div>
            <TaskPageFeedback {...tasks} />
            {tasks.data?.items.map((task) => (
              <button
                className="personal-issue"
                key={task.id}
                onClick={() => edit(task)}
              >
                <span>
                  <small>
                    {task.externalId} · {task.project}
                  </small>
                  <strong>{task.title}</strong>
                </span>
                <span className="personal-issue-status">
                  {statuses[task.status]}
                  <ArrowUpRight size={15} />
                </span>
              </button>
            ))}
            {!tasks.loading && !tasks.error && !tasks.data?.items.length && (
              <Empty
                title="Задач с этим статусом нет"
                description="Здесь отображаются задачи, назначенные вам в Jira."
              />
            )}
            <TaskPagination data={tasks.data} onPage={tasks.setPage} />
          </div>
          <div className="personal-hours">
            <div className="personal-section-heading">
              <strong>
                <Clock3 size={17} /> Моё время
              </strong>
              <span>
                {dayLabel(week)} — {dayLabel(shiftDay(week, 6))}
              </span>
            </div>
            <div className="personal-hours-totals">
              <div>
                <strong>
                  {worklogs.data.syncedAt ? hoursText(total) : "—"}
                  <small> ч</small>
                </strong>
                <span>за выбранную неделю</span>
              </div>
              <div>
                <strong>
                  {worklogs.data.syncedAt
                    ? hoursText((selected?.seconds || 0) / 3600)
                    : "—"}
                  <small> ч</small>
                </strong>
                <span>{dayLabel(day)}</span>
              </div>
            </div>
            {worklogs.error && (
              <div role="alert" className="inline-warning">
                {worklogs.error}
              </div>
            )}
            <div className="personal-week-hours">
              {Array.from({ length: 7 }, (_, i) => {
                const date = shiftDay(week, i),
                  cell = cells.find((c) => c.date === date);
                return (
                  <button
                    key={date}
                    className={date === day ? "selected" : ""}
                    onClick={() => setDetail(date)}
                    aria-label={`Мои списания ${dayLabel(date)}`}
                  >
                    <span>
                      {dayLabel(date, { weekday: "short", day: "numeric" })}
                    </span>
                    <strong>
                      {worklogs.data.syncedAt
                        ? hoursText((cell?.seconds || 0) / 3600) + " ч"
                        : "—"}
                    </strong>
                  </button>
                );
              })}
            </div>
            <div className="personal-hours-issues">
              {selected?.tasks.map((task) => (
                <div key={task.issueKey}>
                  <span>
                    <small>{task.issueKey}</small>
                    <strong>{task.title}</strong>
                  </span>
                  <b>{hoursText(task.seconds / 3600)} ч</b>
                </div>
              ))}
            </div>
            <button className="button small" onClick={() => setDetail(day)}>
              Все списания за {dayLabel(day)}
            </button>
            <p className="muted">
              {worklogs.busy
                ? "Загрузка списаний…"
                : worklogs.data.syncedAt
                  ? "Обновлено " +
                    new Date(worklogs.data.syncedAt).toLocaleTimeString(
                      "ru-RU",
                      {
                        timeZone: workspaceTimezone(),
                        hour: "2-digit",
                        minute: "2-digit",
                      },
                    ) +
                    " · " +
                    workspaceTimezone()
                  : "Списания ещё не загружены"}
              . Факт по дате записи времени, включая задачи с другим
              исполнителем.
            </p>
          </div>
        </div>
      )}
      {detail && self && (
        <WorklogDay member={self} date={detail} onClose={() => setDetail("")} />
      )}
    </section>
  );
}
