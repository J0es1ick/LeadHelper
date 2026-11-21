import { useState } from "react";
import { Plus, ArrowUpRight } from "lucide-react";
import { api, endpoint } from "../../shared/api";
import { Modal } from "../../shared/ui";
import { useData } from "../../app/store";
import { usePersonalPage } from "./use-personal";
import { contextKinds, type ContextItem, type ContextPage } from "./model";
import { ProjectActions } from "./ProjectActions";
export function ProjectContext({ id }: { id: string }) {
  const [page, setPage] = useState(1);
  const [edit, setEdit] = useState<Partial<ContextItem> | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const { notify } = useData();
  const items = usePersonalPage<ContextPage>(
    `/projects/${endpoint(id)}/context?page=${page}&limit=10`,
  );
  async function save() {
    if (!edit) return;
    setBusy(true);
    setError("");
    try {
      await api(
        `/projects/${endpoint(id)}/context${edit.id ? "/" + endpoint(edit.id) : ""}`,
        edit.id ? "PUT" : "POST",
        edit,
      );
      items.refresh();
      setEdit(null);
      notify("Материал сохранён");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function remove() {
    if (!edit?.id) return;
    setBusy(true);
    setError("");
    try {
      await api(
        `/project-context/${endpoint(edit.id)}?version=${edit.version}`,
        "DELETE",
      );
      items.refresh();
      setEdit(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="project-personal-context">
      <ProjectActions projectId={id} />
      <section>
        <div className="personal-heading">
          <div>
            <h3>Материалы и решения</h3>
            <p>
              Личные связи проекта сохраняются независимо от импорта таблицы.
            </p>
          </div>
          <button
            className="button small"
            onClick={() => {
              setError("");
              setEdit({ title: "", body: "", kind: "note", version: 0 });
            }}
          >
            <Plus size={16} />
            Добавить
          </button>
        </div>
        {items.error && <p className="inline-warning">{items.error}</p>}
        {items.data?.items.map((v) => (
          <article className="context-card" key={v.id}>
            <small>{contextKinds[v.kind]}</small>
            <button
              className="action-title"
              onClick={() => {
                setError("");
                setEdit(v);
              }}
            >
              {v.title}
            </button>
            {v.body && <p>{v.body}</p>}
            {v.resource?.url && (
              <a href={v.resource.url} target="_blank" rel="noreferrer">
                Открыть
                <ArrowUpRight size={14} />
              </a>
            )}
          </article>
        ))}
        {items.data?.total === 0 && (
          <p className="muted">
            Добавьте обсуждение, документ, встречу или принятое решение.
          </p>
        )}
        {items.data && items.data.total > 10 && (
          <div className="personal-pagination">
            <button
              className="button small"
              disabled={page === 1}
              onClick={() => setPage(page - 1)}
            >
              Назад
            </button>
            <span>
              {page} / {Math.ceil(items.data.total / 10)}
            </span>
            <button
              className="button small"
              disabled={page * 10 >= items.data.total}
              onClick={() => setPage(page + 1)}
            >
              Далее
            </button>
          </div>
        )}
      </section>
      {edit && (
        <Modal
          title="Материал проекта"
          onClose={() => {
            if (!busy) setEdit(null);
          }}
        >
          <form
            className="personal-form"
            onSubmit={(e) => {
              e.preventDefault();
              void save();
            }}
          >
            <label>
              Тип
              <select
                aria-label="Тип"
                value={edit.kind}
                onChange={(e) => setEdit({ ...edit, kind: e.target.value })}
              >
                {Object.entries(contextKinds).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Название
              <input
                required
                maxLength={300}
                value={edit.title}
                onChange={(e) => setEdit({ ...edit, title: e.target.value })}
              />
            </label>
            <label>
              Содержание
              <textarea
                rows={6}
                maxLength={30000}
                value={edit.body}
                onChange={(e) => setEdit({ ...edit, body: e.target.value })}
              />
            </label>
            <label>
              Ссылка
              <input
                type="url"
                value={edit.resource?.url || ""}
                onChange={(e) =>
                  setEdit({
                    ...edit,
                    resource: {
                      kind: edit.kind || "note",
                      url: e.target.value,
                    },
                  })
                }
              />
            </label>
            {error && (
              <p className="inline-warning" role="alert">
                {error}
              </p>
            )}
            <div className="modal-actions">
              {edit.id && (
                <button
                  type="button"
                  className="button"
                  disabled={busy}
                  onClick={() => void remove()}
                >
                  Удалить
                </button>
              )}
              <button className="button primary" disabled={busy}>
                Сохранить
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
