import { availableHours } from "../../shared/work-rules";
import { useState, type CSSProperties } from "react";
import {
  ArrowUpRight,
  Clock3,
  Flag,
  Mail,
  Plus,
  CalendarDays,
  AlertCircle,
  StickyNote,
} from "lucide-react";
import { useData } from "../../app/store";
import {
  api,
  dateKey,
  dayLabel,
  endpoint,
  weekStart,
  shiftDay,
} from "../../shared/api";
import { Avatar, Empty, SectionHead, Source, ViewLink } from "../../shared/ui";
import { workspaceAccess } from "../../shared/access";
import { statuses } from "../../shared/types";
import type { Page, Task, Member } from "../../shared/types";
export function Dashboard({
  navigate,
  edit,
}: {
  navigate: (p: Page) => void;
  edit: (t?: Task, personal?: boolean) => void;
}) {
  const { state, act } = useData();
  const { tasks, members, messages, settings, notes } = state;
  const access = workspaceAccess(state);
  const currentMembers = members.filter((m) => !m.inactive && !m.isSelf);
  const today = dateKey();
  const team = tasks.filter((t) => !t.personal);
  const active = team.filter((t) => t.status !== "done");
  const metrics = state.taskMetrics;
  const doneCount = metrics?.statuses.done || 0;
  const activeCount = Object.entries(metrics?.statuses || {}).reduce(
    (n, [s, count]) => (s === "done" ? n : n + count),
    0,
  );
  const overdueCount = metrics?.overdue || 0;
  const personalTotal = metrics?.personalTotal || 0,
    personalDone = metrics?.personalDone || 0;
  const statusSummary = [
    { id: "backlog", label: "Бэклог", count: metrics?.statuses.backlog || 0 },
    { id: "todo", label: "К выполнению", count: metrics?.statuses.todo || 0 },
    {
      id: "progress",
      label: "В работе",
      count: metrics?.statuses.progress || 0,
    },
    {
      id: "review",
      label: "На проверке",
      count: metrics?.statuses.review || 0,
    },
  ];
  const hour = new Date().getHours();
  const greeting =
    hour < 6
      ? "Доброй ночи"
      : hour < 12
        ? "Доброе утро"
        : hour < 18
          ? "Добрый день"
          : "Добрый вечер";
  const personal = tasks.filter((t) => t.personal && t.plannedDate === today);
  const unread =
    state.mailStats?.unread ??
    messages.filter((m) => m.folder === "inbox" && !m.read).length;
  const start = weekStart();
  const end = shiftDay(start, 6);
  const actual = !!metrics?.worklogAvailable;
  const actualMissing = actual && !metrics?.worklogSyncedAt;
  const workloads = currentMembers.map((m) => ({
    member: m,
    hours:
      (actual ? metrics?.worklogHours?.[m.id] : metrics?.memberHours[m.id]) ||
      0,
  }));
  const totalCapacity = currentMembers.reduce(
    (n, m) => n + availableHours(m, start, end),
    0,
  );
  const hours = workloads.reduce((n, w) => n + w.hours, 0);
  const percent = totalCapacity ? Math.round((hours / totalCapacity) * 100) : 0;
  const toggle = (t: Task) =>
    void act(() =>
      api("/tasks/" + endpoint(t.id) + "/status", "PATCH", {
        status: t.status === "done" ? "todo" : "done",
      }),
    ).catch(() => {});
  return (
    <>
      <div className="page-heading heading-flex dashboard-heading">
        <div>
          <div className="eyebrow">Ваш рабочий ритм</div>
          <h1>
            {greeting}, {settings.name.split(" ")[0]}
            <span className="greeting-dot">.</span>
          </h1>
          <p>Всё важное — в одном пространстве.</p>
        </div>
        <div className="dashboard-heading-actions">
          <span className="date-chip">
            <CalendarDays size={16} />
            {dayLabel(today, { day: "numeric", month: "long" })}
          </span>
          {settings.modules.backlog && (
            <button className="button primary" onClick={() => edit()}>
              <Plus size={17} />
              Новая задача
            </button>
          )}
        </div>
      </div>
      <div className="overview-grid">
        {settings.modules.backlog && (
          <section className="overview-lead">
            <div className="overview-card-heading">
              <span>
                <span className="glass-symbol">
                  <Clock3 size={17} />
                </span>
                {access.teamRead ? "Задачи команды" : "Мои задачи"}
              </span>
              <button
                className="round-link"
                aria-label="Открыть бэклог"
                onClick={() => navigate("backlog")}
              >
                <ArrowUpRight size={20} />
              </button>
            </div>
            <div className="lead-orbits" aria-hidden="true">
              <i />
              <i />
              <i />
            </div>
            <div className="overview-total">
              <strong>{activeCount.toLocaleString("ru-RU")}</strong>
              <span>
                открытых
                <br />
                задач
              </span>
            </div>
            <div className="overview-stages">
              <div>
                <span>В работе</span>
                <strong>
                  {(
                    (metrics?.statuses.progress || 0) +
                    (metrics?.statuses.review || 0)
                  ).toLocaleString("ru-RU")}
                </strong>
              </div>
              <div>
                <span>К выполнению</span>
                <strong>
                  {(metrics?.statuses.todo || 0).toLocaleString("ru-RU")}
                </strong>
              </div>
              <div>
                <span>Завершено</span>
                <strong>{doneCount.toLocaleString("ru-RU")}</strong>
              </div>
            </div>
            <div className="overview-lead-footer">
              <div className="avatar-stack">
                {currentMembers.slice(0, 4).map((m) => (
                  <Avatar key={m.id} member={m} size="small" />
                ))}
              </div>
              <span>
                {access.teamRead
                  ? `${currentMembers.length} в команде`
                  : "Моё рабочее пространство"}
              </span>
              <span className="lead-footer-note">Общий прогресс</span>
            </div>
          </section>
        )}
        <div className="overview-signals">
          {settings.modules.backlog && (
            <button
              className="signal-card signal-attention"
              onClick={() => navigate("backlog")}
            >
              <div>
                <span>Требует внимания</span>
                <Flag size={17} />
              </div>
              <strong>{overdueCount.toLocaleString("ru-RU")}</strong>
              <footer>
                <span>
                  {overdueCount
                    ? "Задач с прошедшим сроком"
                    : "Все сроки под контролем"}
                </span>
                <ArrowUpRight size={17} />
              </footer>
            </button>
          )}
          {settings.modules.mail && (
            <button
              className="signal-card signal-mail"
              onClick={() => navigate("mail")}
            >
              <div>
                <span>Входящие</span>
                <Mail size={17} />
              </div>
              <strong>{unread.toLocaleString("ru-RU")}</strong>
              <footer>
                <span>{unread ? "Писем ждут прочтения" : "Всё прочитано"}</span>
                <ArrowUpRight size={17} />
              </footer>
            </button>
          )}
        </div>
        {settings.modules.team && access.teamRead && (
          <section className="overview-capacity glass-card">
            <div className="overview-card-heading">
              <h2>Ресурс команды</h2>
              <span className="period-label">Эта неделя</span>
            </div>
            <p className="capacity-caption">
              {dayLabel(start)} — {dayLabel(end)} ·{" "}
              {actual ? "Факт Jira" : "План"}
            </p>
            <div className="capacity-visual">
              <div
                className="capacity-ring"
                role="img"
                aria-label={
                  actualMissing
                    ? "Списания Jira ещё не загружены"
                    : "Загрузка команды: " + percent + "%"
                }
              >
                <svg viewBox="0 0 160 160" aria-hidden="true">
                  <circle className="ring-guide" cx="80" cy="80" r="73" />
                  <circle className="ring-track" cx="80" cy="80" r="61" />
                  <circle
                    className="ring-value"
                    cx="80"
                    cy="80"
                    r="61"
                    pathLength="100"
                    strokeDasharray={
                      Math.min(100, Math.max(0, percent)) + " 100"
                    }
                  />
                </svg>
                <div>
                  <strong>{actualMissing ? "—" : percent + "%"}</strong>
                  <span>{actual ? "учтено" : "запланировано"}</span>
                </div>
              </div>
              <div className="capacity-numbers">
                <div>
                  <i />
                  <strong>
                    {actualMissing
                      ? "—"
                      : hours.toLocaleString("ru-RU", {
                          maximumFractionDigits: 2,
                        })}
                    <small> ч</small>
                  </strong>
                  <span>{actual ? "Списано в Jira" : "В плане команды"}</span>
                </div>
                <div>
                  <i />
                  <strong>
                    {totalCapacity}
                    <small> ч</small>
                  </strong>
                  <span>Доступно на неделю</span>
                </div>
              </div>
            </div>
            <button
              className="capacity-footer"
              onClick={() => navigate("team")}
            >
              Открыть загрузку
              <ArrowUpRight size={17} />
            </button>
          </section>
        )}
      </div>
      {settings.modules.backlog && (
        <section className="workflow-ribbon" aria-label="Статусы задач">
          <span className="workflow-label">Движение задач</span>
          {statusSummary.map((s) => (
            <div className={"workflow-stage stage-" + s.id} key={s.id}>
              <i />
              <span>{s.label}</span>
              <strong>{s.count.toLocaleString("ru-RU")}</strong>
              <div
                className="workflow-fill"
                style={
                  {
                    "--stage-progress": activeCount ? s.count / activeCount : 0,
                  } as CSSProperties
                }
              />
            </div>
          ))}
        </section>
      )}
      <div className="dashboard-columns">
        <div className="dashboard-main">
          {settings.modules.backlog && (
            <TaskSpotlight
              tasks={active}
              members={members}
              edit={edit}
              navigate={navigate}
            />
          )}
          {settings.modules.team && access.teamRead && (
            <section className="panel">
              <SectionHead
                title="Пульс команды"
                subtitle={`${actual ? "Факт Jira" : "План"} на ${dayLabel(start)} — ${dayLabel(end)}`}
                action={
                  <ViewLink onClick={() => navigate("team")}>
                    План загрузки
                  </ViewLink>
                }
              />
              <div className="workload-list">
                {workloads.slice(0, 5).map(({ member: m, hours: h }) => (
                  <div className="workload-row" key={m.id}>
                    <Avatar member={m} />
                    <div className="member-info">
                      <strong>{m.name}</strong>
                      <span>{m.role}</span>
                    </div>
                    <div className="workload-track">
                      <div
                        style={{
                          width:
                            Math.min(
                              100,
                              availableHours(m, start, end)
                                ? (h / availableHours(m, start, end)) * 100
                                : h
                                  ? 100
                                  : 0,
                            ) + "%",
                        }}
                        className={
                          h > availableHours(m, start, end) ? "too-much" : ""
                        }
                      />
                    </div>
                    <span
                      className={
                        "hours " +
                        (h > availableHours(m, start, end) ? "overdue" : "")
                      }
                    >
                      {actualMissing
                        ? "—"
                        : h.toLocaleString("ru-RU", {
                            maximumFractionDigits: 2,
                          })}
                      <span> / {availableHours(m, start, end)} ч</span>
                    </span>
                  </div>
                ))}
              </div>
              {!currentMembers.length && (
                <Empty title="Добавьте участников команды" />
              )}
              {workloads.some(
                (w) => w.hours > availableHours(w.member, start, end),
              ) && (
                <div className="inline-warning">
                  <AlertCircle size={15} />
                  Есть перегрузка: перераспределите задачи до начала недели.
                </div>
              )}
            </section>
          )}
        </div>
        <div className="dashboard-aside">
          {settings.modules.planner && (
            <section className="panel today-panel">
              <SectionHead
                title="Мой день"
                subtitle={dayLabel(today, { day: "numeric", month: "long" })}
                action={
                  <span className="count-badge">
                    {personalDone}/{personalTotal}
                  </span>
                }
              />
              <div className="progress-line">
                <span
                  style={{
                    width:
                      (personalTotal
                        ? (personalDone / personalTotal) * 100
                        : 0) + "%",
                  }}
                />
              </div>
              {personal.length ? (
                personal.map((t) => (
                  <div className="personal-row" key={t.id}>
                    <button
                      className={
                        "check " + (t.status === "done" ? "checked" : "")
                      }
                      onClick={() => toggle(t)}
                      aria-label={"Завершить: " + t.title}
                    >
                      {t.status === "done" ? "✓" : ""}
                    </button>
                    <button
                      className={t.status === "done" ? "completed" : ""}
                      onClick={() => edit(t)}
                    >
                      {t.title}
                    </button>
                  </div>
                ))
              ) : (
                <p className="muted pad">План на сегодня пока свободен.</p>
              )}
              <button
                className="add-inline"
                onClick={() => navigate("planner")}
              >
                Весь план · {personalTotal} задач
              </button>
              <button
                className="add-inline"
                onClick={() => edit(undefined, true)}
              >
                <Plus size={17} />
                Добавить задачу
              </button>
            </section>
          )}
          {settings.modules.mail && (
            <section className="panel">
              <SectionHead
                title="Последние письма"
                action={
                  <button
                    className="icon-button"
                    onClick={() => navigate("mail")}
                    aria-label="Открыть почту"
                  >
                    <ArrowUpRight size={18} />
                  </button>
                }
              />
              {messages.slice(0, 3).map((m) => (
                <button
                  className="mail-preview"
                  key={m.id}
                  onClick={() => navigate("mail")}
                >
                  <Avatar name={m.fromName} />
                  <span>
                    <strong>{m.fromName}</strong>
                    <span>{m.subject}</span>
                  </span>
                  {!m.read && <i className="unread-dot" />}
                </button>
              ))}
              {!messages.length && (
                <p className="muted pad">Почтовый ящик пока пуст.</p>
              )}
            </section>
          )}
          {settings.modules.notes && (
            <section className="note-preview">
              <StickyNote size={19} />
              <span className="eyebrow">НА ЗАМЕТКУ</span>
              <h3>
                {notes.find((n) => n.pinned)?.title || "Место для ваших идей"}
              </h3>
              <p>
                {notes.find((n) => n.pinned)?.body.split("\n")[0] ||
                  "Сохраняйте договорённости, мысли и контекст встреч."}
              </p>
              <ViewLink onClick={() => navigate("notes")}>
                Открыть заметки
              </ViewLink>
            </section>
          )}
        </div>
      </div>
      <div className="source-footer">
        <span>Одно пространство для спокойной работы.</span>
        <div>
          {settings.modules.jira && <Source value="jira" />}
          {settings.modules.bitrix && <Source value="bitrix" />}
          {settings.modules.mail && (
            <span className="source">
              <Mail size={12} />
              Почта
            </span>
          )}
        </div>
      </div>
    </>
  );
}

