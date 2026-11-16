import type { State, Task, WorkspaceAccess } from "./types";

export function workspaceAccess(state: State): WorkspaceAccess {
  return (
    state.access || {
      role: "lead",
      profession: "other",
      source: "legacy",
      selfId: "",
      teamRead: true,
      teamManage: true,
      projects: true,
      excludeLeads: false,
    }
  );
}
export function canEditTask(state: State, task: Task) {
  const access = workspaceAccess(state);
  return (
    access.teamManage ||
    task.personal ||
    (!!access.selfId && task.assigneeId === access.selfId)
  );
}
export function pageAllowed(state: State, page: string) {
  const access = workspaceAccess(state);
  return (
    (page !== "team" || access.teamRead) &&
    (page !== "projects" || access.projects)
  );
}
