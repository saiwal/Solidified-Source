import { shareToken } from "../insert/embedTokens";
import type { MimeType } from "../types/editor.types";
import {
  getStyle, styleBBCode, imgBBCode, mediaBBCode, listMarker, spoilerOpen,
  quoteAuthor, isQuoteLabel, preText,
} from "./elementBBCode";
import { htmlToMarkdown } from "./markdownTurndown";

/**
 * Convert WYSIWYG HTML to the chosen source format. `bbcodeFallback` false: a
 * Markdown body that is stored as typed, where bbcode would show literally —
 * what Markdown can't say is written as HTML instead (core/markup.ts's rule).
 */
export function htmlToSource(html: string, mimetype: MimeType, bbcodeFallback = true): string {
  const clean = unwrapLatexEmbeds(html);
  if (mimetype === "text/html") return clean;
  // The configured service restores protected bbcode verbatim and serializes
  // tables — a bare TurndownService destroys both. See markdownTurndown.ts.
  if (mimetype === "text/markdown") return htmlToMarkdown(plainSpaces(clean), bbcodeFallback);
  return htmlToBBCode(plainSpaces(clean));
}

/**
 * Contenteditable writes a space next to a tag, a line end or another space as
 * U+00A0, only to keep it visible. Those are ordinary spaces; one between two
 * words of the same text was typed on purpose and stays.
 */
const plainSpaces = (html: string) =>
  html.replace(/(?:&nbsp;|[ \u00a0])+/g, (run, at: number) => {
    const n = run.replace(/&nbsp;/g, " ").length;
    const edge = at === 0 || html[at - 1] === ">" || at + run.length === html.length || html[at + run.length] === "<";
    return n > 1 || edge ? " ".repeat(n) : run;
  });

// Rendered KaTeX chips (see hydrateLatexEmbeds in sourceToHtml.ts) can't be
// serialized by walking their children — katex.renderToString()'s internal
// markup isn't invertible. Swap each chip back for its original $…$ / $$…$$
// source text before any format-specific conversion runs.
const ZWSP = "\u200B";

function unwrapLatexEmbeds(html: string): string {
  if (!html.includes("data-latex-raw")) return html;
  const doc = new DOMParser().parseFromString(html, "text/html");
  doc.body.querySelectorAll<HTMLElement>("[data-latex-raw]").forEach((el) => {
    const raw = decodeURIComponent(el.getAttribute("data-latex-raw") ?? "");
    // Strip the zero-width caret anchors sourceToHtml placed on either side.
    const prev = el.previousSibling;
    if (prev?.nodeType === Node.TEXT_NODE && prev.textContent?.endsWith(ZWSP)) {
      prev.textContent = prev.textContent.slice(0, -1);
    }
    const next = el.nextSibling;
    if (next?.nodeType === Node.TEXT_NODE && next.textContent?.startsWith(ZWSP)) {
      next.textContent = next.textContent.slice(1);
    }
    el.replaceWith(document.createTextNode(raw));
  });
  return doc.body.innerHTML;
}

function htmlToBBCode(html: string): string {
  const doc = new DOMParser().parseFromString(html, "text/html");
  return nodeTobbcode(doc.body).trim();
}

// Block-level tags, for the line-joining rule in joinChildren(). Everything
// else is inline and simply concatenates.
//
// li/tr/th/td are absent on purpose: their parent's case walks them directly
// and supplies its own separators.
const BLOCK_TAGS =
  /^(?:div|p|h[1-6]|blockquote|pre|ul|ol|dl|table|hr|details|center)$/;

const isBrNode = (n: Node) =>
  n.nodeType === Node.ELEMENT_NODE && (n as Element).tagName.toLowerCase() === "br";

const isBlockNode = (n: Node | undefined) =>
  n?.nodeType === Node.ELEMENT_NODE && BLOCK_TAGS.test((n as Element).tagName.toLowerCase());

const isRawBlock = (n: Node | undefined) =>
  n?.nodeType === Node.ELEMENT_NODE && /^(?:bb-raw-embed bb-raw-block|bb-share-embed|bb-card-embed-wrap)$/.test((n as Element).className);

