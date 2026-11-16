import type { Status, Task, TaskPage } from "./types";

type Move = {
  task: Task;
  status: Status;
  scope: string;
  phase: "start" | "saved" | "failed";
};
const listeners = new Set<(move: Move) => void>();
export function onTaskMove(listener: (move: Move) => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
export function beginTaskMove(task: Task, status: Status, scope: string) {
  const emit = (phase: Move["phase"]) =>
    listeners.forEach((listener) => listener({ task, status, scope, phase }));
  emit("start");
  return (saved: boolean) => emit(saved ? "saved" : "failed");
}
export function moveTaskPage(
  page: TaskPage | null,
  task: Task,
  status: Status,
  filter: string,
): TaskPage | null {
  if (!page) return page;
  const matches = (s: string) =>
    filter === "all" ||
    !filter ||
    filter === s ||
    (filter === "active" && s !== "done");
  const was = matches(task.status),
    now = matches(status);
  const items = page.items.filter((t) => t.id !== task.id);
  if (now) items.unshift({ ...task, status });
  const total = Math.max(0, page.total + Number(now) - Number(was));
  return {
    ...page,
    items: items.slice(0, page.limit),
    total,
    pages: Math.max(1, Math.ceil(total / page.limit)),
  };
}
