import type { MimeType } from "../types/editor.types";
import type { Attachment } from "./types";

/**
 * bbcode alt attribute, in the ONLY double-quoted form core understands:
 * bb_imgoptions() (include/bbcode.php) reads alt='…' or alt=&quot;…&quot; and
 * silently drops a raw alt="…" — which this editor used to emit, so alt text
 * vanished server-side and grew a pair of literal quotes on every WYSIWYG
 * round-trip here. &quot; over ' because alt text contains apostrophes.
 */
export function bbAlt(alt: string): string {
  // '[' / ']' end the tag; a literal quote would end the attribute.
  const clean = alt.replace(/[[\]]/g, "").replace(/&quot;|"/g, "'").replace(/\s+/g, " ").trim();
  return `alt=&quot;${clean}&quot;`;
}

/** Reads an alt attribute out of an [img …] tag's attribute string. */
export function readAlt(attrs: string): string {
  const m = /alt=(?:&quot;(.*?)&quot;|"([^"]*)"|'([^']*)')/i.exec(attrs);
  return m ? (m[1] ?? m[2] ?? m[3] ?? "") : "";
}

// Matches [img]url[/img] and [img <attrs>]url[/img]
const IMG_RE = /\[img(?:\s+([^\]]*))?\](.+?)\[\/img\]/gi;
// The photo and media forms insertBBCode() emits.
const PHOTO_RE = /\[zrl=([^\]]+)\]\[zmg=([^\]]+)\](.*?)\[\/zmg\]\[\/zrl\]/gi;
const MEDIA_RE = /\[z?(video|audio)(?:\s+poster='([^']*)')?\](.+?)\[\/z?\1\]/gi;

