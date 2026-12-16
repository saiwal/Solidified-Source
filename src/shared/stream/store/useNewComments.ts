// src/shared/stream/store/useNewComments.ts
//
// "N new comments" for an open thread (the /post page and the post modal):
// polls the root's comment count and offers a refresh — refetching unasked
// would cut a paged-in thread back to page one under the reader. Checks right
// after a live `item` on the thread's topic where the hub runs the live layer,
// else on the user's update interval (livePoll). The first answer is the
// baseline, so both sides count the same way.
//
// The count comes from /spa/item/counts — the same comment_count the card
// shows (a comments page's `total` is only that page's size). `onCount` hands
// each fresh value to the view, so the card's count stays current too.
import { createEffect, createMemo, createSignal, untrack } from "solid-js";
import { apiFetch } from "@utsukta/spa-core/lib/fetch";
import { b64u } from "@utsukta/spa-core/lib/coedit";
import { livePoll } from "./livePoll";

type Root = { uuid?: string; mid?: string; profileUid?: number };

async function commentCount(uuid: string, uid: number): Promise<number | null> {
  const qs = new URLSearchParams({ uid: String(uid) });
  qs.append("uuids[]", uuid);
  try {
    const res = await apiFetch(`/spa/item/counts?${qs}`);
    if (!res.ok) return null;
    const c = (await res.json()).data?.[uuid]?.comment_count;
    return typeof c === "number" ? c : null;
  } catch {
    return null;
  }
}

export function useNewComments(root: () => Root | undefined, onCount?: (count: number) => void) {
  const [known, setKnown] = createSignal<number | null>(null);
  const [live, setLive] = createSignal(0);
  const key = createMemo(() => {
    const r = root();
    return r?.uuid && r.profileUid ? `${r.profileUid}|${r.uuid}|${r.mid ?? ""}` : undefined;
  });

  createEffect(key, (k) => {
    if (!k) return;
    const [uid, uuid, ...rest] = k.split("|");
    const mid = rest.join("|");
    setKnown(null);
    let stopped = false;
    const check = async () => {
      const n = await commentCount(uuid, Number(uid));
      if (n === null || stopped) return;
      if (untrack(known) === null) setKnown(n);
      setLive(n);
      onCount?.(n);
    };
    void check();
    const stop = livePoll(check, mid ? `thread:${b64u(mid)}` : null);
    return () => { stopped = true; stop(); };
  });

  return {
    /** Comments others added since the thread was loaded or last refreshed. */
    count: () => (known() === null ? 0 : Math.max(0, live() - known()!)),
    /** The reader is refreshing to see them: they're no longer new. */
    accept: () => setKnown(untrack(live)),
    /** The reader's own comment just landed: it isn't news. */
    addOwn: () => setKnown((k) => (k === null ? k : k + 1)),
  };
}
