import { contextStorageKey } from "../shared/context";
import { workspaceTimezone } from "../shared/work-rules";
import { useEffect, useState } from "react";
import { BellRing, Plus, X } from "lucide-react";
import { useData } from "./store";
import { api, dateKey, shiftDay } from "../shared/api";
import { poll } from "../shared/live";
import type { CalendarPage } from "../shared/types";
import { dueReminders, type CalendarNotice } from "./reminder-model";
import {
  calendarNotices,
  deliveredReminders,
  openCalendarNotice,
  reminderSettings,
} from "./reminder-store";
import "./calendar-reminders.css";
import { notificationRemoteText } from "../features/integrations/bitrix-model";

function desktopReminder(notice: CalendarNotice) {
  try {
    if (
      localStorage.getItem(
        contextStorageKey("leadhelper.notifications.desktop"),
      ) !== "on" ||
      !("Notification" in window) ||
      Notification.permission !== "granted"
    )
      return;
    const popup = new Notification(
      "Напоминание · " +
        notificationRemoteText(notice.title, "Событие календаря"),
      {
        body: notificationRemoteText(notice.text),
        tag: "leadhelper-reminder-" + notice.id,
      },
    );
    popup.onclick = () => {
      openCalendarNotice(notice);
      popup.close();
    };
  } catch {
    /* The reminder remains in the notification center. */
  }
}
// Mounted at workspace level: reminders keep working on any page. Only a fresh
// calendar snapshot may schedule alerts, so offline/deleted events do not fire.
export function useCalendarReminders() {
  const { state, notify } = useData();
  const [calendarRevision, setCalendarRevision] = useState(0);
  useEffect(() => {
    const update = () => setCalendarRevision((n) => n + 1);
    window.addEventListener("leadhelper:calendar-updated", update);
    return () => window.removeEventListener("leadhelper:calendar-updated", update);
  }, []);
  const preferences = reminderSettings.use();
  const enabled =
    preferences.enabled &&
    !state.settings.demo &&
    !!state.settings.modules.bitrix;
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    let snapshot: CalendarPage | null = null,
      fetchedAt = 0;
    let checking = false;
    async function check() {
      if (
        checking ||
        controller.signal.aborted ||
        !snapshot ||
        Date.now() - fetchedAt > 60000
      )
        return;
      checking = true;
      const deliver = () => {
        if (controller.signal.aborted || !snapshot) return;
        const now = Date.now();
        const current = calendarNotices
          .get()
          .filter((n) => now - Date.parse(n.eventEnd) < 7 * 86400000);
        const due = dueReminders(snapshot.events, reminderSettings.get(), now);
        const delivered = Object.fromEntries(
          Object.entries(deliveredReminders.get()).filter(
            ([, end]) => end + 86400000 > now,
          ),
        );
        const fresh = due.filter(
          (n) => !delivered[n.id] && !current.some((old) => old.id === n.id),
        );
        for (const notice of fresh)
          delivered[notice.id] = Date.parse(notice.eventEnd);
        if (
          JSON.stringify(delivered) !== JSON.stringify(deliveredReminders.get())
        )
          deliveredReminders.set(delivered);
        // Keep read tombstones to prevent reloads/multiple tabs from alerting again.
        const previous = current.map((n) => ({
          ...n,
          read:
            n.read ||
            Date.parse(n.eventEnd) <= now ||
            !snapshot!.events.some(
              (e) =>
                e.id === n.eventId &&
                e.start === n.eventStart &&
                e.url === n.url,
            ) ||
            fresh.some(
              (next) => next.eventId === n.eventId && next.url === n.url,
            ),
        }));
        const next = [...fresh, ...previous].slice(0, 400);
        if (JSON.stringify(next) !== JSON.stringify(calendarNotices.get()))
          calendarNotices.set(next);
        for (const notice of fresh) desktopReminder(notice);
        if (fresh.length && document.visibilityState === "visible")
          notify(
            fresh.length === 1
              ? `${notificationRemoteText(fresh[0].title, "Событие календаря")} · ${notificationRemoteText(fresh[0].text)}`
              : `Напоминания о событиях: ${fresh.length}`,
          );
      };
      try {
        if (navigator.locks)
          await navigator.locks.request(
            "leadhelper-calendar-reminders",
            deliver,
          );
        else deliver();
      } finally {
        checking = false;
      }
    }
    poll(
      async () => {
        const from = dateKey();
        const value = await api<CalendarPage>(
          "/calendar?from=" + from + "&to=" + shiftDay(from, 2),
          "GET",
          undefined,
          controller.signal,
        );
        if (!controller.signal.aborted) {
          snapshot = value;
          fetchedAt = Date.now();
          await check();
        }
      },
      { signal: controller.signal, interval: 30000, background: true },
    );
    const timer = window.setInterval(() => void check(), 5000);
    return () => {
      controller.abort();
      clearInterval(timer);
    };
  }, [
    enabled,
    calendarRevision,
    preferences,
    state.settings.email,
    state.teamSync?.accountId,
    state.bitrixCounters?.accountId,
    notify,
  ]);
}

