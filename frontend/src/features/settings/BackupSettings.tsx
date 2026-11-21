import { useState } from "react";
import { Download, Upload } from "lucide-react";
import { apiURL } from "../../shared/context";
export function BackupSettings() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function restore(file?: File) {
    if (!file) return;
    if (file.size > 512 * 1024 * 1024) {
      setError("Максимальный размер архива — 512 МБ");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const r = await fetch("/api/personal-contexts/restore", {
        method: "POST",
        headers: { "X-LeadHelper": "1", "Content-Type": "application/zip" },
        body: file,
      });
      const v = await r.json();
      if (!r.ok) throw Error(v.error || "Не удалось восстановить копию");
      location.assign(`/w/${v.id}/#settings`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="panel settings-section">
      <h2>Резервная копия и перенос</h2>
      <p>
        Архив включает задачи, почту с вложениями, проекты, личные действия и
        настройки текущего контекста. Пароли и токены в него не входят: после
        переноса подключения нужно настроить заново.
      </p>
      <div className="personal-toolbar">
        <a className="button" href={apiURL("/api/backup")} download>
          <Download size={17} />
          Скачать копию
        </a>
        <label className="button">
          <Upload size={17} />
          {busy ? "Восстановление…" : "Восстановить в новом контексте"}
          <input
            type="file"
            className="visually-hidden"
            accept=".zip"
            disabled={busy}
            onChange={(e) => void restore(e.target.files?.[0])}
          />
        </label>
      </div>
      <p className="muted">
        Восстановление создаёт отдельный контекст и сохраняет текущие данные.
        Архив до 512 МБ, распакованные данные — до 1 ГБ.
      </p>
      {error && (
        <p className="inline-warning" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
