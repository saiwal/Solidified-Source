// Whose copies the offline layers save and read.
//
// One browser can hold several channels, and a URL says nothing about whose
// answer it gave. So the hub names the session in every /spa/ answer
// (X-Spa-Observer, Router::dispatch) and everything kept for offline use is
// filed under that name: see offline-fallback.ts and message-store.ts.
//
// Three names, usually the same:
//   stored   who the hub last named, in any tab; who an offline launch is
//   page     who this page was opened as: what it shows, and reads from disk
//   session  who the hub last named to this page. Differs from `page` once
//            another tab switched the channel: what the hub answers then isn't
//            this page's, and the user is told (OWNER_EVENT, pwa.ts).
//
// Check: node --experimental-strip-types packages/spa-core/src/lib/offline-owner.test.ts
import { clear, delMany, keys, type UseStore } from "idb-keyval";

export const OWNER_EVENT = "hz-session-changed";
// "<since, ms> <xchan hash>"; the hash is empty when signed out.
const KEY = "hz-offline-owner";

let page: string | null = null;
let session: string | null = null;

function stored(): { since: number; who: string } | null {
  try {
    const v = localStorage.getItem(KEY);
    if (v === null) return null;
    const at = v.indexOf(" ");
    const since = Number(v.slice(0, at));
    // A clock that was set back must not lock the name in.
    return { since: since <= Date.now() ? since : 0, who: v.slice(at + 1) };
  } catch {
    return null;
  }
}

/** Xchan hash of who this page belongs to, "" when signed out. */
export const pageOwner = (): string => page ?? stored()?.who ?? "";

/** The page was given a saved copy, so that is who it is now. */
export function settleOwner(who: string): void {
  page ??= who;
}

/** The hub now answers as someone else than this page was opened as. */
export const sessionIsOther = (): boolean =>
  page !== null && session !== null && page !== session;

function heard(who: string): void {
  const before = session;
  session = who;
  if (who !== before && who && page && who !== page) window.dispatchEvent(new Event(OWNER_EVENT));
}

/** An answer named `who`; it was asked for at `asked`. `own`: this page changed
 *  the session itself (signed in, switched), and is about to move on. False if
 *  the answer was overtaken by a change, and counts for nothing. */
export function nameSession(who: string, asked: number, own = false): boolean {
  const last = stored();
  if (!own && last && asked < last.since) return false;
  if (last?.who !== who) {
    try { localStorage.setItem(KEY, `${Date.now()} ${who}`); } catch { /* storage blocked: nothing is kept either */ }
  }
  if (own) page = who;
  page ??= who;
  heard(who);
  return true;
}

/** Tells this page at once when another tab switched, not at its next poll. */
export function watchOtherTabs(): void {
  window.addEventListener("storage", (e) => {
    const now = e.key === KEY ? stored() : null;
    if (now) heard(now.who);
  });
}

/** Storage key for `key` in the owner's share. A hash holds no space. */
export const scoped = (key: string, who = pageOwner()): string => `${who} ${key}`;

/** The keys in one owner's share, as they were before scoped(). */
export async function ownKeys(db: UseStore, who = pageOwner()): Promise<string[]> {
  const prefix = scoped("", who);
  return ((await keys(db)) as string[]).filter((k) => k.startsWith(prefix)).map((k) => k.slice(prefix.length));
}

/** Empties one owner's share of a store, or the whole store. */
export async function clearOwned(db: UseStore, who?: string): Promise<void> {
  if (who === undefined) return clear(db);
  await delMany((await ownKeys(db, who)).map((k) => scoped(k, who)), db);
}
