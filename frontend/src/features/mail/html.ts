import type { Attachment } from "../../shared/types";
import { attachmentURL } from "./AttachmentPreview";
const tags = new Set(
  "p div span br hr b strong i em u s strike blockquote pre code ul ol li a img table thead tbody tfoot tr td th h1 h2 h3 h4 h5 h6 sub sup".split(
    " ",
  ),
);
const blocked = new Set(
  "head script style template svg math iframe object embed form".split(" "),
);
export function escapeHTML(s: string) {
  return s.replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ]!,
  );
}
export function plainHTML(s: string) {
  return escapeHTML(s).replace(/\r\n?|\n/g, "<br>");
}
export function cleanHTML(
  source: string,
  resolveImage: (src: string) => string | null = () => null,
  mode: "display" | "editor" | "paste" = "display",
): string {
  const template = document.createElement("template");
  template.innerHTML = source;
  const output = document.createElement("div");
  const walk = (node: Node, parent: HTMLElement, preserveLines: boolean) => {
    if (node.nodeType === Node.TEXT_NODE) {
      const value = node.textContent || "";
      if (mode === "display" || !value.includes("\n") || parent.closest("pre")) {
        parent.append(value);
      } else if (parent.matches("table, thead, tbody, tfoot, tr, ol, ul") && !value.trim()) {
        // Whitespace between structural children does not form a line of content.
        return;
      } else if (preserveLines) {
        // The editor uses pre-wrap. Mail readers render an ordinary LF as a space.
        value.split("\n").forEach((line, index) => {
          if (index) parent.appendChild(document.createElement("br"));
          parent.append(line);
        });
      } else {
        parent.append(value.replace(/[ \t]*\n[\n \t]*/g, " "));
      }
      return;
    }
    if (!(node instanceof Element)) return;
    const tag = node.tagName.toLowerCase();
    if (blocked.has(tag)) return;
    const style = mode !== "display" && node instanceof HTMLElement ? node.style : undefined;
    const whiteSpace = style?.whiteSpace;
    const childLines = whiteSpace && /^(normal|nowrap|pre|pre-line|pre-wrap|break-spaces)$/.test(whiteSpace)
      ? !["normal", "nowrap"].includes(whiteSpace)
      : preserveLines;
    if (!tags.has(tag)) {
      node.childNodes.forEach((c) => walk(c, parent, childLines));
      return;
    }
    const el = document.createElement(tag);
    const quote = node.getAttribute("data-mail-quote");
    if (quote === "block" || quote === "tail")
      el.setAttribute("data-mail-quote", quote);
    if (tag === "a") {
      const href = node.getAttribute("href") || "";
      if (/^(https?:\/\/|mailto:)/i.test(href)) {
        el.setAttribute("href", href);
        el.setAttribute("target", "_blank");
        el.setAttribute("rel", "noopener noreferrer");
      }
    }
    if (tag === "img") {
      const src = resolveImage(node.getAttribute("src") || "");
      if (!src) {
        const label = document.createElement("span");
        label.className = "image-placeholder";
        label.textContent =
          node.getAttribute("alt") || "Изображение недоступно";
        parent.appendChild(label);
        return;
      }
      el.setAttribute("src", src);
      el.setAttribute(
        "alt",
        node.getAttribute("alt") || "Изображение в письме",
      );
      el.setAttribute("referrerpolicy", "no-referrer");
    }
    for (const key of ["colspan", "rowspan"]) {
      const value = node.getAttribute(key) || "";
      if ((tag === "td" || tag === "th") && /^\d{1,3}$/.test(value))
        el.setAttribute(key, value);
    }
    parent.appendChild(el);
    let content = el;
    if (tag === "span" && style) {
      // Editors and clipboards often express toolbar formatting as CSS on spans.
      const marks = [];
      if (style.fontWeight === "bold" || Number(style.fontWeight) >= 600) marks.push("strong");
      if (/^(italic|oblique)/.test(style.fontStyle)) marks.push("em");
      if (style.textDecorationLine.includes("underline")) marks.push("u");
      if (style.textDecorationLine.includes("line-through")) marks.push("s");
      for (const mark of marks) content = content.appendChild(document.createElement(mark));
    }
    node.childNodes.forEach((c) => walk(c, content, childLines));
  };
  template.content.childNodes.forEach((n) => walk(n, output, mode === "editor"));
  return output.innerHTML;
}
export function resolveInline(
  src: string,
  files: Attachment[],
  messageId?: string,
) {
  if (!src.toLowerCase().startsWith("cid:")) return null;
  let cid = src.slice(4);
  try {
    cid = decodeURIComponent(cid);
  } catch {
    /* Keep malformed CID literal. */
  }
  const a = files.find(
    (a) => a.contentId?.replace(/^<|>$/g, "") === cid.replace(/^<|>$/g, ""),
  );
  if (!a || !/^image\/(png|jpeg|gif|webp|bmp)$/i.test(a.contentType))
    return null;
  if (a.data) return `data:${a.contentType};base64,${a.data}`;
  return messageId ? attachmentURL(messageId, a.id) + "/preview/content" : null;
}
