import type { RemoteAttachment } from "../../shared/types";
import { useState } from "react";
import { FilePreview } from "../mail/AttachmentPreview";

export async function downloadBitrixFile(file: RemoteAttachment) {
  const response = await fetch(file.url);
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new Error(data.error || "Не удалось скачать файл");
  }
  const url = URL.createObjectURL(await response.blob());
  const a = document.createElement("a");
  a.href = url;
  a.download = file.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function BitrixFilePreview({
  file,
  files = [file],
  onClose,
}: {
  file: RemoteAttachment;
  files?: RemoteAttachment[];
  onClose: () => void;
}) {
  const [selected, setSelected] = useState(file.id);
  const current = files.find((item) => item.id === selected) || file;
  const index = files.findIndex((item) => item.id === current.id);
  const preview = new URL(current.url, window.location.origin);
  preview.pathname += "/preview";
  const content = new URL(preview);
  content.pathname += "/content";
  return (
    <FilePreview
      file={current}
      downloadURL={current.url}
      previewURL={preview.pathname + preview.search}
      contentURL={content.pathname + content.search}
      onClose={onClose}
      onDownload={() => downloadBitrixFile(current)}
      gallery={files.length > 1 ? { index, total: files.length, select: (next) => setSelected(files[next].id) } : undefined}
    />
  );
}