function TaskSpotlight({
  tasks,
  members,
  edit,
  navigate,
}: {
  tasks: Task[];
  members: Member[];
  edit: (task?: Task) => void;
  navigate: (page: Page) => void;
}) {
  const [selected, setSelected] = useState("");
  const items = tasks
    .slice()
    .sort((a, b) => (a.dueDate || "9999").localeCompare(b.dueDate || "9999"))
    .slice(0, 5);
  const task = items.find((t) => t.id === selected) || items[0];
  const member = members.find((m) => m.id === task?.assigneeId);
  return (
    <section className="task-spotlight">
      <div className="spotlight-heading">
        <div>
          <span className="eyebrow">Ближайшие сроки</span>
          <h2>В фокусе</h2>
        </div>
        <button className="spotlight-link" onClick={() => navigate("backlog")}>
          Все задачи <ArrowUpRight size={16} />
        </button>
      </div>
      {!task ? (
        <Empty
          title="Пока нет открытых задач"
          action={
            <button className="button" onClick={() => edit()}>
              Создать задачу
            </button>
          }
        />
      ) : (
        <div className="spotlight-content">
          <div className="spotlight-list" aria-label="Задачи в фокусе">
            {items.map((t) => (
              <button
                key={t.id}
                className={
                  "spotlight-item " + (t.id === task.id ? "selected" : "")
                }
                aria-pressed={t.id === task.id}
                onClick={() => setSelected(t.id)}
              >
                <span className={"status-dot " + t.status} />
                <span>
                  <strong>{t.title}</strong>
                  <small>
                    {t.externalId || t.project || "Локальная задача"}
                  </small>
                </span>
                <ArrowUpRight size={14} />
              </button>
            ))}
          </div>
          <article className="spotlight-detail" key={task.id}>
            <div className="spotlight-detail-meta">
              <span>{task.externalId || task.project || "Задача команды"}</span>
              <span className="spotlight-status">{statuses[task.status]}</span>
            </div>
            <h3>{task.title}</h3>
            <div className="spotlight-facts">
              <div>
                <span>Исполнитель</span>
                <strong>{member?.name || "Не назначен"}</strong>
              </div>
              <div>
                <span>Срок</span>
                <strong>
                  {task.dueDate ? dayLabel(task.dueDate) : "Не задан"}
                </strong>
              </div>
              <div>
                <span>Оценка</span>
                <strong>{task.estimate ? task.estimate + " ч" : "—"}</strong>
              </div>
            </div>
            <footer>
              {member ? <Avatar member={member} size="small" /> : <span />}
              <button onClick={() => edit(task)}>
                Открыть задачу <ArrowUpRight size={16} />
              </button>
            </footer>
          </article>
        </div>
      )}
    </section>
  );
}
