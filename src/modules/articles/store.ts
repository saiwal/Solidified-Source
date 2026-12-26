// src/modules/articles/store.ts
import { createSignal } from "solid-js";
import { storageGet, storageSet } from "@utsukta/spa-core/lib/storage";
import { createStreamStore } from "@/shared/stream/store/createStreamStore";
import { fetchArticles } from "./api";
import type { StreamResult, StreamParams } from "@/shared/stream/store/createStreamStore";
import { createActionHandlers } from "@/shared/stream/store/actions-store";
import type { ViewMode } from "@/shared/stream/types";
import { createSyncSignal } from "@utsukta/spa-core/lib/syncSignal";

export interface ArticleParams extends StreamParams {
  search?: string;
  tag?: string;
  cat?: string;
  dbegin?: string;
  dend?: string;
}

// ── nick signal ───────────────────────────────────────────────────────────────
const [nick, setNick] = createSyncSignal("");
export { nick };

// Owner, or a connection with write_pages (meta.can_create): may start an article.
const [canCreate, setCanCreate] = createSignal(false);
export { canCreate };

// ── fetcher adapter ───────────────────────────────────────────────────────────
async function articlesFetcher(params: ArticleParams): Promise<StreamResult> {
  const res = await fetchArticles(nick(), params);
  setCanCreate(!!res.meta?.can_create);
  return {
    items: res.articles,
    rootCount: res.meta.root_count,
    limit: res.meta.limit,
    nouveau: false,
  };
}

// ── viewMode ──────────────────────────────────────────────────────────────────
const [viewMode, setViewMode] = createSignal<ViewMode>("list");
storageGet<ViewMode>("articles:viewMode", "list").then(setViewMode);
export function changeView(v: ViewMode) {
  storageSet("articles:viewMode", v);
  setViewMode(v);
}
export { viewMode };

// ── store instance ────────────────────────────────────────────────────────────
// channel:<nick> carries public wall items, articles included (Api/Live.php streamEvents).
const store = createStreamStore<ArticleParams>(articlesFetcher, () => (nick() ? `channel:${nick()}` : null));
export const {
  posts, loading, failed, retry, loadingMore, hasMore, newPosts, profileUid,
  loadMore, flushNewPosts, stopPolling,
} = store;

export function resetPosts() { store.reset(); }
export async function loadArticles(nickname: string, params?: ArticleParams) {
  setNick(nickname);
  return store.load(params);
}

// ── actions ───────────────────────────────────────────────────────────────────
export const {
  handleLike, handleDislike,
  handleStar, handleDelete,
  handleComment, loadComments, handleRefresh,
} = createActionHandlers(store);
