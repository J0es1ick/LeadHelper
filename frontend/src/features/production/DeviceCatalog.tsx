import { useEffect, useState } from "react";
import {
  ArrowUpRight,
  Box,
  Boxes,
  ChevronRight,
  DoorOpen,
  ExternalLink,
  Library,
  PackageOpen,
  RefreshCw,
  ScanLine,
  Search,
  Warehouse,
  X,
} from "lucide-react";
import { AnimatedTabs } from "../../shared/AnimatedTabs";
import { Modal } from "../../shared/ui";
import {
  families,
  familyOf,
  fetchCatalog,
  sameDevice,
  type Family,
} from "./catalog";
import { byName, type Device, type Inventory, type Open } from "./model";

const icons = {
  scan: ScanLine,
  storage: Warehouse,
  gate: DoorOpen,
  visioner: Boxes,
  other: Box,
};
const tags = Object.keys(families) as Family[];
function links(notes: string) {
  const block = notes
    .split("\n\n")
    .find((text) => text.startsWith("Источники Confluence\n"));
  return (
    block?.split("\n").filter((value) => /^https:\/\/[^\s]+$/i.test(value)) ??
    []
  );
}
function external(url: string, label: string) {
  return (
    <a
      className="mes-source"
      href={url}
      target="_blank"
      rel="noreferrer"
      key={url}
    >
      {label}
      <ArrowUpRight size={14} />
    </a>
  );
}
export function DeviceReference({ notes }: { notes: string }) {
  if (!notes.startsWith("Модель в Confluence: "))
    return <p className="mes-note">{notes}</p>;
  const blocks = notes.split(/\n{2,}/);
  const sources = links(notes);
  return (
    <section className="mes-reference">
      <div className="mes-row">
        <h3>Данные Confluence</h3>
        <div>
          {sources.map((url, i) =>
            external(url, i === 0 ? "Источник" : "Подробнее"),
          )}
        </div>
      </div>
      {blocks.slice(1).map((text, index) => {
        const [title, ...rows] = text.split("\n");
        if (
          title === "Источники Confluence" &&
          rows.every((row) => sources.includes(row))
        )
          return null;
        if (rows.length === 0) return <p key={index}>{text}</p>;
        return (
          <details key={index}>
            <summary>{title}</summary>
            {rows.map((row, i) => (
              <p key={i}>{row}</p>
            ))}
          </details>
        );
      })}
    </section>
  );
}

