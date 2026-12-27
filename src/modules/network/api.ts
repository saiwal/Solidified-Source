import type { Post } from "@utsukta/spa-core/types/post.types";
import { mapActivitiesYielding } from "@utsukta/spa-core/lib/activity.mapper";
import { apiFetch } from "@utsukta/spa-core/lib/fetch";
import { resolveRange, rangeToDbegin, type SortOrder, type SortRange } from "@/shared/stream/filters";
import { savePosts } from "@utsukta/spa-core/lib/message-store";
const HIDDEN_VERBS = new Set(['Like', 'Dislike', 'Announce', 'Accept', 'Reject', 'TentativeAccept']);

function shouldDisplay(a: any): boolean {
  if (a.verb === 'Add' || a.verb === 'Remove') return false;
  if (a.flags?.includes('notshown')) return false;
  if (a.obj_type === 'Answer') return false;
  const isThreadTop = a.mid === a.message_top;
  if (HIDDEN_VERBS.has(a.verb) && !isThreadTop) return false;
  return true;
}

export interface Author {
  name: string;
  address: string;
  url: string;
  photo: { src: string; mimetype: string };
}

export interface Item {
  uuid: string;
  mid: string;
  parent_mid: string;
  thr_parent: string;
  created: string;
  edited: string;
  title: string;
  body: string;
  verb: string;
  obj_type: string;
  like_count: number;
  dislike_count: number;
  announce_count: number;
  comment_count: number;
  item_private: number;
  item_thread_top: number;
  item_unseen: number;
  iid: number;
  profile_uid: number;
  flags: string[];
  author: Author;
  permalink: string;
  viewer_liked: boolean;
  viewer_disliked: boolean;
  viewer_repeated: boolean;
}

export interface Reactor {
  name: string;
  address: string;
  url: string;
  photo: string;
  created: string;
}

export interface ReactionCounts {
  like_count: number;
  dislike_count: number;
  announce_count: number;
}
export type NetworkParams = {
  start?: number;
  order?: SortOrder;
  search?: string;
  tag?: string;
  lang?: string;
  cat?: string;
  verb?: string;
  file?: string;
  gid?: number;
  cid?: number;
  xchan?: string;
  forums?: 1;
  net?: string;
  pf?: 1;
  star?: 1;
  liked?: 1;
  conv?: 1;
  dm?: 1;
  event?: 1;
  poll?: 1;
  spam?: 1;
  unseen?: 1;
  nouveau?: 1;
  cmin?: number;
  cmax?: number;
  dend?: string;
  dbegin?: string;
};
export function parseNetworkParams(params: Record<string, string | string[] | undefined>): NetworkParams {
  const p: NetworkParams = {};
  const order = params.order ? (String(params.order) as SortOrder) : "created";
  if (order !== "created") p.order = order;
  if (params.search) p.search = String(params.search);
  if (params.tag)    p.tag    = String(params.tag);
  if (params.lang)   p.lang   = String(params.lang);
  if (params.file)   p.file   = String(params.file);
  if (params.star  === "1") p.star  = 1;
  if (params.pf    === "1") p.pf    = 1;
  if (params.conv  === "1") p.conv  = 1;
  if (params.dm    === "1") p.dm    = 1;
  if (params.event === "1") p.event = 1;
  if (params.poll  === "1") p.poll  = 1;
  if (params.rss   === "1") p.net   = "rss";
  if (params.forums === "1") p.forums = 1;
  if (params.unseen === "1") p.unseen = 1;
  if (params.dbegin) p.dbegin = String(params.dbegin);
  // `range` is a UI-only param: map it to the window the API understands, but
  // never override an explicit date range set in the sidebar filter widget.
  else p.dbegin = rangeToDbegin(resolveRange(order, params.range as SortRange));
  if (params.dend)   p.dend   = String(params.dend);
  if (params.cmin)   p.cmin   = Number(params.cmin);
  if (params.cmax)   p.cmax   = Number(params.cmax);
  if (params.cid)    p.cid    = Number(params.cid);
  if (params.gid)    p.gid    = Number(params.gid);
  return p;
}

export type AclConnection = {
  type: 'c' | 'g';
  name: string;
  nick: string;
  id: string | number;
  xid: string;
  link: string;
  photo?: string;
  /** core emits 'abook-self' for your own channel. */
  self?: string;
};
export type AclEntry = {
  type: 'c' | 'g';
  name: string;
  nick: string;
  id: string | number;
  xid: string;
  link: string;
  photo?: string;
  /** core emits 'abook-self' for your own channel. */
  self?: string;
};

export type AclSearchParams = {
  search?: string;
  // 'a' = abook-only autocomplete. Unlike 'c' it never merges the whole xchan
  // table in (Acl.php: `if(count($r) < 100 && $type == 'c')`, no LIMIT).
  type?: '' | 'a' | 'c' | 'g' | 'm';
  count?: number;
};

/** decodeURIComponent, but never throws on a hash that isn't valid encoding. */
function decodeXid(xid: string): string {
  try { return decodeURIComponent(xid); } catch { return xid; }
}

