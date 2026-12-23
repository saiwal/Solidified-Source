// The compact embed token, [share=<id>]options[/share] / [card=<id>][/card],
// expanded by the server on save (Concerns/EmbedsItems.php). Options: the view
// (summary | excerpt; none = everything) and `own`, the author's go-ahead for
// copying their own restricted item. In the editor an embed's id carries the
// view as "12/summary". Pure (embedTokens.test.ts).
export type EmbedView = "" | "summary" | "excerpt";

/** A whole compact share token; 1 = item id, 2 = view. */
export const SHARE_TOKEN = /^\[share=(\d+)\]\s*(summary|excerpt|)\s*\[\/share\]$/i;

export const embedKey = (id: string, view?: string) => (view ? `${id}/${view.toLowerCase()}` : id);
export const shareToken = (key: string) => {
  const [id, view = ""] = key.split("/");
  return `[share=${id}]${view}[/share]`;
};
export const sharePreviewUrl = (key: string) => {
  const [id, view] = key.split("/");
  return `/spa/item/${id}/sharepreview${view ? `?as=${view}` : ""}`;
};

const each = (body: string, ids: number[], fn: (tag: string, id: number, inner: string) => string) =>
  body.replace(/\[(share|card)=(\d+)\]([^[]*)\[\/\1\]/gi, (m, tag: string, id: string, inner: string) =>
    ids.includes(Number(id)) ? fn(tag, Number(id), inner) : m);

export const markOwn = (body: string, ids: number[]) =>
  each(body, ids, (tag, id, inner) => `[${tag}=${id}]${inner.trim() ? inner.trim() + " " : ""}own[/${tag}]`);

export const linkInstead = (body: string, items: { id: number; title: string; url: string }[]) =>
  each(body, items.map((i) => i.id), (_t, id) => {
    const it = items.find((i) => i.id === id)!;
    return `[zrl=${it.url}]${it.title.replace(/[[\]]/g, "")}[/zrl]`;
  });
