import { useEffect, useState } from "react";
import { Paperclip, ArrowUpRight, RefreshCw } from "lucide-react";
import { endpoint } from "../../shared/api";
import { useData } from "../../app/store";
import type { RemoteItem } from "../../shared/types";
import type { Device, Order } from "./model";
import {
  catalogReference,
  browse,
  findPage,
  familyOf,
  families,
} from "./catalog";

const normalize = (text: string) =>
  text
    .toLowerCase()
    .replace(/garpix|гарпикс/g, "")
    .replace(/[^\p{L}\d]/gu, "");
const technical =
  /черт[её]ж|конструктор|паспорт|схем[аы]|инструкци|руководств|комплектаци|техническ.*характеристик|документаци|чек-лист|спецификаци|аппаратная часть|модель 3d/i;
function matches(page: RemoteItem, name: string, project: string) {
  const title = page.title;
  if (
    !page.url?.startsWith("https://") ||
    /архив|устарел/i.test(title) ||
    !technical.test(title)
  )
    return false;
  const space = normalize(page.text || ""),
    whole = normalize(title);
  const p = normalize(project);
  if (p.length > 2 && (space === p || whole.includes(p))) return true;
  const family = familyOf(name);
  if (family === "other")
    return !!normalize(name) && whole.includes(normalize(name));
  const group = normalize(families[family]);
  const related =
    space === group ||
    (family === "storage" && space === "умныйшкаф") ||
    (family === "scan" && space === "3dscanlite" && /lite/i.test(name));
  if (!related && !whole.includes(group)) return false;
  if (family === "scan") {
    if (/gate|storage/i.test(title)) return false;
    const variant = title.match(
      /super[ -]?small|small[ -]?super|small|medium|large|lite|unibox/i,
    )?.[0];
    if (
      variant &&
      normalize(variant).replace("smallsuper", "supersmall") !==
        normalize(
          name.match(/super[ -]?small|small|medium|large|lite|unibox/i)?.[0] ||
            "",
        )
    )
      return false;
    if (
      (/с подсветкой/i.test(title) && /без подсветки/i.test(name)) ||
      (/без подсветки/i.test(title) && /с подсветкой/i.test(name))
    )
      return false;
  }
  if (
    family === "gate" &&
    /pallet|stream|desktop|minigate/i.test(title) &&
    !whole.includes(normalize(name).replace("3dscan", ""))
  )
    return false;
  return true;
}
function files(page: RemoteItem) {
  const doc = document.createElement("template");
  doc.innerHTML = page.html || "";
  const links = new Map<string, string>();
  for (const a of doc.content.querySelectorAll<HTMLAnchorElement>("a[href]")) {
    try {
      const url = new URL(a.getAttribute("href")!, page.url);
      if (
        url.protocol !== "https:" ||
        url.origin !== new URL(page.url!).origin ||
        !url.pathname.includes("/download/attachments/")
      )
        continue;
      const name = decodeURIComponent(url.pathname.split("/").pop() || "");
      if (
        !name ||
        (/\.(?:png|jpg|gif|webp|jpeg)$/i.test(name) && !a.textContent?.trim())
      )
        continue;
      links.set(url.href, name);
    } catch {
      continue;
    }
  }
  return Array.from(links);
}
async function documents(
  name: string,
  project: string,
  link: string,
  signal: AbortSignal,
) {
  const map = new Map<string, RemoteItem>(),
    warnings: string[] = [];
  const get = async (id: string) =>
    (await browse("kind=page&id=" + endpoint(id), signal)).items[0];
  if (link) {
    try {
      const ref = catalogReference(link);
      const id =
        ref.id ||
        (ref.title ? await findPage(ref.title, signal, ref.space) : "");
      if (id) {
        const pinned = await get(id);
        if (pinned?.url && new URL(pinned.url).origin === ref.origin)
          map.set(id, pinned);
      }
    } catch {
      warnings.push("Страницу проекта можно открыть по ссылке.");
    }
  }
  const family = familyOf(name);
  const subject =
    family === "scan"
      ? name.replace(/garpix|без подсветки|с подсветкой/gi, "").trim()
      : family === "other"
        ? name
        : families[family];
  const queries = Array.from(
    new Set([project, subject, "чертежи"].filter(Boolean)),
  );
  const results = await Promise.allSettled(
    queries.map((q) => browse("kind=pages&search=" + endpoint(q), signal)),
  );
  const suggestions = new Map<string, RemoteItem>();
  results.forEach((result, i) => {
    if (result.status === "rejected") {
      warnings.push(queries[i]);
      return;
    }
    for (const page of result.value.items)
      if (matches(page, name, project) && !map.has(page.id))
        suggestions.set(page.id, page);
  });
  const priority = (p: RemoteItem) =>
    /конструкторская документация|чертежи труб|^чертежи$|чертежи\/фото/i.test(
      p.title,
    )
      ? 0
      : /паспорт|документация и чертежи/i.test(p.title)
        ? 1
        : 2;
  const candidates = Array.from(suggestions.values()).sort(
    (a, b) => priority(a) - priority(b),
  );
  for (const item of candidates) map.set(item.id, item);
  if (!map.size && results.every((r) => r.status === "rejected"))
    throw Error("Проверьте подключение Confluence и доступ к документам.");
  if (signal.aborted) throw new DOMException("Отменено", "AbortError");
  const items = [...map.values()];
  const withFiles = await Promise.all(
    items.map(async (page, i) => {
      if (i >= 3) return { page, attachments: undefined };
      try {
        return {
          page,
          attachments: files(page.html ? page : await get(page.id)),
        };
      } catch {
        return { page, attachments: undefined };
      }
    }),
  );
  return { items: withFiles, warnings };
}
function PageFiles({
  page,
  initial,
}: {
  page: RemoteItem;
  initial?: string[][];
}) {
  const [entries, setEntries] = useState(initial),
    [loading, setLoading] = useState(false),
    [error, setError] = useState("");
  async function load() {
    setLoading(true);
    try {
      const result = await browse(
        "kind=page&id=" + endpoint(page.id),
        new AbortController().signal,
      );
      setEntries(files(result.items[0]));
      setError("");
    } catch {
      setError("Не удалось прочитать страницу. Повторить");
    } finally {
      setLoading(false);
    }
  }
  return (
    <div>
      <a href={page.url} target="_blank" rel="noreferrer">
        {page.title} <ArrowUpRight size={14} />
      </a>
      {!entries ? (
        <button className="mes-link" disabled={loading} onClick={load}>
          {error || (loading ? "Проверяем…" : "Проверить вложения")}
        </button>
      ) : entries.length > 0 ? (
        <details open={!initial}>
          <summary>
            <Paperclip size={13} /> Файлы · {entries.length}
          </summary>
          {entries.map(([u, n]) => (
            <a href={u} key={u} target="_blank" rel="noreferrer">
              {n}
            </a>
          ))}
        </details>
      ) : (
        !initial && <small>Ссылок на вложения на странице нет.</small>
      )}
    </div>
  );
}
export function ProjectDocs({
  device,
  order,
}: {
  device: Device;
  order?: Order;
}) {
  const { state } = useData();
  const demo = state.settings.demo;
  const [retry, setRetry] = useState(0),
    [result, setResult] = useState<Awaited<ReturnType<typeof documents>>>(),
    [error, setError] = useState("");
  const project = order?.project || "",
    url = order?.projectUrl || "";
  const name =
    device.notes.match(/^Модель в Confluence: (.+)$/m)?.[1] || device.name;
  useEffect(() => {
    if (demo) return;
    const ctl = new AbortController();
    setResult(undefined);
    setError("");
    documents(name, project, url, ctl.signal)
      .then((data) => {
        if (!ctl.signal.aborted) setResult(data);
      })
      .catch((e) => {
        if (!ctl.signal.aborted) setError(e.message);
      });
    return () => ctl.abort();
  }, [demo, name, project, url, retry]);
  if (demo && !url) return null;
  return (
    <section className="mes-project-docs">
      <div className="mes-row">
        <h3>Документы проекта</h3>
        {!demo && (
          <button
            className="mes-icon"
            aria-label="Обновить документы"
            onClick={() => setRetry((r) => r + 1)}
          >
            <RefreshCw size={15} />
          </button>
        )}
      </div>
      {url && (
        <a href={url} target="_blank" rel="noreferrer">
          {project || "Страница проекта"} <ArrowUpRight size={14} />
        </a>
      )}
      {!demo && !result && (
        <small>{error || "Ищем чертежи и инструкции в Confluence…"}</small>
      )}
      {result && (
        <>
          <small>
            {result.items.length
              ? "Confluence · По проекту и модели. Сверьте ревизию перед сборкой."
              : "Подходящих документов в Confluence не найдено."}
          </small>
          {!!result.warnings.length && (
            <small>Некоторые источники не ответили. Обновите документы.</small>
          )}
          {result.items.map(({ page, attachments }) => (
            <PageFiles key={page.id} page={page} initial={attachments} />
          ))}
        </>
      )}
    </section>
  );
}