const htmlAttr = (s: string) => s.replace(/&(?!\w+;)/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
const mdAlt = (s: string) => s.replace(/[[\]]/g, "");
const htmlImg = (url: string, alt: string) => `<img src="${url}"${alt ? ` alt="${htmlAttr(alt)}"` : ""} />`;

/**
 * Converts an attachment's bbcode to the body's format. `bbcodeFallback`
 * (EditorCapabilities) false: a Markdown body stored as typed (article, wiki…),
 * where bbcode would be published as literal text, so photos and media become
 * Markdown/HTML. [attachment] tags stay: the server reads them in any format.
 */
export function bbcodeToInsert(bbcode: string, mime: MimeType, bbcodeFallback = true): string {
  if (mime === "text/bbcode") return bbcode;

  // text/plain has no markup at all — anything else would be inserted
  // literally, so fall back to the bare URL.
  if (mime === "text/plain") {
    return bbcode
      .replace(PHOTO_RE, (_m, _page, url: string) => url)
      .replace(MEDIA_RE, (_m, _tag, _poster, url: string) => url)
      .replace(IMG_RE, (_m, _attrs, url: string) => url);
  }

  const md = mime === "text/markdown";
  const img = (url: string, alt: string) => md ? `![${mdAlt(alt)}](${url})` : htmlImg(url, alt);
  if (!md || !bbcodeFallback) {
    bbcode = bbcode
      .replace(PHOTO_RE, (_m, page: string, url: string, alt: string) =>
        md ? `[${img(url, alt)}](${page})` : `<a href="${page}">${img(url, alt)}</a>`)
      .replace(MEDIA_RE, (_m, tag: string, poster: string | undefined, url: string) =>
        `<${tag} src="${url}"${poster ? ` poster="${poster}"` : ""} controls="" preload="none" style="max-width:100%"></${tag}>`);
  }
  return bbcode.replace(IMG_RE, (_m, attrs: string | undefined, url: string) => img(url, readAlt(attrs ?? "")));
}

/**
 * Append inserted bbcode on its own line.
 *
 * The separator is skipped when the body is empty or already ends in a
 * newline: every composer used to append "\n" unconditionally, so inserting
 * into an empty composer produced "\n[zmg…]" — a leading <br>, i.e. a blank
 * line above the image — and inserting after a paragraph break produced two.
 */
export function appendInsert(body: string, bbcode: string): string {
  return body === "" || body.endsWith("\n") ? body + bbcode : body + "\n" + bbcode;
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Rewrites the alt text of an attachment image that was already inserted into
 * the body (Insert snapshots the alt at click time — editing it afterwards
 * must patch the body too). The image is located by its unique insertUrl; a
 * body without a match is returned unchanged.
 */
export function patchInsertedAlt(body: string, att: Attachment): string {
  const url = att.insertUrl;
  if (!url) return body;
  const esc = escapeRe(url);
  // '[' and ']' would terminate the bbcode tag; '"' would terminate the attr.
  const alt = (att.altText ?? "").trim().replace(/[[\]"]/g, "");

  // Every form, whatever the format: a Markdown body can hold all three. The
  // URL is unique to this attachment, so only its own image matches.
  body = body
    .replace(new RegExp(`!\\[[^\\]]*\\]\\(${esc}\\)`, "g"), () => `![${alt}](${url})`)
    .replace(new RegExp(`<img\\b[^>]*\\ssrc="${esc}"[^>]*>`, "gi"), (tag) => {
      const bare = tag.replace(/\s+alt="[^"]*"/i, "");
      return alt ? bare.replace(/^<img/i, () => `<img alt="${htmlAttr(alt)}"`) : bare;
    });

  // bbcode — photo form: [zmg=url]label[/zmg]; the label doubles as alt text
  // and falls back to the filename, mirroring insertBBCode.
  body = body.replace(
    new RegExp(`\\[zmg=${esc}\\].*?\\[/zmg\\]`, "gi"),
    () => `[zmg=${url}]${alt || att.filename}[/zmg]`,
  );
  // bbcode — upload form: [img]url[/img] with optional attributes (width from
  // the resize popup must survive, so only the alt attribute is swapped out).
  body = body.replace(
    new RegExp(`\\[([zi])mg([^\\]]*)\\]${esc}\\[/[zi]mg\\]`, "gi"),
    (_m, tag: string, attrs: string) => {
      let a = attrs.replace(/\s*alt=(&quot;.*?&quot;|"[^"]*"|'[^']*')/i, "").trim();
      if (alt) a = a ? `${a} ${bbAlt(alt)}` : bbAlt(alt);
      return a ? `[${tag}mg ${a}]${url}[/${tag}mg]` : `[${tag}mg]${url}[/${tag}mg]`;
    },
  );
  return body;
}

/**
 * Embed tags for ready videos the user never clicked Insert on — appended on
 * submit, since without one the video (and its poster) only ever shows as an
 * [attachment] file chip. Classic core's wall_attach inserts [zvideo] itself;
 * this is the same default. A video already in the body is left alone.
 */
export function missingVideoEmbeds(
  body: string,
  atts: readonly Attachment[],
  insertBBCode: (id: string) => string,
): string {
  return atts
    .filter((a) => a.status === "ready" && a.isVideo && a.insertUrl && !body.includes(a.insertUrl))
    .map((a) => insertBBCode(a.id))
    .join("\n");
}

/**
 * Swaps the poster on an already-inserted video of this attachment: the
 * [zvideo] tag, or the <video> bbcodeToInsert wrote for an HTML/stored-Markdown body.
 */
export function patchInsertedPoster(body: string, att: Attachment): string {
  const url = att.insertUrl;
  if (!url) return body;
  const tag = att.posterUrl
    ? `[zvideo poster='${att.posterUrl}']${url}[/zvideo]`
    : `[zvideo]${url}[/zvideo]`;
  return body.replace(new RegExp(`\\[zvideo[^\\]]*\\]${escapeRe(url)}\\[/zvideo\\]`, "gi"), () => tag)
    .replace(new RegExp(`<video\\b[^>]*\\ssrc="${escapeRe(url)}"[^>]*>`, "gi"), (open) => {
      const bare = open.replace(/\s+poster="[^"]*"/i, "");
      return att.posterUrl ? bare.replace(/^<video/i, () => `<video poster="${att.posterUrl}"`) : bare;
    });
}
