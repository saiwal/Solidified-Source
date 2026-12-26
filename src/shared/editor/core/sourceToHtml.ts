import { SHARE_TOKEN, embedKey, sharePreviewUrl } from "../insert/embedTokens";
import { marked } from "marked";
// Side-effect import: registers ==highlight== / ~sub~ / ^sup^ on the singleton.
import "./markedExtended";
import DOMPurify from "dompurify";
import { bbcodeToHtml } from "@utsukta/spa-core/lib/bbcode";
import { bbText } from "@utsukta/spa-core/lib/bbcode-text";
import { apiFetch } from "@utsukta/spa-core/lib/fetch";
import { SCAN_RE, MATCH_RE, loadKatex } from "@utsukta/spa-core/lib/hydrateLatex";
import { emojify } from "@utsukta/spa-core/lib/emojify";
import { getEmojiMap } from "@utsukta/spa-core/store/emoji-store";
import { useEmojiAsImages } from "@utsukta/spa-core/store/emoji-as-images";
import type { MimeType } from "../types/editor.types";
import {
  protectBbcode, restoreBbcode, isBlockBbcode, encodeRaw, findTagEnd, editableBbcodeTag, isBlockEditable,
} from "./markdownProtect";

/** Convert source-format body to HTML for the WYSIWYG editor. */
export function sourceToHtml(body: string, mimetype: MimeType): string {
  const html =
    mimetype === "text/html" ? body :
    mimetype === "text/markdown" ? markdownToEditorHtml(body) :
    bbcodeToEditorHtml(body);
  return useEmojiAsImages()() ? emojify(html, getEmojiMap()) : html;
}

/**
 * A body ending in a block you type into (a list, table, plain quote, code) or
 * in a bare player (no caret position after it)
 * leaves the caret nowhere to go but inside it: bbcodeToHtml swallows the
 * newline after it and turndown trims it. An empty paragraph after it gives
 * the caret a line to land on, and serializes back to nothing, so the round
 * trip stays a fixed point. Locked embeds end in a ZWSP and never match.
 * Whole-document renders only — a single re-rendered line must not grow one.
 */
export const padTrailingBlock = (html: string) =>
  /(?:<\/(?:blockquote|pre|ul|ol|dl|table|h[1-6]|details|div|center)>|<\/(?:video|audio)>(?:<\/p>)?|<hr\s*\/?>)\s*$/i.test(html)
    ? `${html}<p><br></p>`
    : html;

/**
 * A body ending in a space (the reply's seeded "@{author} ") renders that
 * space at the end of a line, where the browser collapses it: the caret lands
 * before it and the first typed word sticks to the mention. A non-breaking
 * space survives. Whole-document seeds only, like padTrailingBlock.
 */
export const keepTrailingSpace = (src: string, html: string) =>
  / $/.test(src) ? html.replace(/ ?(<\/p>)?\s*$/, " $1") : html;

const escHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/**
 * Markdown for the WYSIWYG surface.
 *
 * A markdown body still carries bbcode — AttachmentBar inserts [img]/[zmg]/
 * [zrl], the card picker inserts [card=<id>], the submit path appends
 * [attachment] — and handing that to marked/Turndown destroys it. So bbcode is
 * lifted out first (markdownProtect.ts) and re-emitted here as non-editable
 * embeds carrying their own source, which htmlToSource reads back verbatim.
 *
 * Compact [share=<id>] / [card=<id>] tokens reuse the same embed shapes the
 * bbcode path uses, so hydrateShareEmbeds()/hydrateCardEmbeds() fill in their
 * previews here too without any extra wiring.
 */
