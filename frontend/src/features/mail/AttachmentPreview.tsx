import { apiURL } from "../../shared/context";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import {
  Download,
  FileText,
  LoaderCircle,
  RotateCw,
  ZoomIn,
  ZoomOut,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import { endpoint } from "../../shared/api";
import { Modal } from "../../shared/ui";
import type { Attachment } from "../../shared/types";
import "./attachment-preview.css";
import type { SpreadsheetData } from "./SheetPreview";

const PdfPreview = lazy(() => import("./PdfPreview"));
const DocxPreview = lazy(() => import("./DocxPreview"));
const SheetPreview = lazy(() => import("./SheetPreview"));

interface Preview extends SpreadsheetData {
  kind: "image" | "pdf" | "docx" | "text" | "table" | "unsupported";
  text?: string;
  notice?: string;
  truncated: boolean;
}

export function attachmentURL(messageId: string, attachmentId: string) {
  return (
    apiURL("/api/mail/") +
    endpoint(messageId) +
    "/attachments/" +
    endpoint(attachmentId)
  );
}

export function AttachmentPreview({
  messageId,
  file,
  files = [file],
  onClose,
}: {
  messageId: string;
  file: Attachment;
  files?: Attachment[];
  onClose: () => void;
}) {
  const [selected, setSelected] = useState(file.id);
  const current = files.find((item) => item.id === selected) || file;
  const index = files.findIndex((item) => item.id === current.id);
  const url = attachmentURL(messageId, current.id);
  return (
    <FilePreview
      file={{ name: current.name, size: current.size ?? current.data.length * 0.75 }}
      downloadURL={url}
      previewURL={url + "/preview"}
      contentURL={url + "/preview/content"}
      onClose={onClose}
      gallery={files.length > 1 ? { index, total: files.length, select: (next) => setSelected(files[next].id) } : undefined}
    />
  );
}

export function FilePreview({
  file,
  downloadURL,
  previewURL,
  contentURL,
  onClose,
  onDownload,
  gallery,
}: {
  file: { name: string; size: number };
  downloadURL: string;
  previewURL: string;
  contentURL: string;
  onClose: () => void;
  onDownload?: () => Promise<void>;
  gallery?: { index: number; total: number; select: (index: number) => void };
}) {
  const root = useRef<HTMLDivElement>(null);
  const [loaded, setLoaded] = useState<{ url: string; value: Preview } | null>(null);
  const preview = loaded?.url === previewURL ? loaded.value : null;
  const activeURL = useRef(previewURL);
  activeURL.current = previewURL;
  const touch = useRef<{ x: number; y: number } | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [zoom, setZoom] = useState(100);
  const [downloading, setDownloading] = useState(false),
    [downloadError, setDownloadError] = useState("");
  async function download() {
    if (!onDownload || downloading) return;
    setDownloading(true);
    setDownloadError("");
    const startedURL = previewURL;
    try {
      await onDownload();
    } catch (e) {
      if (activeURL.current === startedURL) setDownloadError((e as Error).message);
    } finally {
      setDownloading(false);
    }
  }

  useEffect(() => {
    const controller = new AbortController();
    setLoaded(null);
    setError("");
    setDownloadError("");
    setZoom(100);
    root.current?.closest('[role="dialog"]')?.scrollTo({ top: 0 });
    void fetch(previewURL, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) {
          const body = await response.json().catch(() => ({}));
          throw Error(body.error || "Не удалось загрузить файл");
        }
        return response.json() as Promise<Preview>;
      })
      .then((value) => { if (!controller.signal.aborted) setLoaded({ url: previewURL, value }); })
      .catch((e: Error) => {
        if (!controller.signal.aborted) setError(e.message);
      });
    return () => controller.abort();
  }, [previewURL, attempt]);

  useEffect(() => {
    if (!gallery || gallery.total < 2) return;
    const key = (event: KeyboardEvent) => {
      const modal = root.current?.closest('[role="dialog"]');
      if (Array.from(document.querySelectorAll('[role="dialog"]')).at(-1) !== modal) return;
      const target = event.target as HTMLElement;
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
          target.closest('input, textarea, select, [contenteditable="true"], [role="grid"], .office-sheet, .pdf-controls')) return;
      const step = event.key === "ArrowLeft" ? -1 : event.key === "ArrowRight" ? 1 : 0;
      const next = gallery.index + step;
      if (step && next >= 0 && next < gallery.total) {
        event.preventDefault();
        gallery.select(next);
      }
    };
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, [gallery]);

  return (
    <Modal title={file.name} onClose={onClose} wide>
      <div className="file-preview" ref={root}>
        <div className="file-preview-toolbar">
          {gallery && gallery.total > 1 && (
            <nav className="file-preview-gallery" aria-label="Вложения сообщения">
              <button className="icon-button" aria-label="Предыдущее вложение" disabled={gallery.index <= 0} onClick={() => gallery.select(gallery.index - 1)}><ChevronLeft size={20} /></button>
              <output aria-live="polite" aria-atomic="true">{gallery.index + 1} / {gallery.total}</output>
              <button className="icon-button" aria-label="Следующее вложение" disabled={gallery.index >= gallery.total - 1} onClick={() => gallery.select(gallery.index + 1)}><ChevronRight size={20} /></button>
            </nav>
          )}
          <span>{formatFileSize(file.size)}</span>
          <span className="spacer" />
          {preview?.kind === "image" && !error && (
            <div className="file-preview-zoom">
              <button
                className="icon-button"
                aria-label="Уменьшить изображение"
                disabled={zoom <= 50}
                onClick={() => setZoom((v) => v - 25)}
              >
                <ZoomOut size={17} />
              </button>
              <output aria-live="polite">{zoom}%</output>
              <button
                className="icon-button"
                aria-label="Увеличить изображение"
                disabled={zoom >= 200}
                onClick={() => setZoom((v) => v + 25)}
              >
                <ZoomIn size={17} />
              </button>
            </div>
          )}
          {onDownload ? (
            <button
              className="button"
              disabled={downloading}
              onClick={() => void download()}
            >
              <Download size={16} />
              {downloading ? "Скачивание…" : "Скачать оригинал"}
            </button>
          ) : (
            <a className="button" href={downloadURL} download={file.name}>
              <Download size={16} />
              Скачать оригинал
            </a>
          )}
        </div>
        {downloadError && (
          <p className="file-preview-notice" role="alert">
            {downloadError}
          </p>
        )}
        {preview?.notice && preview.kind !== "unsupported" && (
          <p className="file-preview-notice">{preview.notice}</p>
        )}
        {preview?.truncated && (
          <p className="file-preview-notice">
            Показана часть файла. Полное содержимое доступно в оригинале.
          </p>
        )}
        {error ? (
          <div className="file-preview-empty" role="alert">
            <FileText size={32} />
            <strong>Не удалось открыть предпросмотр</strong>
            <p>{error}</p>
            <button className="button" onClick={() => setAttempt((v) => v + 1)}>
              <RotateCw size={16} />
              Повторить
            </button>
          </div>
        ) : !preview ? (
          <div className="file-preview-empty" role="status">
            <LoaderCircle size={28} className="spin" />
            Загружаем предпросмотр…
          </div>
        ) : (
          <>
            {preview.kind === "image" && (
              <div className="file-preview-image"
                onTouchStart={(event) => {
                  touch.current = event.touches.length === 1 ? { x: event.touches[0].clientX, y: event.touches[0].clientY } : null;
                }}
                onTouchEnd={(event) => {
                  const start = touch.current;
                  touch.current = null;
                  if (!gallery || zoom !== 100 || !start || !event.changedTouches.length) return;
                  const dx = event.changedTouches[0].clientX - start.x;
                  const dy = event.changedTouches[0].clientY - start.y;
                  const next = gallery.index + (dx < 0 ? 1 : -1);
                  if (Math.abs(dx) >= 60 && Math.abs(dy) < 40 && next >= 0 && next < gallery.total) gallery.select(next);
                }}
              >
                <img
                  key={contentURL + attempt}
                  src={contentURL}
                  alt={file.name}
                  style={{ width: `${zoom}%` }}
                  onError={() =>
                    setError(
                      "Браузер не смог прочитать изображение. Попробуйте скачать оригинал.",
                    )
                  }
                />
              </div>
            )}
            {preview.kind === "pdf" && (
              <Suspense
                fallback={
                  <div className="file-preview-empty" role="status">
                    Загружаем просмотрщик PDF…
                  </div>
                }
              >
                <PdfPreview key={contentURL} url={contentURL} />
              </Suspense>
            )}
            {preview.kind === "text" && (
              <pre className="file-preview-text" tabIndex={0}>
                {preview.text || "Файл не содержит текста."}
              </pre>
            )}
            {preview.kind === "docx" && (
              <Suspense
                fallback={<p role="status">Загружаем просмотрщик Word…</p>}
              >
                <DocxPreview key={contentURL} url={contentURL} fallback={preview.text || ""} />
              </Suspense>
            )}
            {preview.kind === "table" && (
              <Suspense fallback={<p role="status">Загружаем таблицу…</p>}>
                <SheetPreview key={contentURL} sheets={preview.sheets} styles={preview.styles} />
              </Suspense>
            )}
            {preview.kind === "unsupported" && (
              <div className="file-preview-empty">
                <FileText size={36} />
                <strong>Предпросмотр недоступен</strong>
                <p>{preview.notice}</p>
              </div>
            )}
          </>
        )}
      </div>
    </Modal>
  );
}

export function formatFileSize(bytes: number) {
  if (bytes < 1024) return `${Math.round(bytes)} Б`;
  if (bytes < 1024 * 1024) return `${Math.ceil(bytes / 1024)} КБ`;
  return `${(bytes / (1024 * 1024)).toLocaleString("ru-RU", { maximumFractionDigits: 1 })} МБ`;
}
