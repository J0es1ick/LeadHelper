import { useState } from "react";
import { api } from "../../shared/api";
import { Modal } from "../../shared/ui";
import { useData } from "../../app/store";
import type { Member } from "../../shared/types";
import type { SpreadsheetData } from "../mail/SheetPreview";
import { displayCell } from "../projects/project-import-model";
import { getWorkRules } from "../../shared/work-rules";
const fields = {
  name: "Имя и фамилия",
  email: "Email",
  role: "Должность",
  group: "Группа",
  capacity: "Часов в неделю",
};
type Result = { added: Member[]; existing: number };
export function TeamImport({ close }: { close: () => void }) {
  const { act } = useData();
  const [book, setBook] = useState<SpreadsheetData | null>(null);
  const [sheet, setSheet] = useState(0);
  const [header, setHeader] = useState(0);
  const [mapping, setMapping] = useState<Record<string, number>>({
    name: 0,
    email: 1,
    role: -1,
    group: -1,
    capacity: -1,
  });
  const [result, setResult] = useState<Result | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const current = book?.sheets?.[sheet];
  const columns =
    current?.rows[header]?.map((_, i) =>
      displayCell(current, header, i, book!),
    ) || [];
  async function load(file?: File) {
    if (!file) return;
    setError("");
    setResult(null);
    if (file.size > 5 * 1024 * 1024) {
      setError("Максимальный размер — 5 МБ");
      return;
    }
    setBusy(true);
    try {
      const data = await new Promise<string>((resolve, reject) => {
        const r = new FileReader();
        r.onload = () => resolve(String(r.result).split(",")[1]);
        r.onerror = () => reject(Error("Не удалось прочитать файл"));
        r.readAsDataURL(file);
      });
      setBook(
        await api<SpreadsheetData>("/team/import/parse", "POST", {
          name: file.name,
          data,
        }),
      );
      setSheet(0);
      setHeader(0);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function rows() {
    if (!current || !book) return [];
    return current.rows
      .slice(header + 1)
      .map((_, offset) => {
        const get = (k: string) =>
          mapping[k] >= 0
            ? displayCell(current, header + offset + 1, mapping[k], book).trim()
            : "";
        return {
          name: get("name"),
          email: get("email"),
          role: get("role"),
          groups: get("group") ? [get("group")] : [],
          capacity:
            mapping.capacity >= 0
              ? Number(get("capacity").replace(",", "."))
              : getWorkRules().hoursPerDay * getWorkRules().workDays.length,
        };
      })
      .filter((r) => r.name || r.email);
  }
  async function run(preview: boolean) {
    setBusy(true);
    setError("");
    try {
      const input = rows();
      if (input.length > 1000)
        throw Error("За один импорт можно добавить до 1000 человек");
      if (preview)
        setResult(
          await api<Result>("/team/import", "POST", {
            rows: input,
            preview: true,
          }),
        );
      else {
        await act(
          () => api("/team/import", "POST", { rows: input, preview: false }),
          "Состав команды дополнен",
        );
        close();
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      title="Команда из таблицы"
      onClose={() => {
        if (!busy) close();
      }}
    >
      <div className="personal-form">
        <p className="muted">
          XLSX, CSV или TSV. Совпадения по email будут пропущены; люди из
          Битрикса сохранят свою связь со справочником.
        </p>
        <input
          aria-label="Таблица участников"
          type="file"
          accept=".xlsx,.csv,.tsv"
          disabled={busy}
          onChange={(e) => void load(e.target.files?.[0])}
        />
        {book && (
          <>
            <label>
              Лист
              <select
                value={sheet}
                onChange={(e) => {
                  setSheet(Number(e.target.value));
                  setResult(null);
                }}
              >
                {book.sheets?.map((s, i) => (
                  <option key={i} value={i}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Строка заголовков
              <input
                type="number"
                min={1}
                max={current?.rows.length || 1}
                value={header + 1}
                onChange={(e) => {
                  setHeader(Math.max(0, Number(e.target.value) - 1));
                  setResult(null);
                }}
              />
            </label>
            <div className="form-grid">
              {Object.entries(fields).map(([key, label]) => (
                <label key={key}>
                  {label}
                  <select
                    value={mapping[key]}
                    onChange={(e) => {
                      setMapping({ ...mapping, [key]: Number(e.target.value) });
                      setResult(null);
                    }}
                  >
                    <option value={-1}>Не выбран</option>
                    {columns.map((c, i) => (
                      <option key={i} value={i}>
                        {c || `Столбец ${i + 1}`}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
            </div>
            <button
              className="button"
              disabled={busy || mapping.name < 0 || mapping.email < 0}
              onClick={() => void run(true)}
            >
              Предпросмотр
            </button>
          </>
        )}
        {result && (
          <section>
            <strong>
              Будет добавлено: {result.added.length} · Уже есть:{" "}
              {result.existing}
            </strong>
            <div className="team-import-preview">
              {result.added.slice(0, 30).map((m) => (
                <p key={m.id}>
                  {m.name} · {m.email} · {m.capacity} ч
                </p>
              ))}
            </div>
            {result.added.length > 30 && (
              <small>Показаны первые 30 строк.</small>
            )}
            <button
              className="button primary"
              disabled={busy || !result.added.length}
              onClick={() => void run(false)}
            >
              Добавить участников
            </button>
          </section>
        )}
        {error && (
          <p className="inline-warning" role="alert">
            {error}
          </p>
        )}
      </div>
    </Modal>
  );
}
