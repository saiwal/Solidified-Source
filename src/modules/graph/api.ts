// API: /spa/links/* — see packages/spa-core/php/Api/Handlers/Links.php.
import { apiFetch, apiError } from "@utsukta/spa-core/lib/fetch";

export type NodeType = "post" | "article" | "card" | "webpage" | "wiki" | "note" | "missing" | "tag" | "category";
export interface GraphNode {
  id: string;
  type: NodeType;
  title: string;
  /** null for a missing [[Title]] (nothing to open yet). */
  url: string | null;
  /** The owner's unpublished draft (owner's own graph only). */
  draft?: boolean;
}
/** kind "tag": item → the hashtag/category it carries; absent = a real link. */
export interface GraphEdge { source: string; target: string; kind?: "tag" }
export interface Graph { nodes: GraphNode[]; edges: GraphEdge[] }

/** What items are; tags and categories are what they carry (TERM_TYPES). */
export const ITEM_TYPES: NodeType[] = ["wiki", "article", "card", "webpage", "note", "post", "missing"];
export const TERM_TYPES: NodeType[] = ["tag", "category"];
export const NODE_TYPES: NodeType[] = [...ITEM_TYPES, ...TERM_TYPES];

// Categories, so raw palette colours (CLAUDE.md "Colour tokens"). Okabe–Ito,
// the colour-blind-safe set; its yellow is skipped (vanishes on light themes),
// and the two blues differ in lightness, not just hue.
export const TYPE_COLOR: Record<NodeType, string> = {
  wiki: "#0072B2", article: "#56B4E9", card: "#E69F00", webpage: "#D55E00",
  note: "#009E73", post: "#CC79A7", missing: "#999999",
  // Past Okabe–Ito's seven: mid-lightness so both read on light and dark
  // themes; their shapes (plus, pentagon) carry the difference anyway.
  tag: "#8E6BBF", category: "#6B8E23",
};

async function get<T>(path: string): Promise<T> {
  const res = await apiFetch(path);
  if (!res.ok) throw await apiError(res);
  const json = await res.json();
  return (json.data ?? json) as T;
}

export const fetchGraph = (nick: string) =>
  get<Graph>(`/spa/links/graph?nick=${encodeURIComponent(nick)}`);

export const fetchBacklinks = (path: string) =>
  get<{ node: GraphNode | null; from: GraphNode[] }>(`/spa/links/backlinks?path=${encodeURIComponent(path)}`);

/** An item that uses one of your files. "block" is a webpage block. */
export interface UsageItem { id: string; type: "post" | "article" | "card" | "webpage" | "wiki" | "note" | "block"; title: string; url: string | null; draft: boolean; edited: string }
/** total = files looked at (a folder counts what's in it); files = only those in use. */
export interface Usage { total: number; files: { hash: string; name: string; count: number }[]; items: UsageItem[] }

/** Where your own files are used. A selection goes by POST: its hashes outgrow a URL. */
export async function fetchUsage(hashes: string[]): Promise<Usage> {
  if (hashes.length === 1) return get<Usage>(`/spa/links/usage?hash=${encodeURIComponent(hashes[0])}`);
  const res = await apiFetch("/spa/links/usage", { method: "POST", body: JSON.stringify({ hashes }) });
  if (!res.ok) throw await apiError(res);
  return (await res.json()).data as Usage;
}

export const resolveTitle = (nick: string, title: string) =>
  get<{ url: string | null }>(`/spa/links/resolve?nick=${encodeURIComponent(nick)}&title=${encodeURIComponent(title)}`);
