// Writes made with no connection, sent once the hub is reachable again.
//
// Only creates are queued — a new post, a comment — because their callers need
// nothing back but "accepted". Reactions deliberately are not: they are
// toggles whose response carries fresh counts the UI patches in, and replaying
// a toggle against a thread that moved on (liked meanwhile from another
// device) flips it the wrong way.
//
// apiFetch queues only when the request *threw* (no network reached), never on
// an HTTP error, and answers the caller with a synthetic success carrying
// `queued: true`. The UI is told through OUTBOX_EVENT (no i18n here; pwa.ts
// shows the toasts).
// ponytail: a fetch can throw after the server already stored the post (the
// connection dropped mid-response); that replays as a duplicate. An
// idempotency key on POST /spa/item would close it.
import { createStore, get, set, del, keys, clear, type UseStore } from "idb-keyval";

export const OUTBOX_EVENT = "hz-outbox";
export type OutboxEvent =
  | { kind: "queued" }
  | { kind: "sent"; count: number }
  | { kind: "failed"; body: string; error: string };

interface Queued { path: string; body: string }

const QUEUEABLE = /^\/spa\/item(\/[^/?]+\/comment)?$/;

export function isQueueable(method: string, path: string): boolean {
  return method.toUpperCase() === "POST" && QUEUEABLE.test(path);
}

let db: UseStore | undefined;
// Lazy: createStore opens the database at once, and tests run under node.
const store = () => (db ??= createStore("hz-outbox", "queue"));
const emit = (detail: OutboxEvent) =>
  window.dispatchEvent(new CustomEvent(OUTBOX_EVENT, { detail }));

/** Stores the request; the Response is what the caller sees instead. */
export async function enqueue(path: string, body: string): Promise<Response> {
  // Time-ordered keys: IndexedDB returns keys sorted, so the queue replays
  // in the order it was written.
  await set(`${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, { path, body } satisfies Queued, store());
  emit({ kind: "queued" });
  // Satisfies both callers: PostComposer reads data.post, CommentComposer success.
  return new Response(JSON.stringify({ queued: true, success: true, data: { post: { iid: 0 } } }), {
    status: 202,
    headers: { "Content-Type": "application/json" },
  });
}

/** Logout: a queued post must never go out as the next user. */
export const clearOutbox = () => clear(store());

/**
 * Sends everything queued, oldest first. Stops at the first network failure
 * (still offline — try later). An HTTP failure drops that entry, after handing
 * its text to the UI, which offers to copy it: nothing typed is silently lost.
 * A Web Lock keeps two tabs from both sending the same queue.
 */
export async function flushOutbox(send: (path: string, body: string) => Promise<Response>): Promise<void> {
  const run = async () => {
    let sent = 0;
    for (const k of (await keys(store())) as string[]) {
      const q = await get<Queued>(k, store());
      if (!q) continue;
      let res: Response;
      try {
        res = await send(q.path, q.body);
      } catch {
        break;
      }
      await del(k, store());
      // Item endpoints can report failure as a top-level `error` with HTTP 200.
      const json = await res.clone().json().catch(() => ({}));
      if (res.ok && !json?.error) sent++;
      else {
        const text = (JSON.parse(q.body) as { body?: string }).body ?? "";
        emit({ kind: "failed", body: text, error: json?.error?.message ?? json?.error ?? `HTTP ${res.status}` });
      }
    }
    if (sent) emit({ kind: "sent", count: sent });
  };
  const locks = (navigator as Navigator & { locks?: LockManager }).locks;
  await (locks ? locks.request("hz-outbox", run) : run());
}