export function CalendarReminderSettings() {
  const preferences = reminderSettings.use();
  const { state } = useData();
  const [custom, setCustom] = useState("");
  const [error, setError] = useState("");
  function toggleMinute(minute: number) {
    const minutes = preferences.minutes.includes(minute)
      ? preferences.minutes.filter((m) => m !== minute)
      : [...preferences.minutes, minute].sort((a, b) => b - a);
    if (minutes.length > 8) {
      setError("Можно выбрать до 8 напоминаний на событие");
      return;
    }
    reminderSettings.set({ ...preferences, minutes });
    setError("");
  }
  function add() {
    const minute = Number(custom);
    if (
      !custom.trim() ||
      !Number.isInteger(minute) ||
      minute < 0 ||
      minute > 1440
    ) {
      setError("Укажите от 0 до 1440 минут");
      return;
    }
    if (!preferences.minutes.includes(minute)) toggleMinute(minute);
    else setError("");
    setCustom("");
  }
  return (
    <div className="calendar-reminder-settings">
      <div className="reminder-heading">
        <span className="reminder-icon">
          <BellRing size={19} />
        </span>
        <div>
          <strong>Напоминания о событиях</strong>
          <p>Созвоны, встречи и другие события календаря Битрикса.</p>
        </div>
        <button
          type="button"
          role="switch"
          aria-label="Напоминания о событиях"
          aria-checked={preferences.enabled}
          className={"toggle " + (preferences.enabled ? "on" : "")}
          onClick={() =>
            reminderSettings.set({
              ...preferences,
              enabled: !preferences.enabled,
            })
          }
        >
          <span />
        </button>
      </div>
      {preferences.enabled && (
        <div className="reminder-options">
          <span className="reminder-label">За сколько минут напомнить</span>
          <div className="reminder-presets">
            {[0, 2, 5, 15, 30, 60].map((m) => (
              <button
                type="button"
                key={m}
                aria-pressed={preferences.minutes.includes(m)}
                className={
                  "button small " +
                  (preferences.minutes.includes(m) ? "selected" : "")
                }
                onClick={() => toggleMinute(m)}
              >
                {m ? `${m} мин` : "В начале"}
              </button>
            ))}
          </div>
          <div className="reminder-custom">
            <label>
              Своё время, мин
              <input
                type="number"
                min={0}
                max={1440}
                step={1}
                value={custom}
                onChange={(e) => setCustom(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    add();
                  }
                }}
              />
            </label>
            <button type="button" className="button" onClick={add}>
              <Plus size={15} />
              Добавить
            </button>
          </div>
          <div className="reminder-presets">
            {preferences.minutes
              .filter((m) => ![0, 2, 5, 15, 30, 60].includes(m))
              .map((m) => (
                <button
                  type="button"
                  className="button small selected"
                  key={m}
                  onClick={() => toggleMinute(m)}
                  aria-label={`Убрать напоминание за ${m} мин`}
                >
                  {m} мин
                  <X size={13} />
                </button>
              ))}
          </div>
          {error && (
            <p className="reminder-error" role="alert">
              {error}
            </p>
          )}
          <p className="reminder-hint" role="status">
            {preferences.minutes.length
              ? "Напомним: " +
                preferences.minutes
                  .map((m) => (m ? `за ${m} мин` : "в начале"))
                  .join(", ") +
                "."
              : "Выберите хотя бы одно время для событий с указанием часа."}
          </p>
          <label className="reminder-all-day">
            <input
              type="checkbox"
              checked={preferences.allDay}
              onChange={(e) =>
                reminderSettings.set({
                  ...preferences,
                  allDay: e.target.checked,
                })
              }
            />
            Также напоминать о событиях на весь день
          </label>
          {preferences.allDay && (
            <label className="reminder-time">
              Время напоминания · {workspaceTimezone()}
              <input
                type="time"
                required
                value={preferences.allDayTime}
                onChange={(e) => {
                  if (e.target.value)
                    reminderSettings.set({
                      ...preferences,
                      allDayTime: e.target.value,
                    });
                }}
              />
            </label>
          )}
          {!state.settings.modules.bitrix && (
            <p className="reminder-hint">
              Включите интеграцию с Битриксом, чтобы получать события.
            </p>
          )}
          <p className="reminder-hint">
            Сохраняется сразу в этом браузере. Напоминания появляются в центре
            уведомлений; для пушей включите уведомления на рабочем столе.
            Работают, пока вкладка сервиса открыта, в том числе в фоне.
          </p>
        </div>
      )}
    </div>
  );
}
