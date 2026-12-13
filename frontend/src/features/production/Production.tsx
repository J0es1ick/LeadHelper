import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ListChecks,
  Users,
  Warehouse,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Box,
  Boxes,
  BookOpenCheck,
  PanelsTopLeft,
  ClipboardList,
  Factory,
  History,
  LayoutDashboard,
  Menu,
  PackagePlus,
  Plus,
  RefreshCw,
  Truck,
  X,
  type LucideIcon,
} from "lucide-react";
import { useData } from "../../app/store";
import { useNavigation } from "../../app/navigation";
import { AnimatedTabs } from "../../shared/AnimatedTabs";
import { CatalogImport, DeviceCatalog } from "./DeviceCatalog";
import { sameDevice } from "./catalog";
import { ThemeToggle } from "../../app/theme";
import { UpdateNotice } from "../../app/UpdateNotice";
import { api, APIError, dateKey, dayLabel } from "../../shared/api";
import { poll } from "../../shared/live";
import {
  collection,
  createRecord,
  inventory,
  tabs,
  type Board,
  type Device,
  type Kind,
  type Open,
  type OpenRecord,
  type Tab,
  type TaskPlan,
} from "./model";
import { WorkTasks, Stock, ownerFilter } from "./Work";
import { Crew, useCrew } from "./Crew";
import { saveChange } from "./Media";
import { Overview } from "./Overview";
import { ListView } from "./Lists";
import { Editor } from "./Editor";
import { Details } from "./Details";
import "./production.css";

