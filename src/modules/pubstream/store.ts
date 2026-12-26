// src/modules/pubstream/store.ts
import { createSignal, createStore, reconcile, createOptimisticStore, createRoot, action, deep, flush } from "solid-js";
import { resetReveal, prependWithMotion, visibleUuids, onCardVisible, readerBusy, holdsNew } from "@/shared/stream/reveal";
import { fetchPubstream, type PubstreamMeta } from "./api";
import type { Post } from "@utsukta/spa-core/types/post.types";
import { buildThreadTree } from "@utsukta/spa-core/lib/thread";
import type { ThreadNode } from "@utsukta/spa-core/lib/thread";
import { renderBody } from "@utsukta/spa-core/lib/renderBody";
import { sanitizeHtml } from "@utsukta/spa-core/lib/sanitize";
import { storageGet, storageSet } from "@utsukta/spa-core/lib/storage";
import type { ViewMode } from "@/shared/stream/types";
import { createSyncSignal } from "@utsukta/spa-core/lib/syncSignal";
import { livePoll } from "@/shared/stream/store/livePoll";
import { RANKED_ORDERS, resolveRange, rangeToDbegin, type SortOrder, type SortRange } from "@/shared/stream/filters/ranked";
import { translate } from "@utsukta/spa-core/i18n";

// ── Constants ──────────────────────────────────────────────────────────────
const PAGE_LIMIT = 20;
const MAX_POSTS  = 200;

// ── Module-level singleton state ───────────────────────────────────────────
const [posts,    setPosts]    = createSyncSignal<Post[]>([]);
// Reconciled by mid, not a signal — see createStreamStore: rebuildThreads()
// makes every node a fresh object, and <For> keys by reference, so as a
// signal each like remounted every card on the page.
const [threadState, setThreadState] = createStore<{ list: ThreadNode[] }>({ list: [] });
// What the view renders: the confirmed threads plus reactions in flight —
// same shape as createStreamStore's (see `optimistic` below).
const [view, setView] = createRoot(() =>
  createOptimisticStore(() => deep(threadState.list), [] as ThreadNode[], { key: "mid" }));
const threads = () => view;
const setThreads = (next: ThreadNode[]) =>
  setThreadState((s) => { reconcile(next, "mid")(s.list); });
const [loading,  setLoading]  = createSignal(false);
const [hasMore,  setHasMore]  = createSignal(true);
const [page,     setPage]     = createSignal(1);
const [error,    setError]    = createSignal<string | null>(null);
const [disabled, setDisabled] = createSignal(false);
const [meta,     setMeta]     = createSignal<PubstreamMeta | null>(null);
// Arrived since the last load, held back until the pill is clicked.
const [newPosts, setNewPosts] = createSignal<Post[]>([]);

// ── viewMode ───────────────────────────────────────────────────────────────
const [viewMode, setViewMode] = createSignal<ViewMode>("masonry");
storageGet<ViewMode>("pubstream:viewMode", "masonry").then(setViewMode);
export function changeView(v: ViewMode) {
  storageSet("pubstream:viewMode", v);
  setViewMode(v);
}

// ── Sort order ─────────────────────────────────────────────────────────────
// Undefined = the hub's default (system.pubstream_ordering).
const [order, setOrderSignal] = createSyncSignal<SortOrder | undefined>(undefined);
const [range, setRangeSignal] = createSyncSignal<SortRange | undefined>(undefined);
function sortParams() {
  const o = order();
  return { order: o, dbegin: o ? rangeToDbegin(resolveRange(o, range())) : undefined };
}
export function changeOrder(o: SortOrder, r?: SortRange, tag?: string) {
  setOrderSignal(o);
  setRangeSignal(r);
  void loadPubstream(tag);
}

export {
  order, range,
  threads, loading, hasMore, page, error, disabled, meta, posts, viewMode,
};

// ── Helpers ────────────────────────────────────────────────────────────────
function processBody(raw: string, mimetype?: string): string {
  return renderBody(raw, mimetype, undefined, sanitizeHtml);
}

// Rendered once on arrival, so a like doesn't re-render every body on the page.
function processPosts(raw: Post[]): Post[] {
  return raw.map((p) => ({ ...p, body: processBody(p.body, p.mimetype) }));
}

function rebuildThreads(allPosts: Post[]): void {
  setThreads(buildThreadTree(allPosts));
}

// ── Actions ────────────────────────────────────────────────────────────────

/** Initial load (or refresh). Resets all state. */
export async function loadPubstream(tag?: string, net?: string): Promise<void> {
  if (loading()) return;
  setLoading(true);
  setError(null);

  try {
    const data = await fetchPubstream({ page: 1, limit: PAGE_LIMIT, tag, net, ...sortParams() });

    if (data === null) {
      { setDisabled(true);
        setLoading(false);
        setPosts([]);
        setThreads([]); }
      return;
    }

    const fresh = processPosts(data.posts.slice(0, MAX_POSTS));
    resetReveal();
    { setDisabled(false);
      setMeta(data.meta);
      setPage(1);
      setHasMore(data.has_more);
      setPosts(fresh);
      setNewPosts([]);
      rebuildThreads(fresh);
      setLoading(false); }
  } catch (e) {
    { setPosts([]); setThreads([]); setNewPosts([]); // the last tag's or sort's, not this one's
      setError(e instanceof Error ? e.message : translate("ui.load_failed")); setLoading(false); }
  }
}

