export interface ResourceRef {
  kind: string;
  provider?: string;
  connectionId?: string;
  externalId?: string;
  url?: string;
}
export interface ActionItem {
  id: string;
  title: string;
  body: string;
  status: "open" | "waiting" | "snoozed" | "done";
  projectId?: string;
  dueDate?: string;
  remindAt?: string;
  source?: ResourceRef;
  taskId?: string;
  requestId?: string;
  version: number;
  createdAt: string;
  updatedAt: string;
}
export interface ActionPage {
  items: ActionItem[];
  total: number;
  page: number;
  limit: number;
  counts: Record<string, number>;
}
export interface ContextItem {
  id: string;
  projectId: string;
  kind: string;
  title: string;
  body: string;
  resource?: ResourceRef;
  version: number;
  updatedAt: string;
}
export interface ContextPage {
  items: ContextItem[];
  total: number;
  page: number;
  limit: number;
}
export const actionStates = {
  open: "К действию",
  waiting: "Ожидаю",
  snoozed: "Отложено",
  done: "Готово",
};
export const contextKinds: Record<string, string> = {
  task: "Задача",
  discussion: "Обсуждение",
  document: "Документ",
  meeting: "Встреча",
  decision: "Решение",
  note: "Заметка",
};
export function captureAction(value: Partial<ActionItem>) {
  window.dispatchEvent(
    new CustomEvent("leadhelper:capture-action", { detail: value }),
  );
}
export function openActionSource(source: ResourceRef) {
  window.dispatchEvent(
    new CustomEvent("leadhelper:source-focus", { detail: source }),
  );
}