export async function fetchConnections(params: AclSearchParams = {}): Promise<AclConnection[]> {
  const qs = new URLSearchParams();
  if (params.search) qs.set('search', params.search);
  if (params.type)   qs.set('type', params.type);
  qs.set('count', String(params.count ?? 100));
  // Session/permission-dependent results (e.g. type "m" is filtered per-viewer
  // by post_mail grants) — never let the browser HTTP cache serve a stale copy.
  const res = await fetch(`/acl?${qs.toString()}`, { credentials: 'include', cache: 'no-store' });
  if (!res.ok) return [];
  const data = await res.json();
  const items: AclConnection[] = data.items ?? [];
  // Two fixups on the way out:
  // - xid: core urlencodes the hash in /acl output (Acl.php: $g['hash'] =
  //   urlencode(...)) and decodes it again in its own widget (view/js/acl.js).
  //   For zot6 base64url hashes that's a no-op, but an ActivityPub xchan_hash is
  //   the actor URL — left encoded it matches no contact, and its %XX escapes
  //   blow up Activity::map_acl()'s vsprintf when the ACL is federated.
  // - photo: core marks groups/profiles/forums with a placeholder image path that
  //   doesn't resolve under the SPA origin — drop it so consumers render their
  //   icon fallback instead of a broken <img>.
  return items.map((c) => ({
    ...c,
    xid: decodeXid(c.xid),
    photo: c.photo?.endsWith('twopeople.png') ? undefined : c.photo,
  }));
}

/** Which of these comma-joined mention addresses are groups (forums, Lemmy communities). */
export async function fetchMentionedGroups(addrs: string): Promise<string[]> {
  const res = await fetch(`/spa/xchan?groups=${encodeURIComponent(addrs)}`, { credentials: 'include' });
  if (!res.ok) return [];
  const { data } = await res.json();
  return Array.isArray(data) ? data : [];
}

/** Languages in the viewer's stream (last 90 days), most common first. */
export async function fetchStreamLangs(): Promise<{ lang: string; total: number }[]> {
  const res = await fetch('/spa/network/langs');
  if (!res.ok) return [];
  const { data } = await res.json();
  return Array.isArray(data) ? data : [];
}

export async function fetchFolders(): Promise<string[]> {
  const res = await fetch('/spa/folders');
  if (!res.ok) return [];
  const { data } = await res.json();
  return Array.isArray(data) ? data : [];
}

export type ForumConnection = {
  id: number;
  name: string;
  photo: string;
  address: string;
  xid: string;
  unseen: number;
};

export const CONN_PAGE_SIZE = 20;

/** A name-ordered page of active forums or non-forum connections, with unread top-level counts. */
export async function fetchConnectionPage(
  type: 'forum' | 'person', start: number, limit = CONN_PAGE_SIZE,
): Promise<{ items: ForumConnection[]; total: number }> {
  // People sort unread-first on the server (they're paged); the forum list is
  // fetched whole and sorted client-side.
  const qs = new URLSearchParams({ filter: 'active', type, unseen: '1', limit: String(limit), start: String(start) });
  if (type === 'person') qs.set('order', 'unseen');
  const res = await apiFetch(`/spa/connections?${qs}`);
  if (!res.ok) return { items: [], total: 0 };
  const { data, meta } = await res.json();
  const items = Array.isArray(data)
    ? data.map((c: any) => ({ id: c.id, name: c.name, photo: c.photo, address: c.address, xid: c.xchan_hash, unseen: c.unseen ?? 0 }))
    : [];
  return { items, total: meta?.total ?? items.length };
}

export type NetworkStreamResult = {
  items: Post[];
  rootCount: number;
  limit: number;
  nouveau: boolean;
};
/**
 * `event` and `poll` are UI-only flags for one filter group (post type):
 * alternatives, so the backend gets them as one comma-separated verb list.
 * Shared with the inbox, whose /spa/hq-messages reads the same `verb`.
 */
export function postTypeVerb(p: { event?: unknown; poll?: unknown }): string | undefined {
  const isOn = (v: unknown) => v === 1 || v === "1";
  return [isOn(p.event) && ".Event", isOn(p.poll) && ".Question"].filter(Boolean).join(",") || undefined;
}

export async function fetchNetworkStream(params: NetworkParams = {}): Promise<NetworkStreamResult> {
  const { event, poll, ...rest } = params;
  const verb = postTypeVerb(params);
  const apiParams = verb ? { ...rest, verb } : rest;

  const qs = new URLSearchParams();
  Object.entries(apiParams).forEach(([k, v]) => {
    if (v !== undefined && v !== '') qs.set(k, String(v));
  });

  const res = await fetch(`/spa/network?${qs.toString()}`);
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`${res.status} ${res.statusText}: ${text.slice(0, 200)}`);
  }
  const { data, meta } = await res.json();

  const activities: any[] = Array.isArray(data) ? data : [];
  const rootCount: number = meta?.root_count ?? activities.filter((a: any) => a.item_thread_top === 1).length;
  const limit: number     = meta?.limit   ?? 10;
  const nouveau: boolean  = meta?.nouveau ?? false;

  // Incremental offline copy: the response already carries full bodies, so
  // recording them here makes every post you scrolled past openable offline
  // without a single extra request.
  void savePosts(activities);

  const items = await mapActivitiesYielding(activities.filter(shouldDisplay));
  return { items, rootCount, limit, nouveau };
}
// Re-export shared item API helpers for use within this module

export {
  fetchItemDetail,
  fetchComments,
  fetchLikes,
  fetchDislikes,
  fetchRepeats,
  apiCreatePost,
  apiCreateComment,
  apiToggleLike,
  apiToggleDislike,
  apiToggleRepeat,
  apiToggleStar,
  apiEditItem,
  apiDeleteItem,
} from '@utsukta/spa-core/lib/item-api';
