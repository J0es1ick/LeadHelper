export interface MailWriting {
  greeting: string;
  signature: string;
  newMessages: boolean;
  replies: boolean;
}
export function defaultMailWriting(name: string): MailWriting {
  return { greeting: "Здравствуйте!", signature: "С уважением,\n" + name.trim(), newMessages: true, replies: false };
}
export function writingPartHTML(text: string, kind: "greeting" | "signature") {
  if (!text.trim()) return "";
  const escaped = text.trim().replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
  return `<div data-mail-writing="${kind}">${escaped.replace(/\r?\n/g,"<br>")}</div>`;
}
export function composeOpening(html: string, preferences: MailWriting, mode: "new" | "reply" | "draft") {
  if (mode === "draft" || !(mode === "new" ? preferences.newMessages : preferences.replies)) return html;
  const greeting = writingPartHTML(preferences.greeting, "greeting");
  const signature = writingPartHTML(preferences.signature, "signature");
  // Replies and forwards keep their quote below the new message and signature.
  const body = '<p data-compose-body="true"><br></p>';
  return mode === "new"
    ? greeting + (html || body) + signature
    : greeting + body + signature + (html ? '<p><br></p>' + html : "");
}