/** Load the next page and append. */
export async function loadMore(tag?: string, net?: string): Promise<void> {
  if (loading() || !hasMore()) return;
  const nextPage = page() + 1;
  setLoading(true);
  setError(null);

  try {
    const data = await fetchPubstream({ page: nextPage, limit: PAGE_LIMIT, tag, net, ...sortParams() });
    if (!data) { setLoading(false); return; }

    { setPage(nextPage);
      setHasMore(data.has_more);
      const combined = [...posts(), ...processPosts(data.posts)].slice(-MAX_POSTS);
      setPosts(combined);
      rebuildThreads(combined);
      setLoading(false); }
  } catch (e) {
    { setError(e instanceof Error ? e.message : translate("ui.load_failed")); setLoading(false); }
  }
}

// ── New posts ──────────────────────────────────────────────────────────────

/** New threads waiting behind the pill (new comments ride along unseen). */
export function newThreadCount(): number {
  return newPosts().filter((p) => p.mid === p.parent_mid).length;
}

let checking = false;
async function checkForNew(tag?: string): Promise<void> {
  if (checking || loading() || disabled() || !posts().length) return;
  // A ranked page doesn't start with the newest post: nothing to diff against.
  if (RANKED_ORDERS.includes(order() ?? "")) return;
  checking = true;
  try {
    const data = await fetchPubstream({ page: 1, limit: PAGE_LIMIT, tag, ...sortParams() });
    if (!data || loading()) return;
    const known = new Set([...posts(), ...newPosts()].map((p) => p.mid));
    const fresh = processPosts(data.posts.filter((p) => !known.has(p.mid)));
    if (fresh.length) setNewPosts((prev) => [...fresh, ...prev]);
  } catch (err) {
    console.error("Pubstream poll failed", err);
  } finally {
    checking = false;
  }
}

// New posts go straight in while the reader is at the top and not typing;
// otherwise they wait behind the pill (same rule as createStreamStore).
function autoFlush(): void {
  flush(); // checkForNew's setNewPosts is batched: read what it wrote
  const top = threads()[0];
  if (!newPosts().length || !top || !visibleUuids.has(top.uuid) || readerBusy() || holdsNew(top.uuid)) return;
  flushNewPosts("nearest");
}

/** Watch for new public posts (live `pub` topic, else polling). Returns the stop. */
export function watchPubstream(tag?: string): () => void {
  const stopLive = livePoll(async () => { await checkForNew(tag); autoFlush(); }, "pub");
  const stopWatch = onCardVisible((uuid) => { if (uuid === threads()[0]?.uuid) autoFlush(); });
  return () => { stopLive(); stopWatch(); };
}

export function flushNewPosts(block: ScrollLogicalPosition = "start"): void {
  const fresh = newPosts();
  if (!fresh.length) return;
  const combined = [...fresh, ...posts()].slice(0, MAX_POSTS);
  const update = () => {
    setNewPosts([]);
    setPosts(combined);
    rebuildThreads(combined);
  };
  // Only new comments on threads already shown: nothing to slide in.
  const newTop = fresh.find((p) => p.mid === p.parent_mid);
  if (newTop) prependWithMotion(update, threads()[0]?.uuid, newTop.uuid, block);
  else update();
}

function findDraft(nodes: ThreadNode[], mid: string): ThreadNode | undefined {
  for (const n of nodes) {
    if (n.mid === mid || n.uuid === mid) return n;
    const found = n.children.length ? findDraft(n.children, mid) : undefined;
    if (found) return found;
  }
  return undefined;
}

/** Shows `apply` on the post at once, runs `request`, and on success writes
 *  the change into the confirmed posts; a failure rolls back on its own.
 *  `apply` must be idempotent (setReaction is). */
export const optimistic = action(function* (mid: string, apply: (n: ThreadNode) => void, request: () => Promise<unknown>) {
  setView((s) => { const n = findDraft(s, mid); if (n) apply(n); });
  try {
    yield request();
  } catch (err) {
    console.error(err);
    return;
  }
  setPosts((prev) => prev.map((p) => {
    if (p.mid !== mid && p.uuid !== mid) return p;
    const next = { ...p, children: [] } as ThreadNode;
    apply(next);
    const { children: _, ...post } = next;
    return post as Post;
  }));
  rebuildThreads(posts());
});

/** Remove a deleted post (and rebuild its thread) from the local view. */
export function removePost(mid: string): void {
  setPosts((prev) => prev.filter((p) => p.mid !== mid && p.uuid !== mid));
  rebuildThreads(posts());
}
