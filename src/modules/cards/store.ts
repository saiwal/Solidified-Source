// src/modules/cards/store.ts

import { createStreamStore } from "@/shared/stream/store/createStreamStore";
import { fetchCards } from "./api";
import type { StreamResult, StreamParams } from "@/shared/stream/store/createStreamStore";
import { createSyncSignal } from "@utsukta/spa-core/lib/syncSignal";

export interface CardParams extends StreamParams {
  search?: string;
  tag?: string;
  cat?: string;
  dbegin?: string;
  dend?: string;
  deck?: string;
}

// ── nick signal ───────────────────────────────────────────────────────────────
const [nick, setNick] = createSyncSignal("");
export { nick };

// ── fetcher adapter ───────────────────────────────────────────────────────────
async function cardsFetcher(params: CardParams): Promise<StreamResult> {
  const res = await fetchCards(nick(), params);
  return {
    items: res.cards,
    rootCount: res.meta.root_count,
    limit: res.meta.limit,
    nouveau: false,
  };
}

// ── store instance ────────────────────────────────────────────────────────────
// channel:<nick> carries public wall items, cards included (Api/Live.php streamEvents).
const store = createStreamStore<CardParams>(cardsFetcher, () => (nick() ? `channel:${nick()}` : null));
export const {
  posts, loading, failed, retry, loadingMore, hasMore, newPosts, profileUid,
  loadMore, flushNewPosts, stopPolling,
} = store;

export function resetPosts() { store.reset(); }
export async function loadCards(nickname: string, params?: CardParams) {
  setNick(nickname);
  return store.load(params);
}
