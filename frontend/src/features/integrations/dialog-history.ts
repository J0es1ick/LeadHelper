import type { RemotePage } from "../../shared/types";

export const HISTORY_PAGES = 6;
type Page = { cursor: string; data: RemotePage };
export type DialogHistory = {
  pages: Page[];
  newer: string[];
  first: RemotePage;
};

// A message ID is a boundary, never an offset or a page number. Older servers
// omit next on short pages, so continue until a genuinely empty response.
export function historyPage(value: RemotePage, cursor = ""): RemotePage {
  const items = [...new Map(value.items.map((m) => [m.id, m])).values()];
  if (items.some((m) => !/^[1-9]\d*$/.test(m.id)))
    throw new Error("Не удалось определить границу истории сообщений.");
  const older = items.filter((m) => !cursor || BigInt(m.id) < BigInt(cursor));
  if (items.length && !older.length)
    throw new Error("История не продвинулась. Повторите загрузку сообщений.");
  older.sort((a, b) => (BigInt(a.id) < BigInt(b.id) ? -1 : 1));
  const bounded = older.slice(-50);
  return { ...value, items: bounded, next: bounded[0]?.id };
}

export function initialHistory(page: RemotePage): DialogHistory {
  return { pages: [{ cursor: "", data: page }], newer: [], first: page };
}

export function olderHistory(
  history: DialogHistory,
  page: RemotePage,
): DialogHistory {
  const last = history.pages.at(-1)!;
  if (!last.data.next) return history;
  if (!page.items.length) {
    return {
      ...history,
      pages: [
        ...history.pages.slice(0, -1),
        { ...last, data: { ...last.data, next: undefined } },
      ],
    };
  }
  const pages = [...history.pages, { cursor: last.data.next, data: page }];
  const newer = [...history.newer];
  if (pages.length > HISTORY_PAGES) newer.push(pages.shift()!.cursor);
  return { ...history, pages, newer };
}

export function newerHistory(
  history: DialogHistory,
  page: RemotePage,
): DialogHistory {
  if (!history.newer.length) return history;
  const pages = [
    { cursor: history.newer.at(-1)!, data: page },
    ...history.pages,
  ];
  // The last retained page already contains the cursor for any trimmed older page.
  return {
    ...history,
    pages: pages.slice(0, HISTORY_PAGES),
    newer: history.newer.slice(0, -1),
  };
}

export function historyData(history: DialogHistory): RemotePage {
  const items = [
    ...new Map(
      history.pages.flatMap((p) => p.data.items).map((m) => [m.id, m]),
    ).values(),
  ];
  items.sort((a, b) => (BigInt(a.id) < BigInt(b.id) ? -1 : 1));
  return {
    ...history.pages[0].data,
    items,
    next: history.pages.at(-1)!.data.next,
  };
}
