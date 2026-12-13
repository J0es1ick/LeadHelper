import { useEffect, useRef, useState } from "react";
import { Camera, Film, X, Download } from "lucide-react";
import { api, APIError } from "../../shared/api";
import { apiURL } from "../../shared/context";
import type { Media } from "./model";

export async function saveChange<T>(
  change: object,
  uploads: File[],
): Promise<T> {
  if (!uploads.length) return api<T>("/production", "POST", change);
  const body = new FormData();
  body.append("change", JSON.stringify(change));
  uploads.forEach((f) => body.append("file", f));
  const response = await fetch(apiURL("/api/production"), {
    method: "POST",
    headers: { "X-LeadHelper": "1" },
    body,
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data?.board)
    throw new APIError(
      data?.error ||
        "Не удалось сохранить вложения. Проверьте размер файлов и подключение.",
      response.status,
    );
  return data;
}
type Entry = Media | File;
function Preview({ file, remove }: { file: Entry; remove?: () => void }) {
  const [local, setLocal] = useState("");
  useEffect(() => {
    if ("id" in file) return;
    const url = URL.createObjectURL(file);
    setLocal(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  const url =
    "id" in file
      ? apiURL("/api/production?file=" + encodeURIComponent(file.id))
      : local;
  return (
    <figure>
      {url &&
        (file.type.startsWith("video/") ? (
          <video preload="metadata" controls src={url} />
        ) : (
          <a href={url} target="_blank" rel="noreferrer">
            <img loading="lazy" src={url} alt={file.name} />
          </a>
        ))}
      <figcaption>
        <a title={file.name} href={url} download={file.name}>
          <Download size={13} />
          <span>{file.name}</span>
        </a>
        {remove && (
          <button
            type="button"
            className="mes-icon"
            aria-label={"Убрать " + file.name}
            onClick={remove}
          >
            <X size={15} />
          </button>
        )}
      </figcaption>
    </figure>
  );
}
export function Gallery({ files }: { files?: Media[] }) {
  if (!files?.length) return null;
  return (
    <section>
      <h3>Вложения · {files.length}</h3>
      <div className="mes-media">
        {files.map((f) => (
          <Preview key={f.id} file={f} />
        ))}
      </div>
    </section>
  );
}
export function FileEditor({
  files,
  onChange,
}: {
  files: Entry[];
  onChange: (next: Entry[]) => void;
}) {
  const [error, setError] = useState("");
  const photos = useRef<HTMLInputElement>(null),
    videos = useRef<HTMLInputElement>(null);
  function add(input: HTMLInputElement) {
    const next = files.concat(Array.from(input.files ?? []));
    input.value = "";
    if (next.length > 10)
      return setError("К одной карточке можно прикрепить до 10 файлов.");
    if (
      next.some((f) => !f.size) ||
      next.reduce((n, f) => n + ("id" in f ? 0 : f.size), 0) > 64 * 1024 * 1024
    )
      return setError("Выберите непустые файлы общим размером до 64 МБ.");
    setError("");
    onChange(next);
  }
  return (
    <section className="mes-span mes-files">
      <div className="mes-row">
        <h3>Вложения · {files.length}/10</h3>
        <div>
          <button
            className="mes-btn soft"
            type="button"
            disabled={files.length >= 10}
            onClick={() => photos.current?.click()}
          >
            <Camera size={15} />
            Фото
          </button>
          <button
            className="mes-btn soft"
            type="button"
            disabled={files.length >= 10}
            onClick={() => videos.current?.click()}
          >
            <Film size={15} />
            Видео
          </button>
        </div>
      </div>
      <input
        hidden
        type="file"
        multiple
        ref={photos}
        accept="image/jpeg,image/png,image/webp,image/gif"
        aria-label="Добавить фото"
        onChange={(e) => add(e.target)}
      />
      <input
        hidden
        type="file"
        multiple
        ref={videos}
        accept="video/mp4,video/webm,video/quicktime"
        aria-label="Добавить видео"
        onChange={(e) => add(e.target)}
      />
      <small>
        До 64 МБ за одно сохранение. Фото комплектации или видео проверки.
      </small>
      {error && (
        <p role="alert" className="mes-short">
          {error}
        </p>
      )}
      <div className="mes-media">
        {files.map((f, i) => (
          <Preview
            key={"id" in f ? f.id : i + f.name}
            file={f}
            remove={() => {
              setError("");
              onChange(files.filter((_, k) => i !== k));
            }}
          />
        ))}
      </div>
    </section>
  );
}
