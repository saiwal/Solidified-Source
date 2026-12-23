// What CardFace (pinboard, showcase) and KanbanCard both read out of a card.
// Bodies are parsed with the composer's own parseTemplate so reader and writer
// can't drift; `template` is only a hint, so we fall back to sniffTemplate for
// cards authored before the field existed (and federated ones that never had it).

import type { Post } from "@utsukta/spa-core/types/post.types";
import { decodeEntities } from "@utsukta/spa-core/lib/bbcode";
import { normalizeMime } from "@utsukta/spa-core/lib/mimetypes";
import { parseTemplate, sniffTemplate, type CardTemplate, type TemplateFields } from "@/shared/editor/lib/cardTemplates";
import { excerptOf } from "@/shared/stream/feedviews/postExcerpt";

/** The card's source text. Stored bbcode is entity-encoded; other formats have
 *  no bbcode to parse, so they tease the text of the rendered body. */
export function cardSource(card: Post): string {
  return normalizeMime(card.mimetype) === "text/bbcode"
    ? decodeEntities(card.rawBody ?? card.body ?? "")
    : excerptOf(card, 600);
}

export function cardTemplate(card: Post, source: string): CardTemplate {
  return (card.template as CardTemplate) || sniffTemplate(source) || "freeform";
}

/** The card's type and its unpacked parts, for a full-size layout. Freeform
 *  unless the body really holds what the type needs — an edit elsewhere (classic
 *  UI, the source view) can break that — or when a content warning covers the
 *  rendered body, which showing the parts would step around. */
export function typedFields(card: Post): { template: CardTemplate; fields: Partial<TemplateFields> } {
  const freeform = { template: "freeform" as const, fields: {} };
  if (card.bodyNsfw || normalizeMime(card.mimetype) !== "text/bbcode") return freeform;
  const source = cardSource(card);
  const template = cardTemplate(card, source);
  const f = parseTemplate(source);
  const fits =
    template === "quote" ? !!f.quoteText
    : template === "definition" ? !!f.defTerm && !!f.defBody
    : template === "link" ? /^https?:\/\//i.test(f.linkUrl ?? "")
    : false;
  return fits ? { template, fields: f } : freeform;
}

/** First [img]/[zmg] URL in a bbcode body, if any. */
export function coverOf(body: string): string {
  return body.match(/\[z?img[^\]]*\](.*?)\[\/z?img\]/i)?.[1]?.trim() ?? "";
}

/** host + a shortened path, e.g. example.com/a/long/pa… — URL() so a malformed
 *  href degrades to the raw string rather than throwing. */
export function prettyUrl(url: string, max = 42): string {
  let s = url;
  try {
    const u = new URL(url);
    s = u.host.replace(/^www\./, "") + (u.pathname === "/" ? "" : u.pathname) + u.search;
  } catch { /* not a parseable URL — show it as typed */ }
  return s.length > max ? `${s.slice(0, max)}…` : s;
}