/**
 * A locked block embed (named quote, map, share, card…) sits between two zero-width caret anchors, with the
 * line breaks around it as plain <br>s. Drop the anchors and the <br> that ends
 * the embed's own line, or every edit adds a blank line on each side.
 */
function withoutAnchors(nodes: Node[]): Node[] {
  const out = nodes.filter((n, i) =>
    !(n.nodeType === Node.TEXT_NODE && n.textContent === "\u200B" && (isRawBlock(nodes[i - 1]) || isRawBlock(nodes[i + 1]))));
  return out.filter((n, i) => !(isBrNode(n) && isRawBlock(out[i - 1])));
}

/**
 * Serialize an element's children, giving every block child its own line.
 *
 * Contenteditable produces wildly different shapes for the same document —
 * Chrome wraps lines in <div>s (and often leaves the *first* line unwrapped),
 * Firefox separates them with <br>. Appending "\n" after each block, as this
 * used to, got both wrong: "a<div>b</div>" lost the break entirely (the two
 * lines merged), while an empty line — "<div><br></div>", the shape Chrome
 * emits for a blank line — produced two newlines, one from the <br> and one
 * from the block, so every blank line the user typed came back doubled.
 *
 * Instead: consecutive inline children form one line, each block child is one
 * line, and the lines are joined with a single "\n". A block's own trailing
 * <br> is filler the browser adds to keep an empty block visible, so it is
 * dropped rather than counted as a second break.
 */
function joinChildren(el: Element): string {
  // A quote's label is spelled by the quote itself; here it would only hide
  // that the <br> before it is next to a block.
  const nodes = withoutAnchors(Array.from(el.childNodes).filter((n) => n.nodeType !== Node.ELEMENT_NODE || !isQuoteLabel(n as Element)));
  if ((nodes[nodes.length - 1] as Element | undefined)?.tagName?.toLowerCase() === "br") nodes.pop();

  const lines: string[] = [];
  let inline = "";
  for (const [i, child] of nodes.entries()) {
    // A <br> before a block is the line's terminator, not a blank line — the
    // block boundary is already the break, and Chrome writes exactly this
    // shape when you turn a line into a heading below an unwrapped first line.
    // An authored blank line there is <br class="bb-blank"> (bbcodeToHtml's
    // newline pass marks it), which is the only way to tell the two apart:
    // the HTML is otherwise identical, and counting the plain one grew a blank
    // line above the block on every Enter. Straight *after* a block there is
    // no line for it to end: that one is a blank line.
    if (isBrNode(child) && isBlockNode(nodes[i + 1])) {
      if (isBlockNode(nodes[i - 1])) { lines.push(""); continue; }
      if (!(child as Element).classList?.contains("bb-blank")) continue;
    }
    if (isBlockNode(child)) {
      if (inline !== "") { lines.push(inline); inline = ""; }
      lines.push(nodeTobbcode(child));
    } else {
      inline += nodeTobbcode(child);
    }
  }
  if (inline !== "") lines.push(inline);
  return lines.join("\n");
}

// Direct <li> children only — a nested list's items belong to that list, and
// its own case picks them up. Filtering el.children rather than a
// ":scope > li" query keeps this working outside a browser (the test's DOM
// shim has no :scope support) and is the same walk either way.
const listItems = (el: Element) =>
  Array.from(el.children)
    .filter((c) => c.tagName.toLowerCase() === "li")
    .map((li) => `[*]${nodeTobbcode(li)}`)
    .join("\n");

const DL_TERM_CLASSES: [string, string][] = [
  ["b", "dl-terms-bold"],
  ["i", "dl-terms-italic"],
  ["u", "dl-terms-underline"],
  ["l", "dl-terms-large"],
  ["m", "dl-terms-monospace"],
  ["h", "dl-horizontal"],
];