function markdownToEditorHtml(body: string, inline = false): string {
  const { src: protectedSrc, raws } = protectBbcode(body);
  // Editable [center]/[spoiler] get a paragraph of their own, so their block
  // isn't nested in marked's <p> (the browser would split it). On a markdown
  // "> " line that would split the surrounding blockquote, so there they stay
  // locked embeds.
  const ownLine = new Set<string>();
  const src = inline ? protectedSrc : protectedSrc.replace(/^.*$/gm, (line) => /^\s*>/.test(line) ? line :
    line.replace(/\x01BB:(\d+)\x01/g, (m, i: string) => {
      const tag = editableBbcodeTag(raws[Number(i)] ?? "");
      if (!tag || !isBlockEditable(tag)) return m;
      ownLine.add(i);
      // The indentation keeps a nested one inside its list item.
      const pad = /^\s*/.exec(line)![0];
      return `\n\n${pad}${m}\n\n${pad}`;
    }));
  // breaks: a single newline is a line break, not a soft wrap. Markdown's own
  // rule (a blank line to end a paragraph) is wrong for this composer: the body
  // is converted to bbcode on save with preserve_lf, where "\n" *is* a break,
  // so one Enter has to mean one line — the same as in bbcode mode.
  const html = inline
    ? marked.parseInline(src, { breaks: true }) as string
    : (marked.parse(src, { breaks: true }) as string)
        .replace(/<p>(\x01BB:(\d+)\x01)<\/p>/g, (m, s: string, i: string) => (ownLine.has(i) ? s : m));

  return restoreBbcode(html, raws, (raw, i) => {
    const editTag = editableBbcodeTag(raw);
    if (editTag && (!isBlockEditable(editTag) || ownLine.has(String(i)))) return editableBbcodeHtml(raw, editTag);

    const share = SHARE_TOKEN.exec(raw);
    if (share) return compactShareEmbed(embedKey(share[1], share[2]));

    const card = /^\[card=(\d+)\]\s*\[\/card\]$/i.exec(raw);
    if (card) return compactCardEmbed(card[1]);

    // Block-level bbcode must not render as a block inside marked's <p>.
    const tag = isBlockBbcode(raw) ? "div" : "span";
    const cls = isBlockBbcode(raw) ? "bb-raw-embed bb-raw-block" : "bb-raw-embed";
    return `${ZWSP}<${tag} class="${cls}" data-bb-raw="${encodeRaw(raw)}" contenteditable="false">${renderShareHtml(raw)}</${tag}>${ZWSP}`;
  });
}

/**
 * Underline, colour, size, font, highlight, center, spoiler, [open] and a sized image
 * as ordinary editable formatting — the shape the toolbar itself inserts, so
 * markdownTurndown spells it back as the same bbcode. The content between the
 * tags is markdown again (and may hold more bbcode), rendered recursively.
 */
function editableBbcodeHtml(raw: string, tag: string): string {
  if (tag === "img" || tag === "zmg") return bbcodeToHtml(raw);
  if (tag === "list") return listHtml(raw);
  const open = /^\[[^\]]*\]/.exec(raw)![0];
  const inner = raw.slice(open.length, raw.length - `[/${tag}]`.length);
  if (tag === "spoiler" || tag === "open") {
    // bbcode.ts wraps a spoiler body in a <blockquote>, which turndown would
    // read back as "> "; the toolbar's <div> shape is the one that round-trips.
    const label = /^\[\w+=["']?(.*?)["']?\]$/i.exec(open)?.[1] || bbText()[tag];
    return `<details${tag === "open" ? ' class="bb-open"' : ""}><summary>${escHtml(label)}</summary><div>${markdownToEditorHtml(inner)}</div></details>`;
  }
  return bbcodeToHtml(`${open}\x02[/${tag}]`)
    .replace("\x02", markdownToEditorHtml(inner, tag !== "center"));
}

/** [list=a][li]…[/li][/list] (sub-lists inside the items) as an editable list, its text Markdown. */
function listHtml(raw: string): string {
  const open = /^\[list(?:=([^\]]*))?\]/i.exec(raw)!;
  const body = raw.slice(open[0].length, raw.length - "[/list]".length);
  let items = "";
  for (let at = body.indexOf("[li]"); at >= 0; at = body.indexOf("[li]", at)) {
    const end = findTagEnd(body, at, "li");
    if (end < 0) break;
    let text = body.slice(at + 4, end - "[/li]".length);
    let subs = "";
    for (let s = text.search(/\[list[=\]]/i); s >= 0; s = text.search(/\[list[=\]]/i)) {
      const e = findTagEnd(text, s, "list");
      if (e < 0) break;
      subs += listHtml(text.slice(s, e));
      text = text.slice(0, s) + text.slice(e);
    }
    items += `<li>${markdownToEditorHtml(text, true)}${subs}</li>`;
    at = end;
  }
  // bbcode.ts's own tag for the marker, whatever it stamps on it.
  const shell = bbcodeToHtml(`${open[0]}[*]\x02[/list]`);
  return shell.replace(/<li>\s*\x02\s*(<\/li>)?/, () => items);
}

