export interface MailContact { name: string; email: string }

// Commas inside a quoted display name are not recipient separators.
export function recipientSegment(value: string, caret: number) {
  let start = 0, end = value.length, quoted = false, escaped = false, angle = false;
  for (let i = 0; i < value.length; i++) {
    const c = value[i];
    if (escaped) { escaped = false; continue; }
    if (c === "\\" && quoted) { escaped = true; continue; }
    if (c === '"') { quoted = !quoted; continue; }
    if (!quoted && c === "<") angle = true;
    if (!quoted && c === ">") angle = false;
    if (!quoted && !angle && (c === "," || c === ";")) {
      if (i < caret) start = i + 1;
      else { end = i; break; }
    }
  }
  const text = value.slice(start, end).trim();
  const query = (text.includes("<") ? text.slice(text.lastIndexOf("<") + 1) : text)
    .replace(/["<>]/g, "").trim();
  return { start, end, query };
}
export function recipientEmails(value: string) {
  return (value.match(/[^\s<>"(),;]+@[^\s<>"(),;]+/g) || []).map((v) => v.toLowerCase());
}
export function completeRecipient(value: string, caret: number, email: string) {
  const { start, end } = recipientSegment(value, caret);
  const before = value.slice(0, start) + (start ? " " : "");
  const tail = value.slice(end);
  const insert = before + email;
  return { value: insert + (tail || ", "), caret: insert.length + (tail ? 0 : 2) };
}
export function normalizeRecipients(value: string) {
  const parts: string[] = [];
  let offset = 0;
  while (offset < value.length) {
    const { end } = recipientSegment(value.slice(offset), 0);
    const part = value.slice(offset, offset + end).trim();
    if (part) parts.push(part);
    offset += end + 1;
  }
  return parts.join(", ");
}
