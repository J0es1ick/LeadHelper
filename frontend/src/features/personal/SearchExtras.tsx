import { useEffect } from "react";
import { endpoint } from "../../shared/api";
import { useData } from "../../app/store";
import { workspaceAccess } from "../../shared/access";
import { usePersonalPage } from "./use-personal";
import { useDebounced } from "../../shared/taskPages";
import { captureAction, type ActionPage } from "./model";
import type { Project } from "../projects/Projects";
export function SearchExtras({
  term,
  found,
  navigate,
  close,
}: {
  term: string;
  found: (value: boolean) => void;
  navigate: (page: "projects" | "team", id: string) => void;
  close: () => void;
}) {
  const { state } = useData();
  const query = useDebounced(term);
  const actions = usePersonalPage<ActionPage>(
    "/actions?status=all&limit=4&search=" + endpoint(query),
    !!query,
  );
  const projects = usePersonalPage<{ items: Project[] }>(
    "/projects?state=all&limit=4&search=" + endpoint(query),
    !!query &&
      !!state.settings.modules.projects &&
      workspaceAccess(state).projects,
  );
  const people =
    term && state.settings.modules.team
      ? state.members
          .filter(
            (m) =>
              !m.inactive &&
              (m.name + " " + m.role + " " + (m.groups || []).join(" "))
                .toLowerCase()
                .includes(term.toLowerCase()),
          )
          .slice(0, 4)
      : [];
  const count =
    (actions.data?.items.length || 0) +
    (projects.data?.items.length || 0) +
    people.length;
  useEffect(() => found(!!count), [count, found]);
  if (!term) return null;
  return (
    <>
      {actions.data?.items.map((v) => (
        <button
          className="search-result"
          key={v.id}
          onClick={() => {
            close();
            captureAction(v);
          }}
        >
          <span>
            {v.title}
            <small>Личное действие</small>
          </span>
        </button>
      ))}
      {projects.data?.items.map((v) => (
        <button
          className="search-result"
          key={v.id}
          onClick={() => navigate("projects", v.id)}
        >
          <span>
            {v.name}
            <small>Проект · {v.status}</small>
          </span>
        </button>
      ))}
      {people.map((v) => (
        <button
          className="search-result"
          key={v.id}
          onClick={() => navigate("team", v.id)}
        >
          <span>
            {v.name}
            <small>Участник · {v.role}</small>
          </span>
        </button>
      ))}
      {(actions.error || projects.error) && (
        <small className="muted pad">
          Часть результатов временно недоступна.
        </small>
      )}
    </>
  );
}
