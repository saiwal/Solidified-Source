// src/modules/moderate/api.ts
import { apiFetch, apiError } from "@utsukta/spa-core/lib/fetch";
import { translate } from "@utsukta/spa-core/i18n";

export interface PendingAuthor {
  name?: string;
  url?: string;
  hash?: string;
  photo?: { src?: string; mimetype?: string };
}

export interface PendingTarget {
  title?: string;
  body?: string;
  mimetype?: string;
  permalink?: string;
}

export interface PendingItem {
  iid: number;
  uuid: string;
  mid: string;
  thr_parent: string;
  verb: string;
  obj_type: string;
  created: string;
  is_reply: boolean;
  item_type?: number;
  /** A contributor's article: where the owner can read it before approving. */
  view_url?: string;
  title?: string;
  body?: string;
  mimetype?: string;
  author: PendingAuthor;
  target: PendingTarget | null;
}

export async function fetchModerationQueue(): Promise<PendingItem[]> {
  const res = await apiFetch("/spa/moderate");
  if (!res.ok) throw new Error(`${translate("ui.load_failed")} (${res.status})`);
  const json = await res.json();
  return (json.data ?? []) as PendingItem[];
}

// Pending Like/Dislike/Announce on a single post/comment — feeds the inline
// "pending reactions" panel (comments get an inline approve/deny badge
// instead, since they render as real thread rows and reactions don't).
export async function fetchPendingReactions(mid: string): Promise<PendingItem[]> {
  const res = await apiFetch(`/spa/moderate?mid=${encodeURIComponent(mid)}`);
  if (!res.ok) throw new Error(`${translate("ui.load_failed")} (${res.status})`);
  const json = await res.json();
  return (json.data ?? []) as PendingItem[];
}

export async function approveModerationItem(iid: number): Promise<void> {
  const res = await apiFetch(`/spa/moderate/${iid}/approve`, { method: "POST", body: "{}" });
  if (!res.ok) throw await apiError(res, translate("ui.err_save"));
}

export async function dropModerationItem(iid: number): Promise<void> {
  const res = await apiFetch(`/spa/moderate/${iid}/drop`, { method: "POST", body: "{}" });
  if (!res.ok) throw await apiError(res, translate("ui.err_delete"));
}