function nodeTobbcode(node: Node): string {
  // Zero-width spaces are caret anchors around share chips (sourceToHtml) —
  // keep them out of the stored bbcode.
  if (node.nodeType === Node.TEXT_NODE)
    return (node.textContent ?? "").replace(/\u200B/g, "");

  const el = node as Element;

  // Share chips emitted by sourceToHtml — map straight back to their bbcode
  if (el.getAttribute) {
    const shareId = el.getAttribute("data-share-id");
    if (shareId) return shareToken(shareId);
    const shareRaw = el.getAttribute("data-share-raw");
    if (shareRaw) return decodeURIComponent(shareRaw);
    // Raw bbcode embeds ([zvideo]/[zaudio], see sourceToHtml) — verbatim.
    const bbRaw = el.getAttribute("data-bb-raw");
    if (bbRaw) return decodeURIComponent(bbRaw);
    // Compact card chips — a stored card embed is a share block, handled above.
    const cardId = el.getAttribute("data-card-id");
    if (cardId) return `[card=${cardId}][/card]`;
    // The [crypt] decrypt button (bbcode.ts's makeCryptHtml) — read the
    // payload straight back into bbcode, ignoring any child content, so a
    // WYSIWYG blur/save (onEditorBlur/onEditorInput in RichEditor.tsx) can
    // never replace the real ciphertext with the button's own placeholder
    // text ("🔒 Encrypted content"), which is what nodeTobbcode's generic
    // `default: children()` fallback would otherwise do.
    const cryptPayload = el.getAttribute("data-crypt-payload");
    if (cryptPayload !== null) return `[crypt]${cryptPayload}[/crypt]`;
  }

  const children = () => joinChildren(el);
  const tag = el.tagName?.toLowerCase();

  switch (tag) {
    case "b":
    case "strong":      return `[b]${children()}[/b]`;
    case "i":
    case "em":          return `[i]${children()}[/i]`;
    case "ins":
    case "u":           return `[u]${children()}[/u]`;
    case "sub":         return `[sub]${children()}[/sub]`;
    case "sup":         return `[sup]${children()}[/sup]`;
    case "s":
    case "strike":
    case "del":         return `[s]${children()}[/s]`;
    case "code":        return `[code]${children()}[/code]`;
    case "pre": {
      // Keep [code=lang] (bbcode.ts emits class="language-lang"): dropping it
      // turned a [code=mermaid] diagram back into plain code on the first
      // WYSIWYG edit. And bbcode.ts renders indentation as &nbsp; even inside
      // code, so map U+00A0 back or the stored source carries it.
      const lang = el.querySelector("code")?.className.match(/language-(\S+)/)?.[1];
      // Typed lines in a <pre> come as <br> (or Chrome's <div>s), which
      // textContent drops: a multi-line block was stored as one line.
      const body = preText(el).replace(/\u00a0/g, " ");
      return `[code${lang ? `=${lang}` : ""}]${body}[/code]`;
    }
    case "blockquote": {
      // A named quote is "<span class="bb-quote">X wrote:</span><blockquote>" —
      // the attribution can't live on the element itself.
      const author = quoteAuthor(el);
      return author ? `[quote=${author}]${children()}[/quote]` : `[quote]${children()}[/quote]`;
    }
    case "h1":          return `[h1]${children()}[/h1]`;
    case "h2":          return `[h2]${children()}[/h2]`;
    case "h3":          return `[h3]${children()}[/h3]`;
    case "h4":          return `[h4]${children()}[/h4]`;
    case "h5":          return `[h5]${children()}[/h5]`;
    case "h6":          return `[h6]${children()}[/h6]`;

    // <p> and <div> are the same thing here: one line of the document, which
    // joinChildren() has already separated from its siblings.
    case "p":
    case "div": {
      // [footer] renders as this div (bbcode.ts); without the class check the
      // generic div handling below would drop the tag on the first round trip.
      if (el.classList?.contains("wall-item-footer"))
        return `[footer]${children()}[/footer]`;
      if (el.classList?.contains("bb-summary"))
        return `[summary]${children()}[/summary]`;
      const align = getStyle(el, "text-align");
      const inner = children();
      return align === "center" ? `[center]${inner}[/center]` : inner;
    }

    case "br":  return "\n";
    case "hr":  return "[hr]";

    case "center": return `[center]${children()}[/center]`;

    case "a": {
      const href = el.getAttribute("href") ?? "";
      // …and the matching zrl link wrapper around a photo (see the img case).
      const tag = el.classList.contains("zrl") ? "zrl" : "url";
      return `[${tag}=${href}]${children()}[/${tag}]`;
    }

    case "img": return imgBBCode(el);

    case "video":
    case "audio": return mediaBBCode(el);

    case "ul": {
      // [checklist] renders as a <ul class="checklist"> of disabled
      // checkboxes (bbcode.ts bbChecklist); the plain [list] case below would
      // swallow both the class and the checked state.
      if (el.classList?.contains("checklist")) {
        const items = Array.from(el.children)
          .filter((c) => c.tagName.toLowerCase() === "li")
          .map((li) => {
            const box = li.querySelector("input");
            return `${box?.hasAttribute("checked") ? "[x]" : "[]"}${nodeTobbcode(li)}`;
          })
          .join("\n");
        return `[checklist]\n${items}\n[/checklist]`;
      }
      const items = listItems(el);
      return `[list]\n${items}\n[/list]`;
    }
    case "ol": {
      const items = listItems(el);
      return `[list=${listMarker(el)}]\n${items}\n[/list]`;
    }
    case "li":  return children();

    // [dl terms="..."] — the term styles ride in the <dl>'s classes
    // (bbcode.ts bbDl), so they have to be read back off it.
    case "dl": {
      const terms = DL_TERM_CLASSES
        .filter(([, cls]) => el.classList?.contains(cls))
        .map(([letter]) => letter)
        .join("");
      const body = Array.from(el.children)
        .map((c) => {
          const t = c.tagName.toLowerCase();
          if (t === "dt") return `\n[*=${nodeTobbcode(c)}]`;
          return t === "dd" ? nodeTobbcode(c) : "";
        })
        .join("");
      return `[dl${terms ? ` terms="${terms}"` : ""}]${body}\n[/dl]`;
    }

    case "table": {
      const rows = Array.from(el.querySelectorAll("tr"));
      const rowsStr = rows.map(row => {
        const cells = Array.from(row.children).map(cell => {
          const ct = cell.tagName.toLowerCase() === "th" ? "th" : "td";
          return `[${ct}]${nodeTobbcode(cell)}[/${ct}]`;
        }).join("");
        return `[tr]${cells}[/tr]`;
      }).join("\n");
      return `[table]\n${rowsStr}\n[/table]`;
    }
    // tr/th/td handled inside "table" above; fall through to children() for orphans
    case "tr":
    case "th":
    case "td":  return children();

    case "details": {
      // The rest of a [summary] post (bbSummary in bbcode.ts), not a [spoiler].
      if (el.classList.contains("bb-summary-full")) return children();
      // <summary> serializes to "" (case below), so children() drops it for us
      // while still giving the body's block children their own lines.
      //
      // bbSpoilerTag() (bbcode.ts) wraps a spoiler's body in a <blockquote>
      // purely as presentation. Serializing that as an authored [quote] made
      // the tag pile up on every WYSIWYG round trip — the same failure the
      // summary label hit, see the comment above bbSpoilerTag().
      const wrapper = Array.from(el.children).find(
        (c) => c.tagName.toLowerCase() === "blockquote",
      );
      const bodyParts = wrapper && el.children.length === 2 ? joinChildren(wrapper) : children();
      const open = spoilerOpen(el);
      return `${open}${bodyParts}[/${open.slice(1).replace(/[=\]].*$/, "")}]`;
    }
    case "summary": return "";

    // <font> is what execCommand emits with styleWithCSS off (and <mark> what
    // the highlight button leaves behind) — both are the same four pickers.
    case "font":
    case "mark": return styleBBCode(el, children()) ?? children();

    case "span": {
      // The label in front of a named blockquote is consumed by that
      // blockquote's own case — emitting it too would duplicate the author.
      if (isQuoteLabel(el)) return "";
      return styleBBCode(el, children()) ?? children();
    }

    case "body": return children();
    default:     return children();
  }
}
