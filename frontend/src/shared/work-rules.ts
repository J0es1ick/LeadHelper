import type { Member } from "./types";

export interface WorkRules {
  timezone: string;
  weekStart: number;
  workDays: number[];
  hoursPerDay: number;
  holidays: string[];
}
export const defaultWorkRules: WorkRules = {
  timezone: "Europe/Moscow",
  weekStart: 1,
  workDays: [1, 2, 3, 4, 5],
  hoursPerDay: 8,
  holidays: [],
};
let rules = defaultWorkRules;
export function configureWorkRules(value?: WorkRules) {
  rules = value || defaultWorkRules;
}
export const getWorkRules = () => rules;
export const workspaceTimezone = () => rules.timezone;
export function availableHours(
  member: Member,
  from: string,
  to: string,
  config = rules,
) {
  let total = 0;
  if (!config.workDays.length) return 0;
  const end = new Date(to + "T12:00:00Z");
  for (
    let day = new Date(from + "T12:00:00Z"), count = 0;
    day <= end && count < 367;
    day.setUTCDate(day.getUTCDate() + 1), count++
  ) {
    const date = day.toISOString().slice(0, 10);
    if (
      config.workDays.includes(day.getUTCDay()) &&
      !config.holidays.includes(date) &&
      !member.absences?.some((a) => a.from <= date && a.to >= date)
    )
      total += member.capacity / config.workDays.length;
  }
  return Math.round(total * 100) / 100;
}

// Resolve a wall-clock date/time in an IANA zone, including DST transitions.
export function zonedTime(
  day: string,
  hour = 0,
  minute = 0,
  zone = rules.timezone,
) {
  const wanted = Date.parse(
    day +
      "T" +
      String(hour).padStart(2, "0") +
      ":" +
      String(minute).padStart(2, "0") +
      ":00Z",
  );
  let value = wanted;
  const format = new Intl.DateTimeFormat("en-CA", {
    timeZone: zone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  });
  for (let i = 0; i < 4; i++) {
    const p = Object.fromEntries(
      format.formatToParts(value).map((p) => [p.type, p.value]),
    );
    const wall = Date.parse(
      `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}Z`,
    );
    const delta = wanted - wall;
    if (!delta) return new Date(value);
    value += delta;
  }
  throw new Error(
    "Это время не существует в выбранном часовом поясе из-за перевода часов. Выберите другое время.",
  );
}
