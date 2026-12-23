// A content list's settings. In a webpage's text the list is an ordinary link
// whose #fragment carries them, with the heading as its text: it survives every
// format, and where nothing expands it (classic themes) it is still a useful
// link. Pure (config.test.ts).
export const LIST_TYPES = ["article", "webpage", "card", "event", "post"] as const;
export type ListType = (typeof LIST_TYPES)[number];
export const LIST_ORDERS = ["new", "old", "title", "upcoming"] as const;
export const LIST_LOOKS = ["list", "thumbs", "tiles"] as const;

export interface ListConfig {
  title: string;
  types: ListType[];
  topic: string;
  order: (typeof LIST_ORDERS)[number];
  count: number;
  look: (typeof LIST_LOOKS)[number];
}

const oneOf = <T extends string>(all: readonly T[], v: unknown, or: T): T => (all.includes(v as T) ? (v as T) : or);

/** Whatever was stored or typed, made valid. */
export function listConfig(c: Record<string, unknown>): ListConfig {
  const types = LIST_TYPES.filter((k) => Array.isArray(c.types) && c.types.includes(k));
  const order = oneOf(LIST_ORDERS, c.order, "new");
  return {
    title: String(c.title ?? "").trim(),
    types: types.length ? types : ["article"],
    topic: String(c.topic ?? "").trim().replace(/^#/, ""),
    // "Upcoming" means something for events alone.
    order: order === "upcoming" && types.join() !== "event" ? "new" : order,
    count: Math.min(20, Math.max(1, Number(c.count) || 5)),
    look: oneOf(LIST_LOOKS, c.look, "list"),
  };
}

const MARK = "#hz-list&";
const PAGE: Record<ListType, string> = { article: "articles", webpage: "channel", card: "cards", event: "cal", post: "channel" };

export function listHref(origin: string, nick: string, c: ListConfig): string {
  const page = c.types.length === 1 ? PAGE[c.types[0]] : "channel";
  const q = new URLSearchParams({ types: c.types.join("."), topic: c.topic, order: c.order, count: String(c.count), look: c.look });
  // * and _ would be markdown.
  return `${origin}/${page}/${nick}${MARK}${q.toString().replace(/\*/g, "%2A").replace(/_/g, "%5F")}`;
}

/** The list a link stands for, or null for any other link. */
export function listFromLink(href: string, text: string): ListConfig | null {
  const i = href.indexOf(MARK);
  if (i < 0) return null;
  const q = Object.fromEntries(new URLSearchParams(href.slice(i + MARK.length)));
  return listConfig({ ...q, types: (q.types ?? "").split("."), title: text });
}