export function DeviceCatalog({ inv, open }: { inv: Inventory; open: Open }) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<Family | "all">("all");
  const searchable = (text: string) =>
    text.toLowerCase().replace(/[\s-]+/g, "");
  const q = searchable(query);
  const all = inv.board.devices;
  const models = all
    .filter((d) => category === "all" || familyOf(d.name) === category)
    .filter((d) => {
      const location = [
        d.name,
        d.code,
        d.version,
        families[familyOf(d.name)],
      ].join(" ");
      return (
        searchable(location).includes(q) ||
        d.lines.some((line) => {
          const part = inv.parts.get(line.partId)?.part;
          return part && searchable(part.name + " " + part.code).includes(q);
        })
      );
    })
    .sort(
      (a, b) =>
        tags.indexOf(familyOf(a.name)) - tags.indexOf(familyOf(b.name)) ||
        byName(a, b),
    );
  const types = tags.filter((tag) => all.some((d) => familyOf(d.name) === tag));
  return (
    <>
      <div className="mes-catalog-tools">
        <AnimatedTabs
          label="Линейки устройств"
          activeKey={category}
          className="mes-families"
        >
          <button
            aria-current={category === "all" ? "page" : undefined}
            onClick={() => setCategory("all")}
          >
            Все модели <span>{all.length}</span>
          </button>
          {types.map((tag) => (
            <button
              key={tag}
              aria-current={category === tag ? "page" : undefined}
              onClick={() => setCategory(tag)}
            >
              {families[tag]}{" "}
              <span>{all.filter((d) => familyOf(d.name) === tag).length}</span>
            </button>
          ))}
        </AnimatedTabs>
        <label className="mes-search">
          <Search size={16} />
          <input
            aria-label="Поиск по разделу"
            placeholder="Модель, артикул или деталь"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          {query && (
            <button aria-label="Очистить поиск" onClick={() => setQuery("")}>
              <X size={15} />
            </button>
          )}
        </label>
      </div>
      <section className="mes-panel mes-catalog">
        {!models.length ? (
          <div className="mes-empty">
            <PackageOpen size={34} />
            <h3>
              {all.length ? "Моделей по запросу нет" : "Каталог пока пуст"}
            </h3>
            {all.length ? (
              <button
                className="button small"
                onClick={() => {
                  setCategory("all");
                  setQuery("");
                }}
              >
                Сбросить фильтры
              </button>
            ) : (
              <p>Здесь появятся устройства и их спецификации.</p>
            )}
          </div>
        ) : (
          <>
            <div className="mes-product mes-product-head">
              <span>Устройство</span>
              <span>Версия</span>
              <span>Спецификация</span>
              <span>Источник</span>
              <span />
            </div>
            {models.map((device) => {
              const family = familyOf(device.name),
                Icon = icons[family],
                url = links(device.notes)[0];
              const available = device.lines.length
                ? Math.min(
                    ...device.lines.map((line) =>
                      Math.floor(
                        inv.parts.get(line.partId)!.stock / line.amount,
                      ),
                    ),
                  )
                : 0;
              return (
                <div className="mes-product" key={device.id}>
                  <div className="mes-product-info">
                    <span className={"mes-product-mark " + family}>
                      <Icon size={20} />
                    </span>
                    <span>
                      <button
                        className="mes-product-open"
                        onClick={() => open({ kind: "devices", value: device })}
                      >
                        {device.name}
                      </button>
                      <small>
                        {device.code || families[family]}
                        {device.notes.includes("Архивная модель") &&
                          " · В архиве"}
                      </small>
                    </span>
                  </div>
                  <span className="mes-version">{device.version || "—"}</span>
                  <span className="mes-product-parts">
                    {device.lines.length ? (
                      <>
                        {device.lines.length} поз.
                        <small>Можно собрать · {available} шт.</small>
                      </>
                    ) : (
                      <span className="mes-badge">Не заполнена</span>
                    )}
                  </span>
                  <span>
                    {url ? external(url, "Confluence") : <small>Вручную</small>}
                  </span>
                  <ChevronRight className="mes-product-arrow" size={16} />
                </div>
              );
            })}
          </>
        )}
      </section>
    </>
  );
}

