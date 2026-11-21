import { useState } from "react";
import { useData } from "../../app/store";
import { api } from "../../shared/api";
import { Modal } from "../../shared/ui";
import { defaultMailWriting, type MailWriting } from "./mail-writing";
import "./mail-writing.css";

export function MailWritingFields({ value, change }: { value: MailWriting; change: (value: MailWriting) => void }) {
  return <div className="mail-writing-fields">
    <label>Приветствие<textarea aria-label="Приветствие" rows={2} maxLength={1000} value={value.greeting} onChange={(e) => change({ ...value, greeting: e.target.value })} placeholder="Здравствуйте!" /></label>
    <label>Подпись<textarea aria-label="Подпись" rows={5} maxLength={4000} value={value.signature} onChange={(e) => change({ ...value, signature: e.target.value })} placeholder={"С уважением,\nИмя и фамилия\nДолжность · Компания\nТелефон"} /></label>
    <label className="mail-writing-toggle"><input type="checkbox" checked={value.newMessages} onChange={(e) => change({ ...value, newMessages: e.target.checked })} />Добавлять в новые письма</label>
    <label className="mail-writing-toggle"><input type="checkbox" checked={value.replies} onChange={(e) => change({ ...value, replies: e.target.checked })} />Добавлять в ответы и пересылки</label>
    <p className="muted">Оставьте поле пустым, если оно не нужно. Текст можно изменить прямо в письме.</p>
  </div>;
}
export function MailWritingDialog({ close }: { close: () => void }) {
  const { state, act } = useData();
  const [value, setValue] = useState(state.settings.mailWriting || defaultMailWriting(state.settings.name));
  const [busy, setBusy] = useState(false);
  async function save() {
    setBusy(true);
    try { await act(() => api("/settings/mail-writing", "PUT", value), "Оформление писем сохранено"); close(); }
    catch { /* act displays the error; preserve edits for retry. */ }
    finally { setBusy(false); }
  }
  return <Modal title="Оформление писем" onClose={close}>
    <div className="form"><fieldset disabled={busy}><MailWritingFields value={value} change={setValue} /></fieldset>
      <p className="muted">Автовставка применяется при создании письма. В текущем письме используйте кнопки «Приветствие» и «Подпись».</p>
      <div className="modal-footer"><button type="button" className="button" onClick={close} disabled={busy}>Отмена</button><button type="button" className="button primary" onClick={() => void save()} disabled={busy}>{busy ? "Сохранение…" : "Сохранить настройки"}</button></div>
    </div>
  </Modal>;
}
