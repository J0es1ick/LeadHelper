import { useEffect, useRef, useState, type MouseEvent } from "react";
import { ArrowLeft, BookOpen, ChevronDown, ChevronRight, ExternalLink, FileText, Home, Search } from "lucide-react";
import { api } from "../../shared/api";
import { poll, unchanged } from "../../shared/live";
import type { RemoteItem, RemotePage } from "../../shared/types";
import { workspaceTimezone } from "../../shared/work-rules";
import "./confluence-space.css";

function useWiki(kind: string, id: string, cursor = "", search = "") {
  const query = new URLSearchParams({ kind, id, cursor, search }).toString();
  const [state, setState] = useState<{ query: string; page?: RemotePage; error?: string }>({ query: "" });
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (!id) return;
    const controller = new AbortController();
    poll(async () => {
      try {
        const page = await api<RemotePage>("/workspace/confluence?" + query, "GET", undefined, controller.signal);
        if (!controller.signal.aborted) setState((old) => unchanged(old, { query, page }));
      } catch (err) {
        if (!controller.signal.aborted) setState({ query, error: (err as Error).message });
        throw err;
      }
    }, { signal: controller.signal, interval: 60000 });
    return () => controller.abort();
  }, [query, id, retry]);
  return { ...(state.query === query && id ? state : {}), retry: () => setRetry((v) => v + 1) };
}

function WikiError({ message, retry }: { message: string; retry: () => void }) {
  return <div className="wiki-error" role="alert">{message}
    <button type="button" className="text-button" onClick={retry}>Повторить</button>
  </div>;
}

interface TreeProps {
  active: string;
  ancestors: string[];
  open: (id: string) => void;
}

