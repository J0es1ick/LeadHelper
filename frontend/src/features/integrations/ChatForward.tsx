import { useEffect, useRef, useState } from "react";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Forward,
  Search,
  X,
} from "lucide-react";
import { api, endpoint } from "../../shared/api";
import { Avatar, Modal } from "../../shared/ui";
import type { RemoteItem, RemotePage } from "../../shared/types";
import { useDebounced } from "../../shared/taskPages";
import { bitrixPage } from "./bitrix-cache";
import { replyDraft } from "./ChatReply";
import { chatSearchResults } from "./bitrix-model";
import "./chat-forward.css";

type Outcome = {
  messageId: string;
  newMessageId?: string;
  error?: string;
  uncertain?: boolean;
};
export function ChatForward({
  account,
  source,
  messages,
  close,
  sent,
}: {
  account: string;
  source: string;
  messages: RemoteItem[];
  close: () => void;
  sent: (target: RemoteItem, ids: string[]) => void;
}) {
  const [pending, setPending] = useState(messages);
  const [target, setTarget] = useState<RemoteItem | null>(null);
  const [search, setSearch] = useState("");
  const term = useDebounced(search.trim());
  const [position, setPosition] = useState({ term, cursors: [""] });
  const cursors = position.term === term ? position.cursors : [""];
  const cursor = cursors.at(-1)!;
  const [page, setPage] = useState<RemotePage>({ items: [] });
  const [loading, setLoading] = useState(true),
    [loadError, setLoadError] = useState("");
  const [error, setError] = useState(""),
    [failures, setFailures] = useState<Outcome[]>([]);
  const [busy, setBusy] = useState(false),
    [retry, setRetry] = useState(0);
  const [delivered, setDelivered] = useState(0);
  const lock = useRef(false),
    tokens = useRef(new Map<string, string>());
  const targets = chatSearchResults(page.items, term).filter(
    (item) => item.id !== source,
  );
  useEffect(() => {
    const abort = new AbortController();
    setLoading(true);
    setLoadError("");
    setPage({ items: [] });
    if (term && term.length < 2) {
      setLoading(false);
      return;
    }
    const query = new URLSearchParams({
      kind: term ? "chat-targets" : "chats",
      search: term,
      cursor,
    });
    bitrixPage("/workspace/bitrix?" + query, abort.signal)
      .then((p) => {
        if (abort.signal.aborted) return;
        if (p.accountId !== account)
          throw Error("Подключение Битрикса изменилось. Откройте чат заново.");
        setPage(p);
      })
      .catch((e) => {
        if (!abort.signal.aborted) setLoadError(e.message);
      })
      .finally(() => {
        if (!abort.signal.aborted) setLoading(false);
      });
    return () => abort.abort();
  }, [account, term, cursor, retry]);

  async function forward() {
    if (!target || !pending.length || lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    setFailures([]);
    const destination = target;
    const batch = pending.map((m) => {
      const key = destination.id + ":" + m.id;
      if (!tokens.current.has(key))
        tokens.current.set(key, crypto.randomUUID());
      return { messageId: m.id, requestId: tokens.current.get(key)! };
    });
    try {
      const result = await api<{ items: Outcome[] }>(
        "/bitrix/chats/" + endpoint(destination.id) + "/forward",
        "POST",
        { accountId: account, messages: batch },
      );
      const confirmed = pending
        .filter((m) =>
          result.items?.some((r) => r.messageId === m.id && r.newMessageId),
        )
        .map((m) => m.id);
      const remaining = pending.filter((m) => !confirmed.includes(m.id));
      if (confirmed.length) {
        setDelivered((n) => n + confirmed.length);
        sent(destination, confirmed);
      }
      if (!remaining.length) {
        close();
        return;
      }
      setPending(remaining);
      setFailures(
        remaining.map(
          (m) =>
            result.items?.find((r) => r.messageId === m.id) || {
              messageId: m.id,
              error: "Пересылка не подтверждена. Повторите запрос.",
            },
        ),
      );
    } catch (e) {
      setError(
        (e as Error).message +
          " Можно повторить пересылку: подтверждённые копии не будут отправлены повторно.",
      );
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return (
    <Modal
      title="Переслать сообщения"
      className="bx-forward-modal"
      onClose={() => {
        if (!lock.current) close();
      }}
    >
      <div className="bx-forward-body">
        <div className="bx-forward-preview">
          <div className="bx-forward-caption">
            <Forward size={17} />
            <strong>Сообщений: {pending.length}</strong>
            <span>Вложения сохранятся</span>
          </div>
          {pending.map((m) => {
            const draft = replyDraft(m);
            return (
              <div className="bx-forward-message" key={m.id}>
                <div>
                  <strong>{draft.title}</strong>
                  <p>{draft.text}</p>
                  {failures.find((f) => f.messageId === m.id)?.error && (
                    <small role="alert">
                      {failures.find((f) => f.messageId === m.id)?.error}
                    </small>
                  )}
                </div>
                {pending.length > 1 && (
                  <button
                    className="icon-button"
                    aria-label={"Убрать сообщение " + m.id}
                    disabled={busy}
                    onClick={() =>
                      setPending((v) => v.filter((x) => x.id !== m.id))
                    }
                  >
                    <X size={15} />
                  </button>
                )}
              </div>
            );
          })}
        </div>
        <label className="search-field">
          <Search size={17} />
          <input
            autoFocus
            aria-label="Найти диалог для пересылки"
            placeholder="Имя человека или название чата…"
            value={search}
            maxLength={100}
            disabled={busy}
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
        <div
          className="bx-forward-targets"
          aria-label="Диалоги для пересылки"
          aria-busy={loading}
        >
          {loading ? (
            <p className="muted" role="status">
              Ищем диалоги…
            </p>
          ) : loadError ? (
            <div className="inline-warning" role="alert">
              {loadError}
              <button
                className="text-button"
                onClick={() => setRetry((n) => n + 1)}
              >
                Повторить поиск
              </button>
            </div>
          ) : term.length === 1 ? (
            <p className="muted">Введите минимум два символа</p>
          ) : (
            targets.map((c) => (
              <button
                type="button"
                className={
                  "bx-forward-target " + (target?.id === c.id ? "selected" : "")
                }
                aria-pressed={target?.id === c.id}
                key={c.id}
                disabled={busy}
                onClick={() => {
                  setTarget(c);
                  setError("");
                  setFailures([]);
                }}
              >
                <Avatar name={c.title} src={c.avatarUrl} size="small" />
                <span>
                  <strong>{c.title}</strong>
                  <small>
                    {c.id.startsWith("chat")
                      ? "Групповой чат"
                      : "Личный диалог"}
                  </small>
                </span>
                {target?.id === c.id && <Check size={18} />}
              </button>
            ))
          )}
          {!loading && !loadError && term.length !== 1 && !targets.length && (
            <p className="muted">
              {page.next
                ? "На этой странице совпадений нет"
                : "Диалоги не найдены"}
            </p>
          )}
        </div>
        <nav className="bx-forward-pages" aria-label="Страницы диалогов">
          <button
            className="icon-button"
            aria-label="Предыдущие диалоги"
            disabled={busy || loading || cursors.length === 1}
            onClick={() => setPosition({ term, cursors: cursors.slice(0, -1) })}
          >
            <ChevronLeft size={17} />
          </button>
          <span>{cursors.length}</span>
          <button
            className="icon-button"
            aria-label="Следующие диалоги"
            disabled={
              busy ||
              loading ||
              !!loadError ||
              !page.next ||
              page.next === cursor
            }
            onClick={() =>
              setPosition({ term, cursors: [...cursors, page.next!] })
            }
          >
            <ChevronRight size={17} />
          </button>
        </nav>
        {!!delivered && (
          <p className="bx-forward-confirmed" role="status">
            Переслано: {delivered}. Остались только неподтверждённые сообщения.
          </p>
        )}
        {error && (
          <div className="inline-warning" role="alert">
            {error}
          </div>
        )}
      </div>
      <div className="bx-forward-footer">
        <div>
          <small>Получатель</small>
          <strong>{target?.title || "Выберите диалог"}</strong>
        </div>
        <button
          className="button primary"
          disabled={busy || !target || !pending.length}
          onClick={() => void forward()}
        >
          <Forward size={17} />
          {busy
            ? "Пересылаем…"
            : error || failures.length
              ? "Повторить пересылку"
              : "Переслать"}
        </button>
      </div>
    </Modal>
  );
}