// ---------------------------------------------------------------------------
// [share] protection
//
// Share blocks must survive WYSIWYG round-trips byte-for-byte — the rendered
// .bb-share card that bbcodeToHtml produces cannot be inverted by
// htmlToSource. So before conversion they are swapped for sentinels, and
// afterwards re-emitted as non-editable embeds that render the reshared
// content but map straight back to their bbcode in htmlToSource (via the
// data-share-id / data-share-raw attributes — the rendered children are
// display-only and ignored).
//
// Blocks are located with a depth-aware scan, not a non-greedy regex: nested
// reshares contain inner [/share] closers, and matching the first one would
// split the block and leave a stray outer [/share] behind.
// ---------------------------------------------------------------------------

// Zero-width spaces around the embed give the caret a landing spot on both
// sides of the non-editable element (otherwise text can only be typed before
// it when it sits at the edge of the contenteditable). htmlToSource strips
// them back out of text nodes.
const ZWSP = "\u200B";
const shareEmbed = (attrs: string, innerHtml: string) =>
  `${ZWSP}<div class="bb-share-embed" ${attrs} contenteditable="false">${innerHtml}</div>${ZWSP}`;

const renderShareHtml = (block: string) => {
  const html = DOMPurify.sanitize(bbcodeToHtml(block));
  return useEmojiAsImages()() ? emojify(html, getEmojiMap()) : html;
};

// Expanded blocks for compact [share=<id>] tokens, fetched once per id —
// re-seeds (tab switches, external body updates) then render synchronously.
const shareBlockCache = new Map<string, string>();

/**
 * Fetch and render the reshared content into any not-yet-hydrated compact
 * share embeds under `root`. Call after writing sourceToHtml output into the
 * contenteditable. Only mutates the embeds' display children — the bbcode
 * mapping lives in their attributes, so the body source is unaffected.
 */
export function hydrateShareEmbeds(root: HTMLElement): void {
  const pending = root.querySelectorAll<HTMLElement>(
    "[data-share-id][data-share-pending]",
  );
  pending.forEach(async (el) => {
    const id = el.getAttribute("data-share-id");
    if (!id) return;
    el.removeAttribute("data-share-pending");
    try {
      let block = shareBlockCache.get(id);
      if (!block) {
        const res = await apiFetch(sharePreviewUrl(id));
        const json = (await res.json()) as { success?: boolean; bbcode?: string };
        if (!json?.success || !json.bbcode) return;
        block = json.bbcode;
        shareBlockCache.set(id, block);
      }
      el.innerHTML = renderShareHtml(block);
    } catch {
      /* placeholder stays */
    }
  });
}

// ---------------------------------------------------------------------------
// [card] protection
//
// Only the compact compose-time [card=<id>] token: a stored card embed is a
// [share] block (see Concerns/EmbedsCards.php), so the share scan above
// already covers it. Same contract otherwise — the token becomes a sentinel
// before conversion, then a non-editable embed mapping back via data-card-id.
// ---------------------------------------------------------------------------

const cardEmbed = (attrs: string, innerHtml: string) =>
  `${ZWSP}<div class="bb-card-embed-wrap" ${attrs} contenteditable="false">${innerHtml}</div>${ZWSP}`;

// Expanded blocks for compact [card=<id>] tokens, fetched once per id.
const cardBlockCache = new Map<string, string>();

/**
 * Compact [share=<id>] / [card=<id>] tokens as non-editable embeds. Shared by
 * the bbcode and markdown branches so hydrateShareEmbeds()/hydrateCardEmbeds()
 * recognise them identically in both.
 */
export const compactShareEmbed = (id: string) => {
  const cached = shareBlockCache.get(id);
  return cached
    ? shareEmbed(`data-share-id="${id}"`, renderShareHtml(cached))
    : shareEmbed(
        `data-share-id="${id}" data-share-pending="1"`,
        `<div class="bb-share bb-share-compact">\u{1F501} ${bbText().sharedPost} #${id}</div>`,
      );
};

export const compactCardEmbed = (id: string) => {
  const cached = cardBlockCache.get(id);
  return cached
    ? cardEmbed(`data-card-id="${id}"`, renderShareHtml(cached))
    : cardEmbed(
        `data-card-id="${id}" data-card-pending="1"`,
        `<div class="bb-card-compact">\u{1F5C2}\uFE0F ${bbText().cardEmbed} #${id}</div>`,
      );
};

/**
 * Fetch and render the embedded card into any not-yet-hydrated compact card
 * embeds under `root`. Call after writing sourceToHtml output into the
 * contenteditable. Only mutates the embeds' display children — the bbcode
 * mapping lives in their attributes, so the body source is unaffected.
 */