const groups: { title: string; items: [Tab, LucideIcon][] }[] = [
  {
    title: "Управление",
    items: [
      ["overview", LayoutDashboard],
      ["tasks", ListChecks],
      ["orders", ClipboardList],
      ["devices", Box],
    ],
  },
  {
    title: "Склад и логистика",
    items: [
      ["stock", Warehouse],
      ["parts", Boxes],
      ["receipts", PackagePlus],
      ["shipments", Truck],
    ],
  },
  {
    title: "Ресурсы",
    items: [
      ["team", Users],
      ["guides", BookOpen],
      ["activity", History],
    ],
  },
];
type Result = {
  board?: Board;
  demo: boolean;
  shared: boolean;
  readOnly: boolean;
};
type Dialog = {
  record: OpenRecord;
  editing: boolean;
  revision: string;
  initialRevision: string;
};
function route() {
  const [, key, filter] = location.hash.split("/");
  return {
    tab: (Object.hasOwn(tabs, key) ? key : "overview") as Tab,
    filter: filter || "",
  };
}
function sidebarMode(data: Result) {
  if (data.demo) return "Деморежим";
  return data.shared ? "Общая база" : "Локальная база";
}
export default function Production() {
  const { state, notify, toast } = useData();
  const [{ tab, filter }, setRoute] = useState(route);
  const navigation = useNavigation();
  const [taskLine, setTaskLine] = useState(""),
    [taskDevice, setTaskDevice] = useState("");
  const [importing, setImporting] = useState(false);
  const [sidebar, setSidebar] = useState(false);
  const [data, setData] = useState<Result>({
    demo: state.settings.demo,
    shared: false,
    readOnly: false,
  });
  const [error, setError] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const revision = useRef("");
  const requestId = useRef(0);
  const inv = useMemo(
    () => (data.board ? inventory(data.board) : null),
    [data.board],
  );
  const canWrite = !data.readOnly;
  const crew = useCrew(
    state,
    tab === "team" ||
      tab === "tasks" ||
      (dialog?.editing &&
        (dialog.record.kind === "orders" || dialog.record.kind === "tasks")) ||
      false,
  );
  const accept = useCallback(
    (response: Result) => {
      if (response.demo !== state.settings.demo)
        throw new Error("Сменился режим работы. Обновите страницу.");
      if (response.board) {
        if (!Array.isArray(response.board.tasks))
          throw new Error("Для задач и вложений обновите сервер производства.");
        revision.current = response.board.revision;
      }
      setData((previous) => ({
        ...response,
        board: response.board ?? previous.board,
      }));
      setError("");
    },
    [state.settings.demo],
  );
  const refresh = useCallback(
    async (signal?: AbortSignal) => {
      const request = ++requestId.current;
      try {
        const response = await api<Result>(
          "/production?revision=" + encodeURIComponent(revision.current),
          "GET",
          undefined,
          signal,
        );
        if (!signal?.aborted && request === requestId.current) accept(response);
      } catch (err) {
        if (signal?.aborted || request !== requestId.current) return;
        setError(
          err instanceof APIError && err.status === 404
            ? "Обновите сервер LeadHelper, чтобы запустить модуль производства."
            : (err as Error).message,
        );
      }
    },
    [accept],
  );
  useEffect(() => {
    const controller = new AbortController();
    poll(() => refresh(controller.signal), {
      signal: controller.signal,
      interval: 10000,
    });
    function change() {
      const next = route();
      setRoute(next);
      if (next.tab !== "tasks") {
        setTaskLine("");
        setTaskDevice("");
      }
      setSidebar(false);
      window.scrollTo(0, 0);
    }
    function escape(e: KeyboardEvent) {
      if (e.key === "Escape") setSidebar(false);
    }
    window.addEventListener("hashchange", change);
    window.addEventListener("keydown", escape);
    return () => {
      controller.abort();
      window.removeEventListener("hashchange", change);
      window.removeEventListener("keydown", escape);
    };
  }, [refresh]);
  const open: Open = (record, editing = false) =>
    setDialog({
      record,
      editing,
      revision: revision.current,
      initialRevision: revision.current,
    });
  function nextKind(kind: Kind): Kind {
    if (!inv) return kind;
    if (kind === "shipments" && !inv.board.orders.length)
      return nextKind("orders");
    if (kind === "orders" && !inv.board.devices.length) return "devices";
    if (kind === "receipts" && !inv.board.parts.length) return "parts";
    return kind;
  }
  function add(kind: Kind) {
    const record = createRecord(nextKind(kind), dateKey());
    if (record.kind === "tasks" && tab === "tasks") {
      if (taskLine) record.value.line = taskLine;
      record.value.owner = ownerFilter(filter);
      record.value.deviceId = taskDevice;
    }
    open(record, true);
  }
  async function save(
    fields: Record<string, unknown>,
    remove: boolean,
    uploads: File[],
    plan: TaskPlan,
  ) {
    if (!dialog) return;
    const { record } = dialog;
    try {
      const result = await saveChange<Result>(
        {
          revision: dialog.revision,
          demo: data.demo,
          kind: record.kind,
          id: record.value.id,
          remove,
          data: fields,
          ...plan,
        },
        uploads,
      );
      requestId.current++;
      accept(result);
      setDialog(null);
      notify(
        remove
          ? "Запись удалена"
          : plan.generate.length
            ? "Задачи созданы · " + plan.generate.length
            : "Сохранено · " + fields.name,
      );
    } catch (err) {
      if (err instanceof APIError && err.status === 409) await refresh();
      throw err;
    }
  }
  function currentRecord() {
    if (!dialog || !inv) return;
    const { record } = dialog;
    if (!record.value.id) return record;
    const value = inv.board[record.kind].find((r) => r.id === record.value.id);
    if (value) return { kind: record.kind, value } as OpenRecord;
  }
  function reload() {
    if (
      !window.confirm(
        "Загрузить актуальные данные и сбросить изменения в форме?",
      )
    )
      return;
    const current = currentRecord();
    if (current) open(current, true);
    else setDialog(null);
  }
  const action: Kind =
    tab === "overview" ||
    tab === "activity" ||
    tab === "stock" ||
    tab === "team"
      ? "orders"
      : tab;
  const target =
    tab === "overview" && !inv?.board.parts.length ? "parts" : nextKind(action);
  const selected = currentRecord();
  const props = { open, canWrite, add };
  async function importDevices(
    devices: Device[],
    progress: (n: number) => void,
  ) {
    if (!data.board || !canWrite || data.demo) return;
    let board = data.board;
    let added = 0;
    try {
      for (const device of devices) {
        if (board.devices.some((current) => sameDevice(device, current)))
          continue;
        const response = await api<Result>("/production", "POST", {
          revision: board.revision,
          demo: false,
          kind: "devices",
          id: "",
          data: device,
        });
        if (!response.board) throw new Error("Сервер не подтвердил добавление");
        board = response.board;
        requestId.current++;
        accept(response);
        progress(++added);
      }
      notify("Добавлено устройств · " + added);
    } catch (err) {
      await refresh();
      throw new Error(
        "Добавлено " +
          added +
          " из " +
          devices.length +
          ". " +
          (err as Error).message +
          " После проверки можно продолжить.",
      );
    }
  }
  const expanded = navigation === "expanded";
  const sections = groups.find((group) =>
    group.items.some(([id]) => id === tab),
  )!.items;
  const controls = (
    <div
      className={
        "workspace-tools " + (expanded ? "sidebar-tools" : "topbar-right")
      }
    >
      <span className={"mode-badge " + (!data.demo && !error ? "real" : "")}>
        <i />
        {error ? "Нет связи" : !inv ? "Загрузка" : sidebarMode(data)}
        {inv && data.readOnly ? " · Просмотр" : ""}
      </span>
      <button
        className="icon-button"
        aria-label="Обновить данные"
        title="Обновить данные"
        disabled={refreshing}
        onClick={async () => {
          setRefreshing(true);
          await refresh();
          setRefreshing(false);
        }}
      >
        <RefreshCw size={17} />
      </button>
      <ThemeToggle />
    </div>
  );
  const menuButton = (
    <button
      className={"icon-button " + (expanded ? "floating-menu" : "mobile-menu")}
      aria-label="Открыть меню производства"
      aria-expanded={sidebar}
      onClick={() => setSidebar(true)}
    >
      <Menu size={20} />
    </button>
  );
  return (
    <div className={"app-shell mes navigation-" + navigation}>
      <div className="ambient-canvas" aria-hidden="true">
        <span />
        <span />
        <span />
      </div>
      <aside
        className={"sidebar " + (sidebar ? "open" : "")}
        aria-label="Панель производства"
      >
        <button
          className="icon-button sidebar-close"
          aria-label="Закрыть меню"
          onClick={() => setSidebar(false)}
        >
          <X size={18} />
        </button>
        <a
          className="brand"
          href="#production/overview"
          aria-label="Производство"
          onClick={() => setSidebar(false)}
        >
          <span className="brand-mark">
            <Factory size={22} />
          </span>
          <span className="brand-name">Производство</span>
        </a>
        <div className="sidebar-scroll">
          <nav aria-label="Производство">
            {groups.map((group) => (
              <div key={group.title} className="nav-group">
                <div className="nav-section-label">{group.title}</div>
                {group.items.map(([id, Icon]) => (
                  <a
                    key={id}
                    href={"#production/" + id}
                    className={"nav-item " + (tab === id ? "active" : "")}
                    aria-label={tabs[id]}
                    title={tabs[id]}
                    aria-current={tab === id ? "page" : undefined}
                    onClick={() => setSidebar(false)}
                  >
                    <Icon size={19} />
                    <span>{tabs[id]}</span>
                    {id === "parts" && !!inv?.shortages.length && (
                      <span className="nav-badge" title="Позиций с дефицитом">
                        {inv.shortages.length}
                      </span>
                    )}
                  </a>
                ))}
              </div>
            ))}
          </nav>
        </div>
        <div className="sidebar-bottom">
          {expanded && controls}
          <a
            className="nav-item mes-return"
            href="#dashboard"
            aria-label="В LeadHelper"
            title="В LeadHelper"
          >
            {expanded ? <ArrowLeft size={18} /> : <PanelsTopLeft size={18} />}
            <span>В LeadHelper</span>
          </a>
        </div>
      </aside>
      {sidebar && (
        <button
          className="sidebar-scrim"
          aria-label="Скрыть меню"
          onClick={() => setSidebar(false)}
        />
      )}
      <div className="app-body">
        {expanded ? (
          menuButton
        ) : (
          <header className="topbar">
            <div className="breadcrumb">
              {menuButton}
              <a href="#dashboard" className="mes-home" title="В LeadHelper">
                <ArrowLeft size={15} /> LeadHelper
              </a>
            </div>
            <AnimatedTabs
              className="workspace-tabs"
              label="Разделы производства"
              activeKey={tab}
            >
              {sections.map(([id]) => (
                <button
                  key={id}
                  aria-current={tab === id ? "page" : undefined}
                  onClick={() => (location.hash = "production/" + id)}
                >
                  {id === "orders" ? "План" : tabs[id]}
                </button>
              ))}
            </AnimatedTabs>
            {controls}
          </header>
        )}
        <main
          className="main-content mes-content"
          key={tab}
          data-page="production"
        >
          <UpdateNotice />
          <div className="page-heading heading-flex mes-heading">
            <div>
              <div className="eyebrow">
                {tab === "overview"
                  ? dayLabel(dateKey(), {
                      weekday: "long",
                      day: "numeric",
                      month: "long",
                    })
                  : "Производство"}
              </div>
              <h1>{tab === "overview" ? "Обзор производства" : tabs[tab]}</h1>
            </div>
            {inv &&
              tab !== "activity" &&
              tab !== "team" &&
              tab !== "stock" &&
              canWrite && (
                <div className="mes-heading-actions">
                  {tab === "devices" && !data.demo && (
                    <button
                      className="button"
                      onClick={() => setImporting(true)}
                    >
                      <BookOpenCheck size={17} />
                      Из Confluence
                    </button>
                  )}
                  <button
                    className="button primary"
                    onClick={() => add(target)}
                  >
                    <Plus size={17} />
                    {collection[target].add}
                  </button>
                </div>
              )}
          </div>
          {error && (
            <div className="mes-alert" role="alert">
              {error}{" "}
              <button onClick={() => void refresh()}>
                Повторить <ArrowRight size={14} />
              </button>
            </div>
          )}
          {!inv && !error && <p role="status">Загружаем данные…</p>}
          {inv &&
            (tab === "overview" ? (
              <Overview
                {...props}
                inv={inv}
                showLine={(line) => {
                  setTaskLine(line);
                  location.hash = "production/tasks";
                }}
              />
            ) : tab === "team" ? (
              <Crew crew={crew} inv={inv} open={open} canWrite={canWrite} />
            ) : tab === "tasks" ? (
              <WorkTasks
                line={taskLine}
                setLine={setTaskLine}
                device={taskDevice}
                setDevice={setTaskDevice}
                {...props}
                inv={inv}
                filter={filter}
                update={async (task) => {
                  try {
                    const result = await api<Result>("/production", "POST", {
                      revision: inv.board.revision,
                      demo: data.demo,
                      kind: "tasks",
                      id: task.id,
                      data: task,
                    });
                    requestId.current++;
                    accept(result);
                  } catch (e) {
                    if (e instanceof APIError && e.status === 409)
                      await refresh();
                    throw e;
                  }
                }}
              />
            ) : tab === "stock" ? (
              <Stock {...props} inv={inv} />
            ) : tab === "devices" ? (
              <DeviceCatalog inv={inv} open={open} />
            ) : (
              <ListView {...props} inv={inv} tab={tab} filter={filter} />
            ))}
        </main>
      </div>
      {importing && inv && canWrite && !data.demo && (
        <CatalogImport
          devices={inv.board.devices}
          submit={importDevices}
          close={() => setImporting(false)}
        />
      )}
      {dialog &&
        inv &&
        (dialog.editing && canWrite ? (
          <Editor
            key={
              dialog.record.kind +
              dialog.record.value.id +
              dialog.initialRevision
            }
            inv={inv}
            record={dialog.record}
            close={() => setDialog(null)}
            crew={crew}
            save={save}
            reload={reload}
            continueEditing={
              selected &&
              JSON.stringify(selected.value) ===
                JSON.stringify(dialog.record.value)
                ? () => setDialog({ ...dialog, revision: inv.board.revision })
                : undefined
            }
            conflict={dialog.revision !== inv.board.revision}
          />
        ) : selected ? (
          <Details
            key={selected.value.id}
            inv={inv}
            record={selected}
            post={async (kind, id, fields, rev) => {
              try {
                const result = await api<Result>("/production", "POST", {
                  revision: rev,
                  demo: data.demo,
                  kind,
                  id,
                  data: fields,
                });
                requestId.current++;
                accept(result);
              } catch (e) {
                if (e instanceof APIError && e.status === 409) await refresh();
                throw e;
              }
            }}
            open={open}
            close={() => setDialog(null)}
            canWrite={canWrite}
          />
        ) : (
          <div className="mes-alert" role="alert">
            Запись удалена{" "}
            <button onClick={() => setDialog(null)}>Закрыть</button>
          </div>
        ))}
      {toast && !dialog && (
        <div className="toast" role="status">
          {toast.text}
        </div>
      )}
    </div>
  );
}
