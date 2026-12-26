import { createSignal } from "solid-js";
import { apiFetch } from "./fetch";
import { editingWidgets } from "../store/widget-layout";
import { queryClient } from "./query-client";

// Network filters' per-forum/connection unread badges count item_unseen.
const refreshUnreadBadges = () => queryClient.invalidateQueries({ queryKey: ["network-conns"] });

// Drop a badge by one the moment its post is seen, instead of after the flush
// and refetch; the refetch then settles the real number. Badges count unread
// top-level posts by owner_xchan, so the caller passes the post's owner hash.
// Covers both cache shapes: the forum list ({items}) and the paged person
// list ({pages: [{items}]}). `decremented` stops a remounted card (its stream
// data still says unseen) from counting twice.
type ConnPage = { items: { xid: string; unseen: number }[]; total: number };
const decremented = new Set<string>();
function decrementBadge(uuid: string, owner: string) {
  if (decremented.has(uuid)) return;
  decremented.add(uuid);
  const dec = (p: ConnPage): ConnPage => ({
    ...p,
    items: p.items.map((c) => (c.xid === owner && c.unseen > 0 ? { ...c, unseen: c.unseen - 1 } : c)),
  });
  queryClient.setQueriesData<ConnPage | { pages: ConnPage[] }>({ queryKey: ["network-conns"] }, (d) =>
    !d ? d : "pages" in d ? { ...d, pages: d.pages.map(dec) } : dec(d),
  );
}

/**
 * Mark a Hubzilla notification (notify table) as seen.
 * Core's Zotlabs\Module\Notify::init() expects a notify_id request
 * parameter (see view/js/main.js) and responds with an empty body.
 */
export function markNotifySeen(nid: number): Promise<void> {
  return fetch("/notify", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ notify_id: String(nid) }).toString(),
    credentials: "include",
  }).then(
    () => {},
    () => {},
  );
}

/**
 * Mark whole notification buckets seen, in one request.
 * POST /spa/notifications/markread mirrors core's /notifications?markRead=
 * switch — network, home, dm, all_events, notify, pubs and forum_<abook_id>;
 * anything else is ignored — but without core's lock-heavy range UPDATE.
 */
export async function markAllSeen(keys: string | string[]): Promise<void> {
  const res = await apiFetch("/spa/notifications/markread", {
    method: "POST",
    body: JSON.stringify({ keys: ([] as string[]).concat(keys) }),
  });
  if (!res.ok) throw new Error("Failed to mark read");
  void refreshUnreadBadges();
}

// Accumulate UUIDs and flush as one batched request after a 1s idle.
const pending = new Set<string>();
let flushTimer: ReturnType<typeof setTimeout> | null = null;

/** Send the waiting batch. Await it before marking a post unread: opening it
 *  has just queued it as seen, and a later batch would undo the mark. */
export async function flushSeen(): Promise<void> {
  if (flushTimer) clearTimeout(flushTimer);
  flushTimer = null;
  if (pending.size === 0) return;
  const ids = [...pending];
  pending.clear();
  // Core's /sse_bs marking, minus the every-bucket counts it computes after.
  await apiFetch("/spa/notifications/seen", { method: "POST", body: JSON.stringify({ ids }) })
    .then(refreshUnreadBadges, () => {});
}

// Posts opened this session. Streams keep their fetched `unseen` flag, so the
// "new" badge checks this to drop once the post is opened (not merely scrolled past).
const [opened, setOpened] = createSignal<ReadonlySet<string>>(new Set());
export const wasOpened = (uuid: string) => opened().has(uuid);
export function markItemOpened(uuid: string): void {
  setOpened((s) => (s.has(uuid) ? s : new Set(s).add(uuid)));
}

/** The owner hash to pass markItemSeen for a stream post: only an unread
 *  top-level post counts toward a badge. */
export const badgeOwner = (p: { item_thread_top: number; via?: { hash?: string } }) =>
  p.item_thread_top ? p.via?.hash || undefined : undefined;

/**
 * Mark a stream item as seen. Calls are coalesced: ids accumulate for 1 s
 * then go as one request. `owner` (the post's owner xchan) lowers the
 * network filters' unread badge right away.
 */
export function markItemSeen(uuid: string, owner?: string): void {
  // Scrolling past a post while arranging widgets isn't reading it — the user
  // is on their way to the footer slot, and marking the feed read on the way
  // there isn't something they can undo. Guarded here rather than at each
  // observer, since every caller funnels through this.
  if (editingWidgets()) return;
  if (owner) decrementBadge(uuid, owner);
  pending.add(uuid);
  if (flushTimer) clearTimeout(flushTimer);
  flushTimer = setTimeout(() => void flushSeen(), 1000);
}
