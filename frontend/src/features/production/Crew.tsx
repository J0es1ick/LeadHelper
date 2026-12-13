import { useEffect, useMemo, useRef, useState } from "react";
import { RefreshCw, Search, Plus, ArrowUpRight } from "lucide-react";
import { api, dateKey, endpoint, initials } from "../../shared/api";
import type { RemoteItem, RemotePage, State } from "../../shared/types";
import {
  createRecord,
  taskAssignees,
  type Inventory,
  type Open,
} from "./model";

type Person = {
  id: string;
  name: string;
  role: string;
  department: string;
  url?: string;
};
function workshopDepartments(depts: RemoteItem[]) {
  const found = new Set(
    depts
      .filter((d) =>
        /производственн.*цех|цех производства|участок (сборки|сварки|покраски)|^(сборочный|заготовительный|малярный|сварочный) участок/i.test(
          d.title,
        ),
      )
      .map((d) => d.id),
  );
  for (let i = 0; i < depts.length; i++) {
    const size = found.size;
    for (const d of depts) if (d.parent && found.has(d.parent)) found.add(d.id);
    if (found.size === size) break;
  }
  return depts.filter((d) => found.has(d.id));
}
async function loadWorkshop(signal: AbortSignal) {
  const read = (query: string) =>
    api<RemotePage>(
      "/workspace/bitrix?kind=" + query,
      "GET",
      undefined,
      signal,
    );
  const groups = workshopDepartments((await read("departments")).items);
  if (!groups.length)
    throw Error("В Битрикс24 не найден производственный цех.");
  const members = new Map<string, Person>();
  const unavailable: string[] = [],
    empty: string[] = [];
  for (const dept of groups) {
    if (signal.aborted) throw new DOMException("Отменено", "AbortError");
    let cursor = "",
      count = 0;
    const seen = new Set<string>();
    try {
      do {
        seen.add(cursor);
        const result = await read(
          "people&status=active&department=" +
            endpoint(dept.id) +
            "&cursor=" +
            endpoint(cursor),
        );
        for (const p of result.items) {
          if (p.status !== "active") continue;
          count++;
          const prior = members.get(p.id);
          members.set(p.id, {
            id: p.id,
            name: p.title,
            role: p.text || "",
            department: prior
              ? prior.department + " · " + dept.title
              : dept.title,
            url: p.url,
          });
        }
        cursor = result.next || "";
      } while (cursor && !seen.has(cursor));
      if (!count) empty.push(dept.title);
    } catch (e) {
      if (signal.aborted) throw e;
      unavailable.push(dept.title);
    }
  }
  return {
    members: Array.from(members.values()),
    empty,
    error: unavailable.length
      ? "Не удалось обновить отделы — " + unavailable.join(", ")
      : "",
    updated: new Date(),
  };
}
export function useCrew(state: State, needed: boolean) {
  const demo = state.settings.demo;
  const [result, setResult] =
    useState<Awaited<ReturnType<typeof loadWorkshop>>>();
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const lastSync = useRef(0);
  useEffect(() => {
    if (!needed || demo) return;
    const abort = new AbortController();
    const run = async () => {
      if (abort.signal.aborted) return;
      setLoading(true);
      setError("");
      try {
        const team = await loadWorkshop(abort.signal);
        if (!abort.signal.aborted) {
          setResult(team);
          lastSync.current = Date.now();
        }
      } catch (e) {
        if (!abort.signal.aborted) setError((e as Error).message);
      } finally {
        if (!abort.signal.aborted) setLoading(false);
      }
    };
    if (Date.now() - lastSync.current >= 300000) void run();
    else setLoading(false);
    const interval = setInterval(() => {
      if (!document.hidden) void run();
    }, 300000);
    return () => {
      abort.abort();
      clearInterval(interval);
    };
  }, [needed, demo, refresh]);
  const people = useMemo(() => {
    const workshop = demo ? [] : (result?.members ?? []);
    const local: Person[] = state.members
      .filter((m) => !m.inactive && !workshop.some((p) => p.name === m.name))
      .map((m) => ({
        name: m.name,
        id: "local-" + m.id,
        role: m.role,
        department:
          m.departments?.map((d) => d.name).join(" · ") || "Команда LeadHelper",
      }));
    return [...workshop, ...local];
  }, [result, state.members, demo]);
  return {
    people,
    error: error || result?.error,
    loading,
    updated: result?.updated,
    empty: result?.empty,
    demo,
    refresh: () => {
      lastSync.current = 0;
      setRefresh((r) => r + 1);
    },
  };
}
export type Roster = ReturnType<typeof useCrew>;
export const workLine = (department: string) =>
  /свар/i.test(department)
    ? "Сварка"
    : /маляр/i.test(department)
      ? "Покраска"
      : /сбороч/i.test(department)
        ? "Сборка"
        : "Резка";
