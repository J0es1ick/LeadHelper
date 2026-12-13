import type { RemotePage } from "../../shared/types";
import { api, endpoint } from "../../shared/api";
import { historyPage, HISTORY_PAGES } from "./dialog-history";

type PendingPage = {
  controller: AbortController;
  result: Promise<RemotePage>;
  readers: number;
};

// Session-only LRU. Never persist private conversations in browser storage.
export class DialogCache {
  private entries = new Map<
    string,
    { value: RemotePage; at: number; bytes: number }
  >();
  private bytes = 0;
  private pending = new Map<string, PendingPage>();
  constructor(
    private maxPages = 24,
    private maxBytes = 4_000_000,
    private ttl = 300_000,
  ) {}
  get(account: string, dialog: string, cursor: string): RemotePage | undefined {
    if (!account) return;
    const key = JSON.stringify([account, dialog, cursor]);
    const entry = this.entries.get(key);
    if (!entry) return;
    this.entries.delete(key);
    if (Date.now() - entry.at > this.ttl) {
      this.bytes -= entry.bytes;
      return;
    }
    this.entries.set(key, entry);
    return entry.value;
  }
  put(account: string, dialog: string, cursor: string, value: RemotePage) {
    if (!account || value.accountId !== account) return;
    const key = JSON.stringify([account, dialog, cursor]);
    const previous = this.entries.get(key);
    if (previous) this.bytes -= previous.bytes;
    this.entries.delete(key);
    const bytes = JSON.stringify(value).length * 2;
    if (bytes > this.maxBytes) return;
    this.entries.set(key, { value, bytes, at: Date.now() });
    this.bytes += bytes;
    while (this.entries.size > this.maxPages || this.bytes > this.maxBytes) {
      const oldest = this.entries.keys().next().value!;
      this.bytes -= this.entries.get(oldest)!.bytes;
      this.entries.delete(oldest);
    }
  }

  // The visible dialog can join an in-flight prefetch without queuing behind
  // other conversations. Only the last departing reader cancels the GET.
  async load(
    account: string,
    dialog: string,
    cursor: string,
    signal: AbortSignal,
  ) {
    signal.throwIfAborted();
    const key = JSON.stringify([account, dialog, cursor]);
    let request = this.pending.get(key);
    if (!request) {
      const controller = new AbortController();
      const path = "/workspace/bitrix?kind=messages&id=" + endpoint(dialog) +
        "&cursor=" + endpoint(cursor);
      const result = bitrixPage(path, controller.signal).then((raw) => {
        controller.signal.throwIfAborted();
        if (account && raw.accountId !== account)
          throw new Error("Учётная запись Битрикса изменилась. Обновите список чатов.");
        const page = historyPage(raw, cursor);
        this.put(account, dialog, cursor, page);
        return page;
      }).finally(() => {
        if (this.pending.get(key)?.controller === controller) this.pending.delete(key);
      });
      request = { controller, result, readers: 0 };
      this.pending.set(key, request);
    }
    const shared = request;
    shared.readers++;
    const release = () => {
      if (--shared.readers === 0 && this.pending.get(key) === shared) {
        this.pending.delete(key);
        shared.controller.abort();
      }
    };
    signal.addEventListener("abort", release, { once: true });
    try {
      const page = await shared.result;
      signal.throwIfAborted();
      return page;
    } finally {
      signal.removeEventListener("abort", release);
      if (!signal.aborted) release();
    }
  }
}

// Warm the heads first so a chat with a large backlog cannot hold up the
// other recent chats. Read at most one speculative page at a time.
export async function warmDialogs(
  cache: DialogCache,
  recent: RemotePage,
  signal: AbortSignal,
) {
  const account = recent.accountId;
  if (!account) return;
  const chats = [...recent.items.filter(c => c.unread), ...recent.items.filter(c => !c.unread)]
    .slice(0, 3)
    .map(chat => ({ chat, cursor: "", remaining: Math.max(1, chat.unread || 0) }));
  let requests = 0;
  for (let depth = 0; depth < HISTORY_PAGES; depth++) {
    for (const job of chats) {
      if (signal.aborted || document.hidden || navigator.onLine === false) return;
      if (job.remaining <= 0) continue;
      try {
        let page = cache.get(account, job.chat.id, job.cursor);
        if (!page || (!job.cursor && job.chat.messageId && page.items.at(-1)?.id !== job.chat.messageId)) {
          if (requests >= 8) return;
          requests++;
          page = await cache.load(account, job.chat.id, job.cursor, signal);
        }
        job.remaining = page.next ? job.remaining - page.items.length : 0;
        job.cursor = page.next || "";
      } catch {
        // A failing chat will be retried on the next pass.
        job.remaining = 0;
      }
    }
  }
}

export async function bitrixPage(
  path: string,
  signal: AbortSignal,
): Promise<RemotePage> {
  const abort = new AbortController();
  const cancel = () => abort.abort();
  signal.addEventListener("abort", cancel, { once: true });
  if (signal.aborted) abort.abort();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    abort.abort();
  }, 12_000);
  try {
    return await api<RemotePage>(path, "GET", undefined, abort.signal);
  } catch (e) {
    if (timedOut)
      throw new Error("Битрикс24 долго отвечает. Попробуйте обновить диалог.");
    throw e;
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", cancel);
  }
}
