import { useState } from "react";
import { Reply } from "lucide-react";
import type { RemoteItem } from "../../shared/types";
import { plainRemoteText } from "./bitrix-model";
import { MessagePreview } from "./ChatCards";

export type ReplyDraft = { id: string; title: string; text: string };
export function replyDraft(message: RemoteItem): ReplyDraft {
  const summary =
    plainRemoteText(message.text) ||
    message.attachments?.map((file) => file.name).join(", ") ||
    message.cards?.map((card) => plainRemoteText(card.title)).join(", ") ||
    "Вложение";
  return {
    id: message.id,
    title: message.own ? "Вы" : message.title,
    text: summary.slice(0, 240),
  };
}
export function ChatReply({
  reference,
  original,
}: {
  reference: NonNullable<RemoteItem["replyTo"]>;
  original?: RemoteItem;
}) {
  const [open, setOpen] = useState(false);
  const summary = original ? replyDraft(original) : null;
  return (
    <>
      <button
        type="button"
        className="bx-reply-quote"
        onClick={() => setOpen(true)}
        aria-label="Открыть исходное сообщение"
      >
        <Reply size={16} />
        <span>
          <strong>{summary?.title || "Ответ на сообщение"}</strong>
          <small>{summary?.text || "Нажмите, чтобы прочитать"}</small>
        </span>
      </button>
      {open && (
        <MessagePreview
          reference={reference}
          close={() => setOpen(false)}
          reply
        />
      )}
    </>
  );
}
