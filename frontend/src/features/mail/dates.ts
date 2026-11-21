import { workspaceTimezone } from "../../shared/work-rules";
import { dateKey, shiftDay } from "../../shared/api";
export const dayKey = (date: string) => dateKey(new Date(date));
export function dayLabel(date: string) {
  const today = dateKey();
  if (dayKey(date) === today) return "Сегодня";
  if (dayKey(date) === shiftDay(today, -1)) return "Вчера";
  return new Date(date).toLocaleDateString("ru-RU", {
    timeZone: workspaceTimezone(),
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}
