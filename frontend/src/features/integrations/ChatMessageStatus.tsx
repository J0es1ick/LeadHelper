import { useEffect, useState } from "react";
import { Check, CheckCheck } from "lucide-react";
import type { RemoteItem } from "../../shared/types";
import { endpoint } from "../../shared/api";
import { poll } from "../../shared/live";
import { bitrixPage } from "./bitrix-cache";
import "./chat-message-status.css";

export function useChatReceipts(account: string, dialog: string) {
  const [readers, setReaders] = useState<RemoteItem[]>([]);
  useEffect(() => {
    const abort = new AbortController();
    setReaders([]);
    if (!account) return;
    poll(
      async () => {
        const page = await bitrixPage(
          `/workspace/bitrix?kind=chat-receipts&id=${endpoint(dialog)}`,
          abort.signal,
        );
        if (abort.signal.aborted || page.accountId !== account) return;
        setReaders((previous) => {
          const merged = new Map(previous.map((p) => [p.id, p]));
          for (const item of page.items) {
            if (!/^[1-9][0-9]*$/.test(item.messageId || "")) continue;
            if (
              BigInt(item.messageId!) >=
              BigInt(merged.get(item.id)?.messageId || "0")
            )
              merged.set(item.id, item);
          }
          return Array.from(merged.values());
        });
      },
      { signal: abort.signal, interval: 6000 },
    );
    return () => abort.abort();
  }, [account, dialog]);
  return readers;
}
export function ChatMessageStatus({
  message,
  receipts,
}: {
  message: RemoteItem;
  receipts: RemoteItem[];
}) {
  const readBy = receipts.filter(
    (r) =>
      /^[1-9][0-9]*$/.test(message.id) &&
      BigInt(r.messageId || "0") >= BigInt(message.id),
  );
  const read = readBy.length > 0;
  const label = read ? "Прочитано" : "Отправлено";
  return (
    <span
      className={"bx-message-status " + (read ? "read" : "")}
      title={
        read
          ? "Прочитали: " + readBy.map((r) => r.title).join(", ")
          : "Сообщение принято Битриксом"
      }
      aria-label={label}
    >
      {read ? <CheckCheck size={14} /> : <Check size={14} />}
      <span>{label}</span>
    </span>
  );
}
