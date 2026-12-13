import { useActionReminders } from "../features/personal/reminders";
import { SearchExtras } from "../features/personal/SearchExtras";
import { ActionCapture } from "../features/personal/ProjectActions";
import { createPortal } from "react-dom";
import { useNavigation } from "./navigation";
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import {
  LayoutDashboard,
  CalendarDays,
  Kanban,
  Users,
  Mail as MailIcon,
  StickyNote,
  ChartNoAxesCombined,
  Plug,
  Settings as SettingsIcon,
  Search,
  Bell,
  ChevronDown,
  ArrowUpRight,
  Command,
  HelpCircle,
  CheckCircle2,
  AlertTriangle,
  Menu,
  X,
  Plus,
  PanelsTopLeft,
  MessageCircle,
  BookOpen,
  FolderKanban,
  Factory,
} from "lucide-react";
import { useStore, useData } from "./store";
import { Dashboard } from "../features/dashboard/Dashboard";
import { Backlog } from "../features/tasks/Backlog";
import { Planner } from "../features/planner/Planner";
import { Team } from "../features/team/Team";
import { Projects } from "../features/projects/Projects";
import { Mail } from "../features/mail/Mail";
import { Notes } from "../features/notes/Notes";
import { Reports } from "../features/reports/Reports";
import { Integrations } from "../features/integrations/Integrations";
import { Settings } from "../features/settings/Settings";
import { TaskEditor } from "../features/tasks/TaskEditor";
import { Avatar, Empty, Modal } from "../shared/ui";
import { api, endpoint } from "../shared/api";
import type { Page, Task, Message, MailPage } from "../shared/types";
import { ThemeToggle } from "./theme";
import { Notifications, useDesktopNotifications } from "./notifications";
import { groupNotifications } from "./notification-groups";
import { useCalendarReminders } from "./calendar-reminders";
import { activeCalendarNotices, calendarNotices } from "./reminder-store";
import { BitrixWorkspace, useRecentBitrixDialogs } from "../features/integrations/BitrixWorkspace";
import { RemoteWorkspace } from "../features/integrations/RemoteWorkspace";
import { UpdateNotice } from "./UpdateNotice";
import { useDebounced, useTaskPage } from "../shared/taskPages";
import { AnimatedTabs } from "../shared/AnimatedTabs";
import { pageAllowed, workspaceAccess } from "../shared/access";
const Production = lazy(() => import("../features/production/Production"));
const nav = [
  { id: "dashboard", name: "Обзор", icon: LayoutDashboard },
  { id: "planner", name: "Мой план", icon: CalendarDays },
  { id: "projects", name: "Проекты", icon: FolderKanban },
  { id: "production", name: "Производство", icon: Factory },
  { id: "backlog", name: "Бэклог и задачи", icon: Kanban },
  { id: "team", name: "Загрузка команды", icon: Users },
  { id: "mail", name: "Почта", icon: MailIcon },
  { id: "bitrix", name: "Общение", icon: MessageCircle },
  { id: "confluence", name: "Знания", icon: BookOpen },
  { id: "notes", name: "Заметки", icon: StickyNote },
  { id: "reports", name: "Отчёты", icon: ChartNoAxesCombined },
];
function pageFromLocation(): Page {
  const page = location.hash.slice(1);
  if (page.startsWith("production/")) return "production";
  if (page === "inbox") {
    history.replaceState(
      null,
      "",
      location.pathname + location.search + "#planner",
    );
    return "planner";
  }
  return (page || "dashboard") as Page;
}
export function App() {
  const { loading, error, state, refresh } = useStore();
  if (loading)
    return (
      <div className="app-loading">
        <div className="brand-mark">
          <PanelsTopLeft size={23} />
        </div>
        <h2>LeadHelper</h2>
        <p>Собираем ваше пространство…</p>
        <span className="loader" />
      </div>
    );
  if (!state)
    return (
      <div className="app-loading">
        <h2>Не удалось открыть пространство</h2>
        <p>{error}</p>
        <button
          className="button primary"
          onClick={() => void refresh().catch(() => {})}
        >
          Попробовать ещё раз
        </button>
      </div>
    );
  return <Workspace />;
}
function Workspace() {
  const navigation = useNavigation();
  const { state, toast, notify, error: connectionError } = useData();
  useDesktopNotifications(state.notifications, state.settings.demo);
  useCalendarReminders();
  useActionReminders();
  const calendarNotifications = calendarNotices.use();
  const notifications = groupNotifications([
    ...(state.notifications || []),
    ...(!state.settings.demo && state.settings.modules.bitrix
      ? activeCalendarNotices(calendarNotifications)
      : []),
  ]);
  const [page, setPage] = useState<Page>(pageFromLocation);
  const [taskModal, setTaskModal] = useState<{
    task?: Task;
    personal?: boolean;
    date?: string;
  } | null>(null);
  const [search, setSearch] = useState("");
  const [extraFound, setExtraFound] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [activity, setActivity] = useState(false);
  useEffect(() => {
    const open = (event: Event) => {
      const day = (event as CustomEvent<string>).detail;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return;
      location.hash = "planner";
      setFocusId(day);
      setFocusRequest((v) => v + 1);
    };
    window.addEventListener("leadhelper:calendar-focus", open);
    return () => window.removeEventListener("leadhelper:calendar-focus", open);
  }, []);
  useEffect(() => {
    const open = () => setActivity(true);
    window.addEventListener("leadhelper:notifications", open);
    return () => window.removeEventListener("leadhelper:notifications", open);
  }, []);
  const [guide, setGuide] = useState(false);
  const [sidebar, setSidebar] = useState(false);
  const [compactNavigation, setCompactNavigation] = useState(
    () =>
      matchMedia(
        navigation === "expanded"
          ? "(max-width: 1000px)"
          : "(max-width: 760px)",
      ).matches,
  );
  useEffect(() => {
    const media = matchMedia(
      navigation === "expanded" ? "(max-width: 1000px)" : "(max-width: 760px)",
    );
    const sync = () => setCompactNavigation(media.matches);
    sync();
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, [navigation]);
  const [focusId, setFocusId] = useState("");
  const [focusRequest, setFocusRequest] = useState(0);
  const searchInput = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!searchOpen) return;
    const previous = document.activeElement as HTMLElement | null;
    searchInput.current?.focus();
    const container = searchInput.current?.closest(".global-search");
    const trap = (event: KeyboardEvent) => {
      if (event.key !== "Tab" || !container) return;
      const items = Array.from(
        container.querySelectorAll<HTMLElement>(
          "input, button:not([disabled])",
        ),
      );
      const first = items[0],
        last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last?.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first?.focus();
      }
    };
    window.addEventListener("keydown", trap);
    return () => {
      window.removeEventListener("keydown", trap);
      if (previous?.isConnected && !previous.closest("[inert]"))
        previous.focus({ preventScroll: true });
      else
        document
          .querySelector<HTMLElement>(".floating-menu, .mobile-menu")
          ?.focus({ preventScroll: true });
    };
  }, [searchOpen]);
  const navigate = useCallback((next: Page) => {
    location.hash = next;
    setPage(next);
    setSidebar(false);
    setSearchOpen(false);
    setFocusId("");
  }, []);
  useEffect(() => {
    const listener = () => setPage(pageFromLocation());
    window.addEventListener("hashchange", listener);
    return () => window.removeEventListener("hashchange", listener);
  }, []);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (pageFromLocation() === "production") return;
      if ((e.ctrlKey || e.metaKey) && e.key === "k") {
        e.preventDefault();
        setSidebar(false);
        setSearchOpen(true);
        searchInput.current?.focus();
      }
      if (e.key === "Escape") {
        setSearchOpen(false);
        setSidebar(false);
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  const enabled = (p: string) =>
    ["dashboard", "integrations", "settings"].includes(p) ||
    (p === "production" && state.settings.modules.production !== false) ||
    (state.settings.modules[p] && pageAllowed(state, p));
  const valid =
    [
      "dashboard",
      "planner",
      "backlog",
      "projects",
      "production",
      "team",
      "mail",
      "bitrix",
      "confluence",
      "notes",
      "reports",
      "integrations",
      "settings",
    ].includes(page) && enabled(page);
  const current = valid ? page : "dashboard";
  const dialogs = useRecentBitrixDialogs(current === "bitrix",
    !state.settings.demo && enabled("bitrix"), state.bitrixCounters?.accountId || "");
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" });
  }, [current]);
  useEffect(() => {
    const open = (e: Event) => {
      const source = (
        e as CustomEvent<{ provider: string; externalId: string }>
      ).detail;
      if (!source.externalId || !["mail", "bitrix"].includes(source.provider))
        return;
      location.hash = source.provider;
      setFocusId(source.externalId);
      setFocusRequest((v) => v + 1);
    };
    window.addEventListener("leadhelper:source-focus", open);
    return () => window.removeEventListener("leadhelper:source-focus", open);
  }, []);
  const editRequest = useRef(0);
  const [taskLoading, setTaskLoading] = useState(false);
  const edit = useCallback(
    (task?: Task, personal = false, date?: string) => {
      const request = ++editRequest.current;
      if (!task) {
        setTaskLoading(false);
        setTaskModal({ personal, date });
        return;
      }
      setTaskModal(null);
      setTaskLoading(true);
      void api<Task>("/tasks/" + endpoint(task.id))
        .then((full) => {
          if (request === editRequest.current) setTaskModal({ task: full });
        })
        .catch((e) => {
          if (request === editRequest.current) notify(e.message, true);
        })
        .finally(() => {
          if (request === editRequest.current) setTaskLoading(false);
        });
    },
    [notify],
  );
  const closeEditor = useCallback(() => {
    editRequest.current++;
    setTaskLoading(false);
    setTaskModal(null);
  }, []);
  const unread =
    state.mailStats?.unread ??
    state.messages.filter((m) => !m.read && m.folder === "inbox").length;
  // Older servers still expose notices while the counter-capable update is
  // being activated. The provider count takes precedence, including zero.
  const bitrixUnread = state.settings.demo
    ? 0
    : (state.bitrixCounters?.unread ??
      (state.notifications || []).filter(
        (n) => n.provider === "bitrix" && !n.read,
      ).length);
  const term = search.trim().toLowerCase();
  const taskSearch = useTaskPage(
    { personal: "all", search: useDebounced(term), limit: 5 },
    !!term &&
      (state.settings.modules.backlog || state.settings.modules.planner),
  );
  const foundTasks = term ? taskSearch.data?.items || [] : [];
  const foundNotes = term
    ? state.notes
        .filter((n) => (n.title + " " + n.body).toLowerCase().includes(term))
        .slice(0, 3)
    : [];
  const [foundMessages, setFoundMessages] = useState<Message[]>([]);
  useEffect(() => {
    setFoundMessages([]);
    if (!term || !state.settings.modules.mail) return;
    const c = new AbortController();
    const timer = setTimeout(() => {
      void api<MailPage>(
        "/mail-threads?folder=all&limit=5&search=" + endpoint(term),
        "GET",
        undefined,
        c.signal,
      )
        .then((p) => setFoundMessages(p.items.map((t) => t.latest)))
        .catch(() => {});
    }, 300);
    return () => {
      clearTimeout(timer);
      c.abort();
    };
  }, [
    term,
    state.settings.demo,
    state.settings.modules.mail,
    state.mailStats?.revision,
  ]);
  if (current === "production")
    return (
      <Suspense fallback={<div className="app-loading">Открываем производство…</div>}>
        <Production key={String(state.settings.demo)} />
      </Suspense>
    );
  const navName = (id: string, name: string) =>
    !workspaceAccess(state).teamRead
      ? { backlog: "Мои задачи", reports: "Мои отчёты" }[id] || name
      : name;
  const pageName = navName(
    current,
    nav.find((n) => n.id === current)?.name ||
      (current === "settings" ? "Настройки" : "Интеграции"),
  );
  const communication = ["mail", "bitrix", "confluence", "notes"].includes(
    current,
  );
  const management = ["settings", "integrations"].includes(current);
  const contextTabs = management
    ? [
        { id: "integrations", name: "Интеграции" },
        { id: "settings", name: "Настройки" },
      ]
    : nav.filter(
        (n) =>
          enabled(n.id) &&
          (communication
            ? ["mail", "bitrix", "confluence", "notes"].includes(n.id)
            : [
                "dashboard",
                "planner",
                "backlog",
                "projects",
                "team",
                "reports",
              ].includes(n.id)),
      );
  const shortNames: Record<string, string> = {
    planner: "Мой день",
    backlog: "Задачи",
    team: "Команда",
  };
  const workspaceControls = (
    <div
      className={
        "workspace-tools " +
        (navigation === "expanded" ? "sidebar-tools" : "topbar-right")
      }
    >
      <button
        className="icon-button mobile-search-button"
        aria-label="Открыть поиск"
        onClick={() => {
          setSidebar(false);
          setSearchOpen(true);
        }}
      >
        <Search size={19} />
      </button>

      <span className={"mode-badge " + (state.settings.demo ? "" : "real")}>
        <i />
        {state.settings.demo ? "Деморежим" : "Рабочий режим"}
      </span>
      <button
        className="notification-button"
        aria-label={
          "Уведомления" +
          (notifications.some((n) => !n.read) ? " · есть новые" : "")
        }
        onClick={() => {
          setSidebar(false);
          setActivity(true);
        }}
      >
        <Bell size={20} />
        {notifications.some((n) => !n.read) && (
          <span className="notification-count">
            {notifications.filter((n) => !n.read).length}
          </span>
        )}
      </button>
      <ThemeToggle />
      {navigation === "expanded" && (
        <button
          className="icon-button"
          aria-label="Помощь и возможности"
          title="Помощь и возможности"
          onClick={() => {
            setSidebar(false);
            setGuide(true);
          }}
        >
          <HelpCircle size={19} />
        </button>
      )}
      {navigation === "rail" && (
        <button
          className="profile-avatar"
          aria-label="Открыть профиль"
          onClick={() => navigate("settings")}
        >
          <Avatar name={state.settings.name} />
          <span className="topbar-profile-name">
            {state.settings.name.split(" ")[0]}
            <small>Моё пространство</small>
          </span>
          <ChevronDown size={12} />
        </button>
      )}
    </div>
  );
  return (
    <div className={"app-shell navigation-" + navigation}>
      <div className="ambient-canvas" aria-hidden="true">
        <span />
        <span />
        <span />
      </div>
      <a
        className="skip-link"
        href="#main-content"
        onClick={(e) => {
          e.preventDefault();
          document.getElementById("main-content")?.focus();
        }}
      >
        Перейти к содержимому
      </a>
      <aside
        id="workspace-sidebar"
        className={"sidebar " + (sidebar ? "open" : "")}
        aria-label="Панель навигации"
        inert={compactNavigation && !sidebar}
      >
        <button
          className="icon-button sidebar-close"
          aria-label="Закрыть меню"
          onClick={() => setSidebar(false)}
        >
          <X size={18} />
        </button>
        <a className="brand" href="#dashboard">
          <span className="brand-mark">
            <PanelsTopLeft size={23} />
          </span>
          <span className="brand-name">LeadHelper</span>
        </a>
        <button
          className="workspace-picker"
          onClick={() => navigate("settings")}
        >
          <span className="workspace-letter">
            {state.settings.workspace[0]}
          </span>
          <span>
            <strong>{state.settings.workspace}</strong>
            <small>Рабочее пространство</small>
          </span>
          <ChevronDown size={15} />
        </button>
        <div className="sidebar-scroll">
          <nav aria-label="Основная навигация">
            {[
              {
                label: "Рабочее пространство",
                items: [
                  "dashboard",
                  "planner",
                  "projects",
                  "production",
                  "backlog",
                  "team",
                  "reports",
                ],
              },
              {
                label: "Коммуникации и знания",
                items: ["mail", "bitrix", "confluence", "notes"],
              },
            ].map((group) => (
              <div className="nav-group" key={group.label}>
                <div className="nav-section-label">{group.label}</div>
                {nav
                  .filter((n) => group.items.includes(n.id) && enabled(n.id))
                  .map((n) => (
                    <button
                      key={n.id}
                      className={
                        "nav-item " + (current === n.id ? "active" : "")
                      }
                      onClick={() => navigate(n.id as Page)}
                      aria-label={navName(n.id, n.name)}
                      title={navName(n.id, n.name)}
                      aria-current={current === n.id ? "page" : undefined}
                    >
                      <n.icon size={19} />
                      <span>{navName(n.id, n.name)}</span>
                      {n.id === "mail" && unread > 0 && (
                        <span className="nav-badge">{unread}</span>
                      )}
                      {n.id === "bitrix" && bitrixUnread > 0 && (
                        <span
                          className="nav-badge"
                          aria-label={`Непрочитанных сообщений: ${bitrixUnread}`}
                          title={`Непрочитанных сообщений: ${bitrixUnread}`}
                        >
                          {bitrixUnread > 999 ? "999+" : bitrixUnread}
                        </span>
                      )}
                    </button>
                  ))}
              </div>
            ))}
          </nav>
          <div className="nav-divider" />
          <button
            className={
              "nav-item " + (current === "integrations" ? "active" : "")
            }
            onClick={() => navigate("integrations")}
            aria-label="Интеграции"
            title="Интеграции"
            aria-current={current === "integrations" ? "page" : undefined}
          >
            <Plug size={19} />
            <span>Интеграции</span>
            <span className="tiny-status" />
          </button>
          <button
            className={"nav-item " + (current === "settings" ? "active" : "")}
            onClick={() => navigate("settings")}
            aria-label="Настройки"
            title="Настройки"
            aria-current={current === "settings" ? "page" : undefined}
          >
            <SettingsIcon size={19} />
            <span>Настройки</span>
          </button>
        </div>
        <div className="sidebar-bottom">
          {navigation === "expanded" && workspaceControls}
          <button
            className="sidebar-help"
            onClick={() => setGuide(true)}
            aria-label="Помощь и возможности"
            title="Помощь и возможности"
          >
            <HelpCircle size={17} />
            <span>Помощь и возможности</span>
            <ArrowUpRight size={14} />
          </button>
          <button
            className="profile"
            onClick={() => navigate("settings")}
            aria-label="Личное пространство"
            title={state.settings.name}
          >
            <Avatar name={state.settings.name} />
            <span>
              <strong>{state.settings.name}</strong>
              <small>Личное пространство</small>
            </span>
            <ChevronDown size={14} />
          </button>
        </div>
      </aside>
      {sidebar && (
        <button
          className="sidebar-scrim"
          aria-label="Свернуть панель навигации"
          onClick={() => setSidebar(false)}
        />
      )}
      <div className="app-body">
        {navigation === "rail" ? (
          <header className="topbar">
            <div className="breadcrumb">
              <button
                className="icon-button mobile-menu"
                onClick={() => setSidebar(!sidebar)}
                aria-label="Открыть меню"
                aria-expanded={sidebar}
                aria-controls="workspace-sidebar"
              >
                <Menu size={21} />
              </button>
              <button
                className="workspace-identity"
                onClick={() => navigate("settings")}
                title={state.settings.workspace}
              >
                <strong>
                  LeadHelper<span className="brand-spark">✦</span>
                </strong>
                <span>
                  {state.settings.workspace}
                  <ChevronDown size={11} />
                </span>
              </button>
              <strong className="compact-page-name">{pageName}</strong>
            </div>
            <AnimatedTabs
              label="Разделы пространства"
              activeKey={current}
              className="workspace-tabs"
            >
              {contextTabs.map((item) => (
                <button
                  key={item.id}
                  onClick={() => navigate(item.id as Page)}
                  aria-current={current === item.id ? "page" : undefined}
                >
                  {shortNames[item.id] || item.name}
                </button>
              ))}
            </AnimatedTabs>
            {workspaceControls}
          </header>
        ) : (
          <button
            className="icon-button floating-menu"
            aria-label="Открыть меню"
            aria-expanded={sidebar}
            aria-controls="workspace-sidebar"
            onClick={() => setSidebar(!sidebar)}
          >
            <Menu size={21} />
          </button>
        )}
        <main
          key={current + JSON.stringify(state.access)}
          className={"main-content " + (current === "mail" ? "mail-page" : "")}
          id="main-content"
          data-page={current}
          tabIndex={-1}
        >
          <UpdateNotice />
          {connectionError && (
            <div className="inline-warning" role="status">
              Не удалось обновить данные. Показана последняя загруженная версия;
              соединение восстанавливается автоматически.
            </div>
          )}
          {current === "dashboard" && (
            <Dashboard navigate={navigate} edit={edit} />
          )}{" "}
          <ActionCapture />
          {current === "backlog" && <Backlog edit={edit} />}{" "}
          {current === "planner" && (
            <Planner
              edit={edit}
              focusDay={focusId}
              focusRequest={focusRequest}
            />
          )}{" "}
          {current === "team" && <Team focusId={focusId} />}{" "}
          {current === "projects" && <Projects focusId={focusId} />}{" "}
          {current === "mail" && <Mail focusId={focusId} />}{" "}
          {current === "bitrix" && (
            <BitrixWorkspace focusId={focusId} focusRequest={focusRequest} dialogs={dialogs} />
          )}
          {current === "confluence" && (
            <RemoteWorkspace
              key={current + JSON.stringify(state.access)}
              provider={current}
              focusId={focusId}
            />
          )}
          {current === "notes" && <Notes focusId={focusId} />}{" "}
          {current === "reports" && <Reports edit={edit} />}{" "}
          {current === "integrations" && <Integrations />}{" "}
          {current === "settings" && (
            <Settings
              key={state.settings.demo ? "demo" : "live"}
              integrations={() => navigate("integrations")}
            />
          )}
        </main>
        <footer className="app-footer">
          <span>
            LeadHelper <span className="version">0.2.14</span>
          </span>
          <span>Создано для осмысленной работы.</span>
          <button onClick={() => setGuide(true)}>
            Помощь
            <ArrowUpRight size={13} />
          </button>
        </footer>
      </div>
      {searchOpen &&
        createPortal(
          <>
            <button
              className="search-scrim"
              tabIndex={-1}
              aria-label="Закрыть окно поиска"
              onClick={() => setSearchOpen(false)}
            />
            <div className={"global-search " + (searchOpen ? "is-open" : "")}>
              <Search size={17} />
              <input
                ref={searchInput}
                placeholder="Найти в пространстве"
                value={search}
                onFocus={() => setSearchOpen(true)}
                onChange={(e) => setSearch(e.target.value)}
                aria-label="Глобальный поиск"
              />
              <kbd>
                <Command size={11} /> K
              </kbd>
              {searchOpen && (
                <div className="search-popover">
                  <div className="search-popover-title">
                    {term
                      ? "Результаты поиска"
                      : "Задачи, письма, проекты, люди и действия"}
                    <button
                      className="icon-button"
                      aria-label="Закрыть поиск"
                      onClick={() => setSearchOpen(false)}
                    >
                      <X size={15} />
                    </button>
                  </div>
                  <SearchExtras
                    term={term}
                    found={setExtraFound}
                    close={() => setSearchOpen(false)}
                    navigate={(target, id) => {
                      navigate(target);
                      setFocusId(id);
                      setSearchOpen(false);
                    }}
                  />
                  {!term ? (
                    <p className="muted pad">
                      Начните вводить название или текст.
                    </p>
                  ) : !foundTasks.length &&
                    !foundNotes.length &&
                    !foundMessages.length &&
                    !extraFound ? (
                    <Empty title="Ничего не найдено" />
                  ) : (
                    <>
                      {foundTasks.map((t) => (
                        <button
                          className="search-result"
                          key={t.id}
                          onClick={() => {
                            edit(t);
                            setSearchOpen(false);
                          }}
                        >
                          <Kanban size={17} />
                          <span>
                            {t.title}
                            <small>Задача · {t.project}</small>
                          </span>
                        </button>
                      ))}
                      {foundNotes.map((n) => (
                        <button
                          className="search-result"
                          key={n.id}
                          onClick={() => {
                            navigate("notes");
                            setFocusId(n.id);
                          }}
                        >
                          <StickyNote size={17} />
                          <span>
                            {n.title}
                            <small>Заметка</small>
                          </span>
                        </button>
                      ))}
                      {foundMessages.map((m) => (
                        <button
                          className="search-result"
                          key={m.id}
                          onClick={() => {
                            navigate("mail");
                            setFocusId(m.id);
                          }}
                        >
                          <MailIcon size={17} />
                          <span>
                            {m.subject}
                            <small>{m.fromName}</small>
                          </span>
                        </button>
                      ))}
                    </>
                  )}
                </div>
              )}
            </div>
          </>,
          document.body,
        )}
      {taskLoading && (
        <Modal title="Загрузка задачи…" onClose={closeEditor}>
          <p className="pad" role="status">
            Получаем описание задачи…
          </p>
        </Modal>
      )}
      {taskModal && (
        <TaskEditor
          task={taskModal.task}
          personal={taskModal.personal}
          plannedDate={taskModal.date}
          onClose={closeEditor}
        />
      )}{" "}
      {toast && (
        <div className={"toast " + (toast.error ? "error" : "")} role="status">
          {toast.error ? (
            <AlertTriangle size={18} />
          ) : (
            <CheckCircle2 size={18} />
          )}
          {toast.text}
        </div>
      )}
      {activity && (
        <Notifications
          close={() => setActivity(false)}
          open={(n) => {
            navigate(
              n.provider === "calendar"
                ? "planner"
                : n.provider === "mail"
                  ? "mail"
                  : "bitrix",
            );
            setFocusId(n.target);
            setFocusRequest((v) => v + 1);
          }}
        />
      )}
      {guide && (
        <Modal
          title="Добро пожаловать в LeadHelper"
          onClose={() => setGuide(false)}
        >
          <div className="form guide">
            <p>
              Пространство объединяет рабочий контекст тимлида. Начните с одного
              небольшого сценария.
            </p>
            <div>
              <Kanban size={21} />
              <span>
                <strong>Соберите задачи</strong>Откройте бэклог, добавьте
                задачу, назначьте исполнителя и оценку. Перетащите карточку в
                другой статус.
              </span>
            </div>
            <div>
              <CalendarDays size={21} />
              <span>
                <strong>Спланируйте день</strong>В «Моём плане» создайте личные
                задачи. В «Загрузке команды» нажмите на день сотрудника и
                выберите задачи, которыми он займётся в этот день.
              </span>
            </div>
            <div>
              <MailIcon size={21} />
              <span>
                <strong>Попробуйте почту</strong>Ответьте на демонстрационное
                письмо, прикрепите файл и проверьте отправленные. Реальной
                доставки в деморежиме нет.
              </span>
            </div>
            <div>
              <Plug size={21} />
              <span>
                <strong>Подключите рабочие инструменты</strong>В разделе
                интеграций есть инструкции. Ненужные модули можно отключить в
                настройках.
              </span>
            </div>
            <button className="button primary" onClick={() => setGuide(false)}>
              <Plus size={16} />
              Начать работу
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