function TreeEntry({ item, tree }: { item: RemoteItem; tree: TreeProps }) {
  const inPath = tree.ancestors.includes(item.id);
  const [expanded, setExpanded] = useState(inPath);
  useEffect(() => { if (inPath) setExpanded(true); }, [inPath, tree.active]);
  return <li>
    <div className="wiki-tree-row" data-active={tree.active === item.id}>
      {item.hasChildren !== false ? (
        <button type="button" className="wiki-toggle" aria-expanded={expanded}
          aria-label={(expanded ? "Свернуть: " : "Раскрыть: ") + item.title}
          onClick={() => setExpanded((v) => !v)}>
          {expanded ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
        </button>
      ) : <FileText className="wiki-leaf" size={14} />}
      <button type="button" className="wiki-page-name" aria-current={tree.active === item.id ? "page" : undefined}
        onClick={() => tree.open(item.id)}>{item.title}</button>
    </div>
    {expanded && item.hasChildren !== false && <WikiList key={item.id} kind="children" id={item.id} tree={tree} />}
  </li>;
}

function WikiList({ kind, id, search = "", tree }: {
  kind: "children" | "pages" | "blog"; id: string; search?: string; tree: TreeProps;
}) {
  const [cursors, setCursors] = useState([""]);
  const cursor = cursors[cursors.length - 1];
  const result = useWiki(kind, id, cursor, search);
  if (result.error) return <WikiError message={result.error} retry={result.retry} />;
  if (!result.page) return <p className="wiki-hint" role="status">Загрузка…</p>;
  const { items, next } = result.page;
  return <>
    {items.length ? <ul className="wiki-tree-list">
      {items.map((item) => kind === "children" ? <TreeEntry key={item.id} item={item} tree={tree} /> :
        <li className="wiki-tree-row" data-active={tree.active === item.id} key={item.id}>
          <FileText className="wiki-leaf" size={14} /><button type="button" className="wiki-page-name"
            aria-current={tree.active === item.id ? "page" : undefined} onClick={() => tree.open(item.id)}>{item.title}</button>
        </li>)}
    </ul> : <p className="wiki-hint">{search ? "Совпадений нет" : kind === "children" ? "Нет дочерних страниц" : "Нет записей"}</p>}
    {(cursors.length > 1 || next) && <div className="wiki-pagination">
      <button className="text-button" disabled={cursors.length === 1} onClick={() => setCursors((v) => v.slice(0, -1))}>Назад</button>
      <button className="text-button" disabled={!next || next === cursor} onClick={() => next && setCursors((v) => [...v, next])}>Далее</button>
    </div>}
  </>;
}

export function ConfluenceSpace({ space, initialPage, back, changeSpace }: {
  space: RemoteItem; initialPage?: string; back: () => void;
  changeSpace: (key: string, title: string, pageId: string) => void;
}) {
  const info = useWiki("space", space.homepageId ? "" : space.id);
  const needsUpdate = info.error === "Неизвестный раздел Confluence";
  const home = space.homepageId || info.page?.items[0]?.homepageId || "";
  const [selected, setSelected] = useState(initialPage || "");
  const active = selected || home;
  const result = useWiki("page", active);
  const doc = result.page?.items[0];
  const [section, setSection] = useState<"pages" | "blog">("pages");
  const [search, setSearch] = useState("");
  const [term, setTerm] = useState("");
  const [showNav, setShowNav] = useState(!initialPage);
  const article = useRef<HTMLElement>(null);
  const fragment = useRef("");
  useEffect(() => {
    const timer = setTimeout(() => setTerm(search.trim()), 250);
    return () => clearTimeout(timer);
  }, [search]);
  useEffect(() => {
    if (doc?.parent && doc.parent !== space.id) changeSpace(doc.parent, doc.text || doc.parent, doc.id);
  }, [doc?.id, doc?.parent, space.id, changeSpace]);
  useEffect(() => {
    if (!doc || !fragment.current) return;
    document.getElementById("wiki-anchor-" + fragment.current)?.scrollIntoView({ block: "center" });
    fragment.current = "";
  }, [doc]);
  function open(id: string) {
    setSelected(id);
    setShowNav(false);
  }
  function follow(e: MouseEvent<HTMLElement>) {
    if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || e.button !== 0 || !doc?.url) return;
    const link = (e.target as Element).closest<HTMLAnchorElement>("a[href]");
    if (!link) return;
    const url = new URL(link.href);
    const current = new URL(doc.url);
    if (url.origin !== current.origin) return;
    const id = link.dataset.wikiPage || url.searchParams.get("pageId") || url.pathname.match(/\/pages\/(\d+)(?:\/|$)/)?.[1];
    let anchor = url.hash.slice(1);
    try { anchor = decodeURIComponent(anchor); } catch { /* Keep the literal anchor. */ }
    if (anchor && (id === active || (!id && url.pathname === current.pathname && url.search === current.search))) {
      const heading = document.getElementById("wiki-anchor-" + anchor);
      if (heading && article.current?.contains(heading)) { e.preventDefault(); heading.scrollIntoView({ block: "center" }); }
    } else if (id && /^\d+$/.test(id)) {
      e.preventDefault();
      fragment.current = anchor;
      open(id);
    }
  }
  const tree: TreeProps = { active, ancestors: doc?.ancestors?.map((p) => p.id) || [], open };
  const listKind = section === "blog" ? "blog" : term || !home ? "pages" : "children";
  return <div className="wiki-space">
    <aside className="wiki-sidebar">
      <button type="button" className="text-button" onClick={back}><ArrowLeft size={15} />Все пространства</button>
      <div className="wiki-space-title"><BookOpen size={19} /><h2>{space.title}</h2>
        <button type="button" className="wiki-mobile-toggle" aria-expanded={showNav} aria-label="Навигация по пространству"
          onClick={() => setShowNav(!showNav)}><ChevronDown size={18} /></button>
      </div>
      <nav aria-label="Навигация по пространству" className={showNav ? "wiki-nav open" : "wiki-nav"}>
        <div className="segmented">{(["pages", "blog"] as const).map((s) => <button key={s} aria-pressed={section === s} disabled={s === "blog" && needsUpdate}
          className={section === s ? "active" : ""} onClick={() => { setSection(s); setSearch(""); setTerm(""); }}>{s === "pages" ? "Страницы" : "Блог"}</button>)}</div>
        <label className="remote-search search-field"><Search size={16} aria-hidden="true" /><input type="search" value={search}
          aria-label="Поиск в пространстве" placeholder="Поиск в пространстве" onChange={(e) => setSearch(e.target.value)} /></label>
        {home && <button className="wiki-home" aria-current={home === active ? "page" : undefined} onClick={() => open(home)}><Home size={15} />Главная страница</button>}
        <h3>{term ? "Результаты поиска" : section === "blog" ? "Записи блога" : home ? "Дерево страниц" : "Страницы пространства"}</h3>
        {needsUpdate && <p className="wiki-hint">Дерево страниц появится после обновления сервера LeadHelper.</p>}
        {info.error && !needsUpdate ? <WikiError message={info.error} retry={info.retry} /> :
          (home || info.page || needsUpdate || term || section === "blog") && <WikiList key={listKind + term + home} kind={listKind}
            id={listKind === "children" ? home : space.id} search={term} tree={tree} />}
      </nav>
    </aside>
    <article className="wiki-article" ref={article}>
      {result.error ? <WikiError message={result.error} retry={result.retry} /> : doc ? <>
        <nav className="wiki-breadcrumb" aria-label="Путь к странице">
          <button onClick={() => home && open(home)} disabled={!home}>{space.title}</button>
          {doc.ancestors?.filter((a) => a.id !== home).map((a) => <span key={a.id}><ChevronRight size={13} /><button onClick={() => open(a.id)}>{a.title}</button></span>)}
        </nav>
        <header><h1>{doc.title}</h1>{doc.url && <a className="text-button" href={doc.url} target="_blank" rel="noreferrer">Открыть в Confluence <ExternalLink size={14} /></a>}</header>
        <div className="wiki-byline">{[
          doc.createdBy && "Автор: " + doc.createdBy,
          doc.author && doc.author !== doc.createdBy && "Редактор: " + doc.author,
          doc.date && !doc.date.startsWith("0001") && new Date(doc.date).toLocaleDateString("ru-RU", {
            timeZone: workspaceTimezone(), year: "numeric", month: "long", day: "numeric",
          }),
        ].filter(Boolean).join(" · ")}</div>
        {doc.html ? <div className="wiki-content" onClick={follow} dangerouslySetInnerHTML={{ __html: doc.html }} /> : <p className="wiki-hint">У страницы пока нет содержимого.</p>}
      </> : <p className="wiki-hint" role="status">{active || (!info.page && !info.error) ? "Загружаем страницу…" : "Выберите страницу в меню пространства."}</p>}
    </article>
  </div>;
}
