// Writes made with no connection, sent once the hub is reachable again.
//
// Only creates are queued — a new post, a comment — because their callers need
// nothing back but "accepted". Reactions deliberately are not: they are
// toggles whose response carries fresh counts the UI patches in, and replaying
// a toggle against a thread that moved on (liked meanwhile from another
// device) flips it the wrong way.
//
// apiFetch queues only when the request *threw* (hub not reached, see
// offline-fallback.ts), never on an HTTP error, and answers the caller with a
// synthetic success carrying `queued: true`. The UI is told through
// OUTBOX_EVENT (no i18n here; pwa.ts shows the toasts).
//
// Check: node --experimental-strip-types packages/spa-core/src/lib/outbox.test.ts
// ponytail: a fetch can throw after the server already stored the post (the
// connection dropped mid-response); that replays as a duplicate. An
// idempotency key on POST /spa/item would close it.
import { createStore, get, set, del, keys, clear, type UseStore } from "idb-keyval";

export const OUTBOX_EVENT = "hz-outbox";
export type OutboxEvent =
  | { kind: "queued" }
  | { kind: "sent"; count: number }
  | { kind: "waiting"; error: string }
  | { kind: "failed"; body: string; error: string };

interface Queued {
  path: string;
  body: string;
  /** Xchan hash of who wrote it; absent on entries from before it was kept. */
  who?: string;
  /** Times the hub answered it with a server error. */
  tries?: number;
}

const MAX_TRIES = 5;

const QUEUEABLE = /^\/spa\/item(\/[^/?]+\/comment)?$/;

export function isQueueable(method: string, path: string): boolean {
  return method.toUpperCase() === "POST" && QUEUEABLE.test(path);
}

let db: UseStore | undefined;
// Lazy: createStore opens the database at once, and tests run under node.
const store = () => (db ??= createStore("hz-outbox", "queue"));
const emit = (detail: OutboxEvent) =>
  window.dispatchEvent(new CustomEvent(OUTBOX_EVENT, { detail }));

let who = "";
/** The viewer's xchan hash, "" when signed out. What is queued from here on is
 *  theirs, and only theirs is sent. Set by pwa.ts, so that this file needs no
 *  auth store. */
export function setOutboxOwner(hash: string): void {
  who = hash;
}

/** Stores the request; the Response is what the caller sees instead. */
export async function enqueue(path: string, body: string): Promise<Response> {
  // Time-ordered keys: IndexedDB returns keys sorted, so the queue replays
  // in the order it was written.
  await set(`${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, { path, body, who } satisfies Queued, store());
  emit({ kind: "queued" });
  // Satisfies both callers: PostComposer reads data.post, CommentComposer success.
  return new Response(JSON.stringify({ queued: true, success: true, data: { post: { iid: 0 } } }), {
    status: 202,
    headers: { "Content-Type": "application/json" },
  });
}

/** Logout: nothing written here stays on the device. With `whose`, only that
 *  channel's posts go: it was removed, so nobody can send them any more. */
export async function clearOutbox(whose?: string): Promise<void> {
  if (whose === undefined) return clear(store());
  for (const k of (await keys(store())) as string[]) {
    if ((await get<Queued>(k, store()))?.who === whose) await del(k, store());
  }
}

/**
 * Sends what the viewer queued, oldest first. Another channel's entries wait
 * until that channel is the one signed in; `send` names the author to the hub
 * (X-Spa-Observer), which refuses if the session changed under us.
 *
 * An entry leaves the queue once it was sent, or once the hub said no to it:
 * then its text goes to the UI, which offers to copy it — nothing typed is
 * silently lost. Everything else keeps it and ends the run: no network, an
 * expired session, an answer that isn't the API's. So does a server error,
 * but only MAX_TRIES times, or one bad entry would block the rest for good.
 * A Web Lock keeps two tabs from both sending the same queue.
 */
export async function flushOutbox(send: (path: string, body: string, who: string) => Promise<Response>): Promise<void> {
  const run = async () => {
    const me = who;
    if (!me) return;
    let sent = 0;
    for (const k of (await keys(store())) as string[]) {
      const q = await get<Queued>(k, store());
      if (!q || (q.who ?? me) !== me) continue;
      let res: Response;
      try {
        res = await send(q.path, q.body, me);
      } catch {
        break;
      }
      const json = await res.clone().json().catch(() => null);
      // Item endpoints can report failure as a top-level `error` with HTTP 200.
      const error: string = json?.error?.message ?? json?.error ?? (res.ok && json ? "" : `HTTP ${res.status}`);
      // A session that ended mid-burst can cost the CSRF token twice in a row.
      const signedOut = res.status === 401 || error === "Invalid CSRF token";
      const tries = (q.tries ?? 0) + 1;
      if (signedOut || ((res.status >= 500 || !json) && tries < MAX_TRIES)) {
        if (!signedOut) await set(k, { ...q, tries } satisfies Queued, store());
        emit({ kind: "waiting", error });
        break;
      }
      await del(k, store());
      if (error) emit({ kind: "failed", body: (JSON.parse(q.body) as { body?: string }).body ?? "", error });
      else sent++;
    }
    if (sent) emit({ kind: "sent", count: sent });
  };
  const locks = (navigator as Navigator & { locks?: LockManager }).locks;
  await (locks ? locks.request("hz-outbox", run) : run());
}
