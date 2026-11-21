import { useEffect, useState } from "react";
import { Plus } from "lucide-react";
import { contextID } from "../../shared/context";
type Entry = { id: string; name: string };
async function list() {
  const r = await fetch("/api/personal-contexts", { cache: "no-store" });
  if (!r.ok) throw Error("Для личных контекстов требуется обновление сервера");
  return r.json() as Promise<Entry[]>;
}
export function PersonalContexts() {
  const [items, setItems] = useState<Entry[]>([]);
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    void list()
      .then(setItems)
      .catch((e) => setError(e.message));
  }, []);
  async function create() {
    setBusy(true);
    setError("");
    try {
      const r = await fetch("/api/personal-contexts", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-LeadHelper": "1" },
        body: JSON.stringify({ name }),
      });
      const v = await r.json();
      if (!r.ok) throw Error(v.error || "Не удалось создать контекст");
      location.assign(`/w/${v.id}/#settings`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="panel settings-section">
      <h2>Мои рабочие контексты</h2>
      <p>
        Для разных проектов или заказчиков можно подключить отдельные Jira,
        Битрикс и почту. Каждый контекст хранит свой план, команду, материалы и
        подключения.
      </p>
      <div className="context-switch-list">
        {items.map((v) => (
          <a
            className={"button " + (v.id === contextID() ? "primary" : "")}
            aria-current={v.id === contextID() ? "page" : undefined}
            key={v.id}
            href={v.id === "default" ? "/#settings" : `/w/${v.id}/#settings`}
          >
            {v.name}
          </a>
        ))}
      </div>
      <div className="personal-toolbar">
        <label>
          Название нового контекста
          <input
            maxLength={120}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Например, личные проекты"
          />
        </label>
        <button
          type="button"
          className="button"
          disabled={busy || !name.trim()}
          onClick={() => void create()}
        >
          <Plus size={17} />
          Создать
        </button>
      </div>
      <p className="muted">
        Переключение открывает отдельное пространство. Данные контекстов не
        объединяются в одну доску; фоновые проверки работают для открытых с
        запуска сервера контекстов.
      </p>
      {error && <p className="inline-warning">{error}</p>}
    </section>
  );
}