export function hydrateCardEmbeds(root: HTMLElement): void {
  const pending = root.querySelectorAll<HTMLElement>(
    "[data-card-id][data-card-pending]",
  );
  pending.forEach(async (el) => {
    const id = el.getAttribute("data-card-id");
    if (!id) return;
    el.removeAttribute("data-card-pending");
    try {
      let block = cardBlockCache.get(id);
      if (!block) {
        const res = await apiFetch(`/spa/item/${id}/cardpreview`);
        const json = (await res.json()) as { success?: boolean; bbcode?: string };
        if (!json?.success || !json.bbcode) return;
        block = json.bbcode;
        cardBlockCache.set(id, block);
      }
      el.innerHTML = renderShareHtml(block);
    } catch {
      /* placeholder stays */
    }
  });
}

// ---------------------------------------------------------------------------
// Live LaTeX chips ($…$ / $$…$$)
//
// Mirrors the [share] embed approach above: a rendered KaTeX chip can't be
// inverted back to its $…$ source by htmlToSource, so the raw source is
// carried in a data-latex-raw attribute on a non-editable element and
// htmlToSource restores it verbatim (see unwrapLatexEmbeds in htmlToSource.ts).
// ---------------------------------------------------------------------------

const latexEmbed = (isBlock: boolean, raw: string, innerHtml: string) =>
  `${ZWSP}<${isBlock ? "div" : "span"} class="bb-latex-embed" data-latex-raw="${encodeURIComponent(raw)}" contenteditable="false">${innerHtml}</${isBlock ? "div" : "span"}>${ZWSP}`;

/**
 * Walks `root`'s text nodes (skipping code/pre/script/style/already-rendered
 * math) and replaces any $…$ / $$…$$ found with a rendered, non-editable
 * KaTeX chip — the WYSIWYG-editing counterpart to hydrateLatex() (which does
 * the same thing for already-published, read-only pages).
 */
export function hydrateLatexEmbeds(root: HTMLElement): void {
  if (!SCAN_RE.test(root.textContent ?? "")) return;

  void loadKatex().then((katex) => {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        const el = node.parentElement;
        if (el?.closest("code, pre, script, style, .katex")) return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      },
    });
    const targets: Text[] = [];
    let n: Node | null;
    while ((n = walker.nextNode())) targets.push(n as Text);

    for (const textNode of targets) {
      const text = textNode.textContent ?? "";
      MATCH_RE.lastIndex = 0;
      if (!MATCH_RE.test(text)) continue;

      const frag = document.createDocumentFragment();
      let last = 0;
      let m: RegExpExecArray | null;
      MATCH_RE.lastIndex = 0;
      while ((m = MATCH_RE.exec(text))) {
        if (m.index > last) frag.appendChild(document.createTextNode(text.slice(last, m.index)));
        const isBlock = m[1] !== undefined;
        const expr = (isBlock ? m[1] : m[2]) ?? "";
        let inner: string;
        try {
          inner = katex.renderToString(expr.trim(), {
            displayMode: isBlock,
            throwOnError: false,
            output: "html",
          });
        } catch {
          inner = m[0];
        }
        const wrap = document.createElement("div");
        wrap.innerHTML = latexEmbed(isBlock, m[0], inner);
        while (wrap.firstChild) frag.appendChild(wrap.firstChild);
        last = m.index + m[0].length;
      }
      if (last < text.length) frag.appendChild(document.createTextNode(text.slice(last)));
      textNode.replaceWith(frag);
    }
  });
}

/** End offset (exclusive) of the balanced [share]…[/share] block opening at `start`, or -1. */
function findShareEnd(s: string, start: number): number {
  const tokRe = /\[share[=\s]|\[\/share\]/gi;
  tokRe.lastIndex = start;
  let depth = 0;
  let t: RegExpExecArray | null;
  while ((t = tokRe.exec(s))) {
    if (t[0].toLowerCase() === "[/share]") {
      depth--;
      if (depth <= 0) return t.index + t[0].length;
    } else {
      depth++;
    }
  }
  return -1;
}

/**
 * Tags bbcodeToHtml() *resolves* rather than renders: the site placeholders,
 * and the observer/channel conditionals whose branches it picks between. In a
 * display pass that is the point; in the editor it is destruction — the round
 * trip would store the resolved text, so editing a post would silently replace
 * [sitename] with the hub's name and throw away the branch not taken.
 *
 * So they are lifted out before the conversion and put back as literal text:
 * the author sees the tag they typed, and htmlToSource hands it straight back.
 */
const LITERAL_RE =
  /\[(?:sitename|baseurl|observer\.[a-z]+)\]|\[(observer|channel)[=!][^\]]*\][\s\S]*?\[\/\1\]/gi;

