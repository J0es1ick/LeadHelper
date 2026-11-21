import { workspaceTimezone, zonedTime } from "../shared/work-rules";
import type { CalendarEvent, InboxNotification } from "../shared/types";

export type ReminderPreferences = {
  enabled: boolean;
  minutes: number[];
  allDay: boolean;
  allDayTime: string;
};
export const defaultReminders: ReminderPreferences = {
  enabled: false,
  minutes: [5],
  allDay: false,
  allDayTime: "09:00",
};
export type CalendarNotice = InboxNotification & {
  eventId: string;
  eventStart: string;
  eventEnd: string;
  url: string;
};
export function reminderPreferences(
  value: Partial<ReminderPreferences> | null,
): ReminderPreferences {
  return {
    enabled: value?.enabled === true,
    minutes: [
      ...new Set(
        (Array.isArray(value?.minutes) ? value.minutes : [5]).filter(
          (v) => Number.isInteger(v) && v >= 0 && v <= 1440,
        ),
      ),
    ]
      .sort((a, b) => b - a)
      .slice(0, 8),
    allDay: value?.allDay === true,
    allDayTime: /^([01]\d|2[0-3]):[0-5]\d$/.test(value?.allDayTime || "")
      ? value!.allDayTime!
      : "09:00",
  };
}
export function reminderEventKey(
  event: Pick<CalendarEvent, "id" | "start" | "url">,
) {
  return JSON.stringify([event.url, event.id, event.start]);
}
// After sleep/opening the app, send only the nearest due reminder, never a
// burst of missed 15/5/2-minute reminders or an alert for an ended meeting.
export function dueReminders(
  events: CalendarEvent[],
  preferences: ReminderPreferences,
  now: number,
) {
  if (!preferences.enabled) return [];
  const candidates: CalendarNotice[] = [];
  for (const event of events) {
    const start = Date.parse(event.start),
      end = Date.parse(event.end);
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= now)
      continue;
    let offset: number | undefined;
    if (event.allDay) {
      if (!preferences.allDay) continue;
      const [hour, minute] = preferences.allDayTime.split(":").map(Number);
      const due = zonedTime(event.start.slice(0, 10), hour, minute).getTime();
      if (now < due || now - due > 3600000) continue;
      offset = -1;
    } else {
      if (now > start + 60000) continue;
      offset = preferences.minutes
        .filter((m) => now >= start - m * 60000)
        .sort((a, b) => a - b)[0];
      if (offset === undefined) continue;
    }
    const key = reminderEventKey(event);
    const clock = new Date(start).toLocaleTimeString("ru-RU", {
      timeZone: workspaceTimezone(),
      hour: "2-digit",
      minute: "2-digit",
    });
    const remaining = Math.max(0, Math.ceil((start - now) / 60000));
    const when = event.allDay
      ? "Событие на весь день"
      : remaining
        ? `Через ${remaining} мин · ${clock}`
        : "Событие начинается";
    candidates.push({
      id: key + ":" + (event.allDay ? preferences.allDayTime : offset),
      provider: "calendar",
      title: event.title,
      text: when + (event.location ? " · " + event.location : ""),
      target: new Intl.DateTimeFormat("en-CA", {
        timeZone: workspaceTimezone(),
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).format(new Date(start)),
      at: new Date(now).toISOString(),
      read: false,
      eventId: event.id,
      eventStart: event.start,
      eventEnd: event.end,
      url: event.url,
    });
  }
  return candidates;
}