export function Crew({
  crew,
  inv,
  open,
  canWrite,
}: {
  crew: Roster;
  inv: Inventory;
  open: Open;
  canWrite: boolean;
}) {
  const [q, setQ] = useState(""),
    [department, setDept] = useState("");
  const filtered = crew.people.filter(
    (p) =>
      (!department || department === p.department) &&
      [p.department, p.role, p.name]
        .join(" ")
        .toLowerCase()
        .includes(q.trim().toLowerCase()),
  );
  const groups = Array.from(new Set(crew.people.map((p) => p.department)));
  return (
    <section className="mes-panel">
      <div className="mes-tools">
        <label className="mes-search">
          <Search size={16} />
          <input
            aria-label="Поиск по команде"
            placeholder="Сотрудник, должность или участок"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </label>
        <select
          aria-label="Участок"
          value={department}
          onChange={(e) => setDept(e.target.value)}
        >
          <option value="">Все отделы · {crew.people.length}</option>
          {groups.map((g) => (
            <option key={g}>{g}</option>
          ))}
        </select>
        {!crew.demo && (
          <button
            className="mes-btn soft"
            disabled={crew.loading}
            onClick={crew.refresh}
          >
            <RefreshCw size={15} />
            {crew.loading ? "Обновление…" : "Обновить из Битрикс24"}
          </button>
        )}
      </div>
      <div className="mes-crew-summary">
        {crew.demo
          ? "Демонстрационная команда"
          : crew.updated
            ? "Производственный цех Битрикс24 и команда LeadHelper · " +
              crew.updated.toLocaleTimeString("ru-RU")
            : "Команда LeadHelper"}
        {!!crew.empty?.length && (
          <div>Нет активных сотрудников · {crew.empty.join(", ")}</div>
        )}
        {crew.error && <p role="alert">{crew.error}</p>}
      </div>
      {filtered.map((p) => {
        const work = inv.board.tasks.filter(
          (t) =>
            taskAssignees(t).includes(p.name) &&
            !["finished", "cancelled"].includes(t.status),
        );
        return (
          <div key={p.id} className="mes-person">
            <span className="mes-product-mark">{initials(p.name)}</span>
            <div>
              <strong>{p.name}</strong>
              {p.url && (
                <a
                  href={p.url}
                  target="_blank"
                  rel="noreferrer"
                  aria-label="Профиль Битрикс24"
                >
                  <ArrowUpRight size={14} />
                </a>
              )}
              <small>{p.role || "Должность не указана"}</small>
            </div>
            <span>
              {p.department}
              <small>{p.url ? "Битрикс24" : "LeadHelper"}</small>
            </span>
            <a href={"#production/tasks/" + encodeURIComponent(p.name)}>
              Задачи · {work.length}
            </a>
            {canWrite && (
              <button
                className="mes-btn soft"
                onClick={() => {
                  const r = createRecord("tasks", dateKey());
                  if (r.kind === "tasks") {
                    r.value.owner = p.name;
                    r.value.line = workLine(p.department);
                    open(r, true);
                  }
                }}
              >
                <Plus size={14} />
                Задача
              </button>
            )}
          </div>
        );
      })}
      {!filtered.length && !crew.loading && (
        <p className="mes-muted">Сотрудников по этим условиям нет.</p>
      )}
    </section>
  );
}