interface ImportProps {
  devices: Device[];
  submit: (devices: Device[], progress: (n: number) => void) => Promise<void>;
  close: () => void;
}
export function CatalogImport({ devices, submit, close }: ImportProps) {
  const [source, setSource] = useState("");
  const [request, setRequest] = useState({ reference: "" });
  const [result, setResult] =
    useState<Awaited<ReturnType<typeof fetchCatalog>>>();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [error, setError] = useState("");
  const [progress, setProgress] = useState<{ done: number; total: number }>();
  useEffect(() => {
    const controller = new AbortController();
    setResult(undefined);
    setError("");
    fetchCatalog(controller.signal, request.reference)
      .then((next) => {
        if (controller.signal.aborted) return;
        setResult(next);
        setSelected(
          new Set(next.rows.filter((r) => !r.extra).map((r) => r.device.name)),
        );
      })
      .catch((err) => {
        if (!controller.signal.aborted) setError(err.message);
      });
    return () => controller.abort();
  }, [request]);
  const rows =
    result?.rows.map((row) => ({
      ...row,
      exists: devices.some((d) => sameDevice(row.device, d)),
    })) ?? [];
  const available = rows.filter((row) => !row.exists);
  const active = available.filter((row) => !row.extra);
  const chosen = available.filter((row) => selected.has(row.device.name));
  async function save() {
    const total = chosen.length;
    if (!total || progress) return;
    setError("");
    setProgress({ done: 0, total });
    try {
      await submit(
        chosen.map((row) => row.device),
        (done) => setProgress({ done, total }),
      );
      close();
    } catch (err) {
      setError((err as Error).message);
      setProgress(undefined);
    }
  }
  return (
    <Modal
      title="Устройства из Confluence"
      className="mes-modal"
      wide
      onClose={() => {
        if (!progress) close();
      }}
    >
      <div className="mes-import">
        <form
          className="mes-source-form"
          onSubmit={(e) => {
            e.preventDefault();
            setRequest({ reference: source.trim() });
          }}
        >
          <input
            aria-label="Страница Confluence"
            placeholder="ID или ссылка на страницу · по умолчанию автопоиск"
            value={source}
            disabled={!!progress}
            onChange={(e) => setSource(e.target.value)}
          />
          <button className="button" disabled={!!progress}>
            <RefreshCw size={15} />
            Найти
          </button>
        </form>
        {!result && !error && (
          <p role="status">Читаем каталог и таблицы характеристик…</p>
        )}
        {result && (
          <>
            <details className="mes-discovery">
              <summary>
                <Library size={15} />
                Источники · {result.pages.length}
                {!!result.warnings.length &&
                  " · Пропущено " + result.warnings.length}
              </summary>
              {result.pages.map((page) => (
                <a
                  target="_blank"
                  rel="noreferrer"
                  href={page.url}
                  key={page.url}
                >
                  {page.title}
                  <ExternalLink size={12} />
                </a>
              ))}
              {result.warnings.map((text) => (
                <p key={text}>{text}</p>
              ))}
            </details>
            {!rows.length ? (
              <p role="alert">
                Таблиц моделей не найдено. Проверьте подключение и доступ к
                страницам Confluence.
              </p>
            ) : (
              <>
                <div className="mes-row">
                  <h3>Новых моделей · {active.length}</h3>
                  {available.length > 0 && (
                    <button
                      className="mes-link"
                      disabled={!!progress}
                      onClick={() =>
                        setSelected(
                          chosen.length === available.length
                            ? new Set()
                            : new Set(available.map((r) => r.device.name)),
                        )
                      }
                    >
                      {chosen.length === available.length
                        ? "Снять выделение"
                        : "Выбрать все"}
                    </button>
                  )}
                </div>
                <div className="mes-steps mes-import-list">
                  {[
                    ...rows.filter((row) => !row.extra),
                    ...rows.filter((row) => row.extra),
                  ].map(({ device, exists, extra }) => (
                    <label key={device.name}>
                      <input
                        type="checkbox"
                        disabled={exists || !!progress}
                        checked={!exists && selected.has(device.name)}
                        onChange={(e) => {
                          const next = new Set(selected);
                          if (e.target.checked) next.add(device.name);
                          else next.delete(device.name);
                          setSelected(next);
                        }}
                      />
                      <span>
                        {device.name}
                        <small>
                          {[
                            device.code,
                            device.version,
                            extra
                              ? device.notes.includes("Архивная модель")
                                ? "Архив"
                                : "Аксессуар"
                              : "",
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </small>
                      </span>
                      {exists && <small>В каталоге</small>}
                    </label>
                  ))}
                </div>
                <p>
                  {available.length > active.length &&
                    "Архив и аксессуары можно выбрать отдельно. "}
                  Существующие карточки сохранятся. Нормы расхода задаются в
                  спецификации вручную.
                </p>
              </>
            )}
          </>
        )}
        {error && (
          <p role="alert" className="mes-alert">
            {error}
          </p>
        )}
      </div>
      <div className="mes-actions">
        <button className="button" disabled={!!progress} onClick={close}>
          Закрыть
        </button>
        <button
          className="button primary"
          disabled={!chosen.length || !!progress}
          onClick={() => void save()}
        >
          {progress
            ? "Добавлено " + progress.done + " из " + progress.total
            : "Добавить · " + chosen.length}
        </button>
      </div>
    </Modal>
  );
}