function protectLiterals(src: string): { src: string; lits: string[] } {
  const lits: string[] = [];
  return {
    src: src.replace(LITERAL_RE, (m) => `\x01LIT:${lits.push(m) - 1}\x01`),
    lits,
  };
}

function bbcodeToEditorHtml(body: string): string {
  const raws: string[] = [];
  let src = "";
  let cursor = 0;

  const openRe = /\[share[=\s]/gi;
  let m: RegExpExecArray | null;
  while ((m = openRe.exec(body))) {
    const end = findShareEnd(body, m.index);
    if (end < 0) break; // unbalanced — leave the rest untouched

    src += body.slice(cursor, m.index);
    const block = body.slice(m.index, end);

    // Compact compose-time token [share=<id>][/share] — anything else
    // (full attribute blocks, nested trees) is preserved verbatim.
    const compact = SHARE_TOKEN.exec(block);
    if (compact) {
      src += `\x01SHARE:${embedKey(compact[1], compact[2])}\x01`;
    } else {
      raws.push(block);
      src += `\x01SHARERAW:${raws.length - 1}\x01`;
    }

    cursor = end;
    openRe.lastIndex = end;
  }
  src += body.slice(cursor);

  // Compact [card=<id>] tokens. Only this form needs protecting: a *stored*
  // card embed is a [share] block, already claimed by the scan above.
  src = src.replace(/\[card=(\d+)\]\s*\[\/card\]/gi, (_m, id) => `\x01CARD:${id}\x01`);

  // [zvideo]/[zaudio] render as a bare <video>/<audio>, which htmlToSource can
  // only spell back as [video]url[/video] — dropping the z (zid auth for
  // private media) and the poster. Keep the tag verbatim as a raw embed.
  src = src.replace(/\[z(video|audio)[^\]]*\][\s\S]*?\[\/z\1\]/gi, (block) => {
    raws.push(block);
    return `\x01MEDIARAW:${raws.length - 1}\x01`;
  });
  // [map] renders as an a.map-embed link, which htmlToSource would spell back
  // as [url] — the map lost on the first WYSIWYG edit. Keep it verbatim too;
  // RichEditor swaps the link for a live map preview (hydrateMapEmbeds).
  src = src.replace(/\[map=[^\]]*\]|\[map\](?:[^[]*\[\/map\])?/gi, (block) => {
    raws.push(block);
    return `\x01MEDIARAW:${raws.length - 1}\x01`;
  });

  // A named [quote=X] is a locked block, the same embed markdown mode gives
  // it: the reply's seeded quote stays verbatim, and the ZWSP after it gives
  // the caret a line below it. Unnamed [quote] stays editable — it is the
  // toolbar's plain quote, which markdown spells as an editable "> ".
  // Depth-aware, so a nested quote stays one block.
  let quoted = "";
  let qCursor = 0;
  const quoteRe = /\[quote=/gi;
  while ((m = quoteRe.exec(src))) {
    const end = findTagEnd(src, m.index, "quote");
    if (end < 0) break;
    raws.push(src.slice(m.index, end));
    quoted += src.slice(qCursor, m.index) + `\x01MEDIARAW:${raws.length - 1}\x01`;
    qCursor = end;
    quoteRe.lastIndex = end;
  }
  src = quoted + src.slice(qCursor);

  const { src: litSrc, lits } = protectLiterals(src);
  let html = bbcodeToHtml(litSrc);
  html = html.replace(/\x01LIT:(\d+)\x01/g, (_m, i) => lits[Number(i)] ?? "");

  html = html.replace(/\x01SHARE:(\d+(?:\/\w+)?)\x01/g, (_m, id) => compactShareEmbed(id));
  html = html.replace(/\x01SHARERAW:(\d+)\x01/g, (_m, i) => {
    const block = raws[Number(i)] ?? "";
    return shareEmbed(
      `data-share-raw="${encodeURIComponent(block)}"`,
      renderShareHtml(block),
    );
  });

  html = html.replace(/\x01CARD:(\d+)\x01/g, (_m, id) => compactCardEmbed(id));
  html = html.replace(/\x01MEDIARAW:(\d+)\x01/g, (_m, i) => {
    const raw = raws[Number(i)] ?? "";
    return `${ZWSP}<div class="bb-raw-embed bb-raw-block" data-bb-raw="${encodeRaw(raw)}" contenteditable="false">${renderShareHtml(raw)}</div>${ZWSP}`;
  });

  return html;
}
