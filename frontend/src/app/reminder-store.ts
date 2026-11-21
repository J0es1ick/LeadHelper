import { contextStorageKey } from "../shared/context";
import { useSyncExternalStore } from "react";
import {
  defaultReminders,
  reminderPreferences,
  type CalendarNotice,
  type ReminderPreferences,
} from "./reminder-model";

function browserStore<T>(
  key: string,
  initial: T,
  parse: (value: unknown) => T,
) {
  let raw: string | null | undefined;
  let current = initial;
  let volatile = false;
  const event = key + ":changed";
  function get() {
    if (volatile) return current;
    try {
      const next = localStorage.getItem(contextStorageKey(key));
      if (next !== raw) {
        raw = next;
        current = next ? parse(JSON.parse(next)) : initial;
      }
    } catch {
      /* Keep this session's setting if storage is unavailable. */
    }
    return current;
  }
  function set(value: T) {
    current = value;
    try {
      raw = JSON.stringify(value);
      localStorage.setItem(contextStorageKey(key), raw);
      volatile = false;
    } catch {
      volatile = true;
    }
    window.dispatchEvent(new Event(event));
  }
  function subscribe(listener: () => void) {
    window.addEventListener(event, listener);
    window.addEventListener("storage", listener);
    return () => {
      window.removeEventListener(event, listener);
      window.removeEventListener("storage", listener);
    };
  }
  return { get, set, use: () => useSyncExternalStore(subscribe, get) };
}
export const reminderSettings = browserStore<ReminderPreferences>(
  "leadhelper.calendar.reminders",
  defaultReminders,
  (value) =>
    reminderPreferences(value && typeof value === "object" ? value : null),
);
export const calendarNotices = browserStore<CalendarNotice[]>(
  "leadhelper.calendar.notices",
  [],
  (value) =>
    Array.isArray(value)
      ? value
          .filter(
            (n) =>
              n &&
              n.provider === "calendar" &&
              typeof n.id === "string" &&
              typeof n.eventEnd === "string",
          )
          .slice(0, 400)
      : [],
);
// Separate delivery history prevents repeats when a busy day's notices exceed
// the notification center's display limit.
export const deliveredReminders = browserStore<Record<string, number>>(
  "leadhelper.calendar.delivered",
  {},
  (value) =>
    value && typeof value === "object" && !Array.isArray(value)
      ? Object.fromEntries(
          Object.entries(value).filter(
            ([, end]) => typeof end === "number" && Number.isFinite(end),
          ),
        )
      : {},
);
export const activeCalendarNotices = (notices: CalendarNotice[]) =>
  notices.filter((n) => Date.parse(n.eventEnd) > Date.now());
export function readCalendarNotice(id: string) {
  calendarNotices.set(
    calendarNotices
      .get()
      .map((n) => (id === "all" || id === n.id ? { ...n, read: true } : n)),
  );
}
export function openCalendarNotice(notice: CalendarNotice) {
  readCalendarNotice(notice.id);
  window.focus();
  window.dispatchEvent(
    new CustomEvent("leadhelper:calendar-focus", { detail: notice.target }),
  );
}
