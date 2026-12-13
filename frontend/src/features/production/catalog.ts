import { api, endpoint } from "../../shared/api";
import type { RemoteItem, RemotePage } from "../../shared/types";
import type { Device } from "./model";

export const families = {
  scan: "3D Scan",
  visioner: "Visioner",
  storage: "Storage",
  gate: "Gate",
  other: "Другие",
};
export type Family = keyof typeof families;
const accessory = /^(контейнер|мобильная тележка|аксессуар)/i;
export function familyOf(name: string): Family {
  if (accessory.test(name)) return "other";
  if (/\b(?:mini\s*)?gate\b/i.test(name)) return "gate";
  if (/visioner|визионер/i.test(name)) return "visioner";
  if (/storage|умный шкаф/i.test(name)) return "storage";
  if (/3d\s*scan/i.test(name)) return "scan";
  return "other";
}
const clean = (value: string) => value.replace(/\s+/g, " ").trim();
const key = (value: string) =>
  value
    .toLowerCase()
    .replace(/гарпикс|garpix|измеритель вгх|локер/gi, "")
    .replace(/[^\p{L}\d]/gu, "");
export function sameDevice(a: Device, b: Device) {
  const code = a.code.trim().toLowerCase();
  if (code && code === b.code.trim().toLowerCase()) return true;
  const name = key(a.name);
  const original = b.notes.match(/^Модель в Confluence: (.+)$/m)?.[1] || "";
  if (name && (name === key(b.name) || name === key(original))) return true;
  // The comparison sheet calls the same SKU "Small Advanced" while
  // the warehouse identifies it by the presence of lighting.
  return (
    (!code || !b.code.trim()) &&
    familyOf(a.name) === "scan" &&
    [original, b.name].some(
      (value) =>
        familyOf(value) === "scan" &&
        scanVariant(a.name) === scanVariant(value),
    )
  );
}
export interface CatalogRow {
  device: Device;
  extra: boolean;
}
interface Model {
  name: string;
  code: string;
  version: string;
  facts: string[];
  sources: string[];
  extra: boolean;
}
export interface CatalogPage {
  title: string;
  url: string;
  tables: string[][][];
}
function cellText(cell: HTMLTableCellElement) {
  const clone = cell.cloneNode(true) as HTMLElement;
  clone.querySelectorAll("br,li,p,div").forEach((el) => el.before("\n"));
  return (clone.textContent || "")
    .split("\n")
    .map(clean)
    .filter(Boolean)
    .join("\n");
}
export function readPage(page: RemoteItem): CatalogPage {
  // Use an inert fragment: the catalogue only consumes text, never page markup.
  const template = document.createElement("template");
  template.innerHTML = page.html || "";
  const tables = Array.from(template.content.querySelectorAll("table"))
    .filter((table) => !table.parentElement?.closest("table"))
    .map((table) =>
      Array.from(table.rows, (row) => Array.from(row.cells, cellText)),
    );
  return { title: page.title, url: page.url || "", tables };
}
function model(name: string, page: CatalogPage): Model {
  return {
    name: clean(name),
    code: "",
    version: "",
    facts: [],
    sources: [page.url],
    extra: false,
  };
}
function equipment(page: CatalogPage) {
  const models: Model[] = [];
  for (const rows of page.tables) {
    const header = rows.findIndex(
      (row) =>
        row.some((cell) => /^наименование|^модель$/i.test(cell)) &&
        row.some((cell) => /^артикул|^код модели$/i.test(cell)),
    );
    if (header < 0) continue;
    const column = (re: RegExp) =>
      rows[header].findIndex((cell) => re.test(clean(cell)));
    const name = column(/^наименование|^модель$/i);
    const code = column(/^артикул|^код модели$/i);
    const packed = column(/в упаковке/i);
    const size = column(/без упаковки/i);
    const kit = column(/^комплектаци|^комплектность/i);
    const warranty = column(/гаранти/i);
    const version = column(/^(версия|ревизия)$/i);
    for (const row of rows.slice(header + 1)) {
      if (!row[name] || row.length <= code || row[name] === rows[header][name])
        continue;
      const title = clean(row[name]).replace(/^(измеритель ВГХ|локер)\s+/i, "");
      const item = model(title, page);
      item.code = clean(row[code]);
      item.version = clean(row[version] || "");
      item.extra = accessory.test(title);
      if (row[size])
        item.facts.push("Габариты без упаковки, мм · вес, кг\n" + row[size]);
      if (row[packed])
        item.facts.push("Габариты в упаковке, мм · вес, кг\n" + row[packed]);
      if (row[warranty]) item.facts.push("Гарантия\n" + row[warranty]);
      if (row[kit]) item.facts.push("Комплектация по документу\n" + row[kit]);
      models.push(item);
    }
  }
  return models;
}
function scanVariant(value: string) {
  return key(
    value
      .replace(/3d\s*scan\s*/i, "")
      .replace(/advanced|без подсветки|\(архивное устройство\)|\d+\.\d+/gi, ""),
  );
}
function comparison(
  page: CatalogPage,
  results: Model[],
  family: "gate" | "scan",
) {
  for (const rows of page.tables) {
    const index = rows.findIndex((row) =>
      /^характеристик[аи]$/i.test(clean(row[0] || "")),
    );
    if (index < 0) continue;
    const header = rows[index];
    header.forEach((value, i) => {
      if (i === 0 || !value) return;
      const label = clean(value);
      const variant = label.replace(/\s*\(архивное устройство\)/i, "");
      let item =
        family === "scan"
          ? results.find(
              (r) =>
                !r.extra &&
                familyOf(r.name) === "scan" &&
                scanVariant(r.name) === scanVariant(variant),
            )
          : undefined;
      if (!item) {
        item = model("Garpix " + families[family] + " " + variant, page);
        results.push(item);
      } else {
        item.sources.push(page.url);
      }
      if (!item.version)
        item.version =
          variant.match(/\b(?:Advanced|Legacy|\d+\.\d+)\b/i)?.[0] || "";
      if (/архив/i.test(label)) {
        item.extra = true;
        item.facts.unshift("Статус\nАрхивная модель");
      }
      // Only include comparable cells before merged transport/packaging blocks.
      const fields: string[] = [];
      for (const row of rows.slice(index + 1)) {
        if (/при транспортировке/i.test(row[0])) break;
        if (row.length !== header.length || !row[0] || !row[i]) continue;
        fields.push(clean(row[0]) + " · " + clean(row[i]));
      }
      if (fields.length)
        item.facts.push("Характеристики\n" + fields.join("\n"));
    });
  }
}
function versions(page: CatalogPage, results: Model[]) {
  for (const rows of page.tables) {
    const start = rows.findIndex(
      (row) => /^версия$/i.test(row[0]) && /^статус$/i.test(row[1]),
    );
    if (start < 0) continue;
    const list = rows.slice(start + 1).filter((row) => row[0] && row[1]);
    const current = list.find((row) => /^текущая$/i.test(clean(row[1])));
    let item = results.find((r) => familyOf(r.name) === "visioner" && !r.extra);
    if (!item && current) {
      item = model("Garpix Visioner", page);
      results.push(item);
    }
    if (!item) continue;
    if (current)
      item.version = clean(current[0]).replace(/^.*?visioner\s*/i, "");
    item.facts.unshift(
      "Версии комплекса\n" +
        list.map((row) => clean(row[0]) + " · " + clean(row[1])).join("\n"),
    );
    item.sources.push(page.url);
  }
}
export function parseCatalog(pages: CatalogPage[]): CatalogRow[] {
  const results = pages.flatMap(equipment);
  for (const page of pages) {
    if (/версии и конфигурации visioner/i.test(page.title))
      versions(page, results);
    if (/характеристик.*gate/i.test(page.title))
      comparison(page, results, "gate");
    if (/характеристик.*3d\s*scan/i.test(page.title))
      comparison(page, results, "scan");
    if (/^minigate$/i.test(page.title))
      results.push(model("Garpix " + page.title, page));
    if (/^инструкция по эксплуатации garpix charger$/i.test(page.title))
      results.push(
        model(page.title.replace(/^инструкция по эксплуатации /i, ""), page),
      );
    if (/^паллетный диспенсер руководство по эксплуатации$/i.test(page.title))
      results.push(
        model(page.title.replace(/ руководство по эксплуатации$/i, ""), page),
      );
  }
  const output: CatalogRow[] = [];
  for (const item of results) {
    const sources = [
      ...new Set(item.sources.filter((url) => /^https:\/\//i.test(url))),
    ];
    if (
      !item.name ||
      item.name.length > 180 ||
      item.code.length > 96 ||
      !sources.length
    )
      continue;
    const notes = [
      "Модель в Confluence: " + item.name,
      ...item.facts,
      "Источники Confluence\n" + sources.join("\n"),
    ].join("\n\n");
    const device: Device = {
      id: "",
      name: item.name,
      code: item.code,
      version: item.version,
      lines: [],
      notes,
    };
    if (!output.some((entry) => sameDevice(device, entry.device)))
      output.push({ device, extra: item.extra });
  }
  return output;
}

// Resolve by title on the connected installation. No tenant-specific URLs,
// space keys, page IDs or credentials are bundled in the client.
const subjects = [
  "Общая информация по оборудованию",
  "Сравнение характеристик моделей 3D Scan",
  "Версии и конфигурации Visioner",
  "Технические характеристики динамического измерителя Garpix Gate",
  "MiniGate",
  "Инструкция по эксплуатации Garpix Charger",
  "Паллетный диспенсер Руководство по эксплуатации",
];
export async function browse(query: string, signal: AbortSignal) {
  return api<RemotePage>(
    "/workspace/confluence?" + query,
    "GET",
    undefined,
    signal,
  );
}
export async function findPage(title: string, signal: AbortSignal, space = "") {
  let cursor = "";
  do {
    const result = await browse(
      "kind=pages&search=" +
        endpoint(title) +
        "&cursor=" +
        endpoint(cursor) +
        (space ? "&id=" + endpoint(space) : ""),
      signal,
    );
    const hit = result.items.find((page) => {
      const name = clean(page.title).toLowerCase();
      return (
        name === title.toLowerCase() ||
        (!space && name.startsWith(title.toLowerCase() + ":"))
      );
    });
    if (hit) return hit.id;
    cursor = result.next || "";
  } while (cursor && Number(cursor) < 100);
  throw new Error("Страница не найдена");
}
export function catalogReference(reference: string) {
  const value = reference.trim();
  if (!value) return { origin: "", id: "" };
  if (/^\d+$/.test(value)) return { origin: "", id: value };
  // Treat the reference as an identifier. All requests still go through
  // LeadHelper's configured Confluence connection.
  if (URL.canParse(value)) {
    const { origin, protocol, pathname, searchParams } = new URL(value);
    if (protocol !== "https:") throw new Error("Укажите ссылку HTTPS.");
    const id =
      searchParams.get("pageId") ||
      pathname.match(/\/pages\/(\d+)(?:\/|$)/)?.[1];
    if (id && /^\d+$/.test(id)) return { origin, id };
    if (/^\/(?:index\.action|dashboard\.action)?$/i.test(pathname))
      return { origin, id: "" };
    const pretty = pathname.match(/\/display\/([^/]+)\/([^/]+)\/?$/);
    if (pretty)
      return {
        origin,
        space: decodeURIComponent(pretty[1]),
        title: decodeURIComponent(pretty[2].replace(/\+/g, " ")),
      };
  }
  throw new Error("Укажите ID, ссылку на страницу или на главную Confluence.");
}
export async function fetchCatalog(signal: AbortSignal, reference: string) {
  const pages: CatalogPage[] = [];
  const warnings: string[] = [];
  const source = catalogReference(reference);
  async function getPage(id: string) {
    const page = (await browse("kind=page&id=" + endpoint(id), signal))
      .items[0];
    if (!page?.url) throw new Error("Страница недоступна");
    return readPage(page);
  }
  if (source.id || source.title) {
    const id =
      source.id || (await findPage(source.title!, signal, source.space));
    pages.push(await getPage(id));
  } else {
    for (let i = 0; i < subjects.length; i += 3) {
      const tasks = subjects.slice(i, i + 3);
      const replies = await Promise.allSettled(
        tasks.map(async (title) => getPage(await findPage(title, signal))),
      );
      if (signal.aborted) throw new DOMException("Отменено", "AbortError");
      replies.forEach((result, j) => {
        if (result.status === "fulfilled") pages.push(result.value);
        else warnings.push(tasks[j] + " — " + result.reason.message);
      });
      if (
        !pages.length &&
        i === 0 &&
        warnings.every((w) => w.includes("отключ") || w.includes("подключ"))
      )
        break;
    }
  }
  if (
    source.origin &&
    pages.some((page) => new URL(page.url).origin !== source.origin)
  )
    throw new Error(
      "Ссылка ведёт на другой сервер. Проверьте подключение Confluence в настройках.",
    );
  return {
    rows: parseCatalog(pages),
    warnings,
    pages: pages.map(({ title, url }) => ({ title, url })),
  };
}
