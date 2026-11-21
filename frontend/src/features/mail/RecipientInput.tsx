import { useEffect, useId, useRef, useState } from "react";
import { api, endpoint } from "../../shared/api";
import { Avatar } from "../../shared/ui";
import { completeRecipient, recipientEmails, recipientSegment, type MailContact } from "./recipients";
import "./mail-writing.css";

export function RecipientInput({ label, value, other, change, required, disabled }: {
  label: string; value: string; other: string; change: (value: string) => void;
  required?: boolean; disabled?: boolean;
}) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [caret, setCaret] = useState(value.length);
  const [focused, setFocused] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [selected, setSelected] = useState(0);
  const [result, setResult] = useState<{ query: string; items: MailContact[]; indexing: boolean } | null>(null);
  const segment = recipientSegment(value, caret);
  const query = segment.query;
  const active = focused && !dismissed && !disabled && query.length >= 2 && query.length <= 120;
  useEffect(() => {
    if (!active) return;
    const abort = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function load() {
      try {
        const data = await api<{ items: MailContact[]; indexing: boolean }>(
          "/mail/contacts?q=" + endpoint(query), "GET", undefined, abort.signal,
        );
        if (abort.signal.aborted) return;
        setResult({ ...data, query });
        setSelected(0);
        if (data.indexing) timer = setTimeout(() => void load(), 1500);
      } catch { /* Manual addressing always remains available. */ }
    }
    timer = setTimeout(() => void load(), 180);
    return () => { clearTimeout(timer); abort.abort(); };
  }, [query, active]);
  const used = new Set(recipientEmails(other + "," + value.slice(0, segment.start) + "," + value.slice(segment.end)));
  const items = active && result?.query === query ? result.items.filter((c) => !used.has(c.email.toLowerCase())) : [];
  const open = active && (items.length > 0 || (result?.query === query && result.indexing));
  const highlighted = Math.min(selected, items.length - 1);
  function choose(contact: MailContact, focus = true) {
    const next = completeRecipient(value, caret, contact.email);
    change(next.value);
    setCaret(next.caret);
    setDismissed(true);
    if (focus) requestAnimationFrame(() => { input.current?.focus(); input.current?.setSelectionRange(next.caret, next.caret); });
  }
  return (
    <div className="recipient-field">
      <label htmlFor={id}>{label}</label>
      <input ref={input} id={id} aria-label={label} role="combobox" aria-autocomplete="list"
        aria-expanded={!!open} aria-controls={open ? id + "-options" : undefined}
        aria-activedescendant={open && highlighted >= 0 ? id + "-option-" + highlighted : undefined}
        autoComplete="off" spellCheck={false} required={required} disabled={disabled} value={value}
        placeholder={required ? "Имя или email получателя" : "Добавить получателя в копию"}
        onChange={(e) => { change(e.target.value); setCaret(e.target.selectionStart ?? e.target.value.length); setDismissed(false); }}
        onSelect={(e) => setCaret(e.currentTarget.selectionStart ?? value.length)}
        onFocus={() => { setFocused(true); setDismissed(false); }} onBlur={() => setFocused(false)}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return;
          if (open && e.key === "Escape") { e.preventDefault(); e.stopPropagation(); setDismissed(true); }
          if (items.length && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
            e.preventDefault(); setSelected((highlighted + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length);
          }
          if (items.length && highlighted >= 0 && (e.key === "Enter" || e.key === "Tab")) {
            if (e.key === "Enter") e.preventDefault();
            choose(items[highlighted], e.key !== "Tab");
          }
        }} />
      {open && <div className="recipient-popover">
        <div className="recipient-caption">Из вашей переписки</div>
        <ul id={id + "-options"} role="listbox" aria-label="Подходящие адресаты">
          {items.map((contact, index) => <li key={contact.email} id={id + "-option-" + index}
            role="option" aria-selected={index === highlighted} onPointerDown={(e) => e.preventDefault()}
            onMouseEnter={() => setSelected(index)} onClick={() => choose(contact)}>
            <Avatar name={contact.name || contact.email} />
            <span><strong>{contact.name || contact.email}</strong>{contact.name && <small>{contact.email}</small>}</span>
          </li>)}
        </ul>
        {!items.length && result?.indexing && <p role="status">Собираем адреса из сохранённой переписки…</p>}
      </div>}
    </div>
  );
}
