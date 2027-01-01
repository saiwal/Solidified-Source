// Extension is explicit so offline-fallback.test.ts can run under plain node.
import { createStore, get, set, getMany, delMany, type UseStore } from "idb-keyval";
import { storageDel, storageKeys } from "./storage.ts";
import { pageLang } from "./date.ts";
import { clearOwned, nameSession, ownKeys, pageOwner, scoped, settleOwner, watchOtherTabs } from "./offline-owner.ts";

// The offline copies of every /spa/ GET in the app, each channel's apart
// (offline-owner.ts). The service worker keeps none of them: it can't tell
// whose an answer is, and it is not guaranteed to be there at all — a failed
// install or an evicted cache would take the data along. IndexedDB is ours,
// has no expiry, and survives both.
//
// Only a hub that could not be reached falls back here: a *thrown* fetch, a
// proxy answering in its place (isGatewayError), or no answer for a long time
// (patience()). The hub's own errors (401, 500, …) pass through untouched, so
// a real failure still looks like a failure rather than silently serving
// yesterday's data.

// The stream poll mints a unique ?dbegin=<now> URL every tick; caching those
// would write an IndexedDB entry per poll forever.
const SKIP = /[?&]dbegin=|\/spa\/item\/counts\b|\/spa\/admin\/logs\b|\/spa\/vault\b/; // + the live-count poll (createStreamStore.refreshCounts)
// and the admin log tail (polled every few seconds; server logs don't belong in IndexedDB);
// the credential vault — its ciphertext must not sit on disk beside the key that opens it
const MAX_BODY = 512 * 1024;

// Requests that change who is signed in, when they succeed.
const SESSION_PATHS = /\/spa\/(manage|login|logout|register|regate|new-channel|portability\/(import|migrate))\b/;

// How long a hub that is up but silent is waited for before a saved copy is
// shown. Long, because that copy may be a month old, and silently serving one
// (a folder listing missing its newest files) is worse than a wait. Not for
// pconfig, without which the page shows nothing at all.
const patience = (url: string) => (/\/spa\/pconfig\b/.test(url) ? 5_000 : 25_000);

// Every distinct URL (each ?start= page, search, album…) is its own entry, so
// this is capped, for each channel: past CAP the oldest writes go. Bodies and
// write times live in separate databases so a prune reads only the small
// timestamps, never hundreds of bodies of up to 512 KB each.
const CAP = 1000;
let bodies: UseStore | undefined;
let stamps: UseStore | undefined;
// Lazy: createStore opens the database at once, and the test runs under node.
const bodyDb = () => (bodies ??= createStore("hz-offline-v2", "responses"));
const stampDb = () => (stamps ??= createStore("hz-offline-t-v2", "stamps"));
let writesSincePrune = 0;

async function keep(who: string, url: string, res: Response): Promise<void> {
  // A file is no answer to keep.
  if (!res.ok || !res.headers.get("Content-Type")?.includes("json")) return;
  const body = await res.clone().text();
  if (body.length > MAX_BODY) return;
  const key = scoped(url, who);
  await Promise.all([set(key, body, bodyDb()), set(key, Date.now(), stampDb())]);
  if (++writesSincePrune >= 50) {
    writesSincePrune = 0;
    await pruneOffline(who);
  }
}

async function pruneOffline(who: string): Promise<void> {
  const ks = (await ownKeys(stampDb(), who)).map((k) => scoped(k, who));
  if (ks.length <= CAP) return;
  const ts = await getMany<number | undefined>(ks, stampDb());
  const drop = oldestBeyondCap(ks, ts, CAP);
  await Promise.all([delMany(drop, bodyDb()), delMany(drop, stampDb())]);
}

/** Whose answer it is, "" when signed out; null if it doesn't say. */
function observerOf(res: Response): string | null {
  const who = res.headers.get("X-Spa-Observer");
  return who === "-" ? "" : who;
}

/** This page's saved copy of a URL. */
async function saved(url: string): Promise<Response | undefined> {
  const who = pageOwner();
  const body = await get<string | undefined>(scoped(url, who), bodyDb()).catch(() => undefined);
  if (body === undefined) return;
  settleOwner(who);
  return new Response(body, { status: 200, headers: { "Content-Type": "application/json" } });
}

/** An offline launch opens /hq, which shows nothing without these two. A page
 *  opened elsewhere (a channel's, say) asks for them with parameters. */
export async function keepBootAnswers(): Promise<void> {
  for (const url of ["/spa/pconfig", "/spa/nav"]) {
    if ((await get(scoped(url), bodyDb())) === undefined) await fetch(url);
  }
}

/** Keys to drop so `cap` remain, oldest write first. Exported for the test. */
export function oldestBeyondCap(ks: string[], ts: (number | undefined)[], cap: number): string[] {
  return ks
    .map((k, i) => [k, ts[i] ?? 0] as const)
    .sort((a, b) => a[1] - b[1])
    .slice(0, Math.max(0, ks.length - cap))
    .map(([k]) => k);
}

/** Logout: without this, the next offline launch answers /spa/pconfig from the
 *  recording and boots as the previous user, private streams included. With
 *  `who`, only that channel's answers go (it was removed, or its delegate
 *  left). The service worker's pages and photos have no owner and go anyway. */
export async function clearOfflineData(who?: string): Promise<void> {
  if (who === undefined) nameSession("", Date.now(), true);
  await Promise.all([clearOwned(bodyDb(), who), clearOwned(stampDb(), who), dropLegacy()]);
  if ("caches" in globalThis) {
    await Promise.all(["app-shell", "hz-photos"].map((n) => caches.delete(n)));
    await refreshShell(pageOwner(), true);
  }
}

// The warmed /hq shell boots the app offline, and it is somebody's: it carries
// their address (default.php's `zid`) and their channel's theme. So a new one
// is stored when the hub names someone else than it was made for; at logout,
// that is nobody. Done by the next page, if this one is left meanwhile.
const SHELL_KEY = "hz-shell-owner";
let shellWork: Promise<void> = Promise.resolve();
let askedForWorker = false;

/** The new worker that just arrived is the one refreshShell() asked for. This
 *  page is as new as it is, so there is no update to reload for. */
export function isOwnWorker(): boolean {
  const own = askedForWorker;
  askedForWorker = false;
  return own;
}

function shellIsFor(who: string): boolean {
  try {
    const now = localStorage.getItem(SHELL_KEY);
    // The worker has just stored the first one itself (build-sw.mjs).
    if (now === null) localStorage.setItem(SHELL_KEY, who);
    return now === null || now === who;
  } catch {
    return true; // storage blocked: asked again for every answer otherwise
  }
}

function refreshShell(who: string, force = false): Promise<void> {
  if (!("caches" in globalThis) || (!force && shellIsFor(who))) return shellWork;
  return (shellWork = shellWork.then(async () => {
    if (!force && shellIsFor(who)) return;
    await caches.delete("app-shell");
    // Not a navigation, so the SW's navigation route doesn't intercept it.
    const shell = await fetch("/hq", { credentials: "same-origin", cache: "reload" });
    if (!shell.ok) return;
    // Rebuilt: /hq redirects when logged out, and a redirected Response
    // can't answer a navigation (see the install warm in build-sw.mjs).
    await (await caches.open("hz-shell"))
      .put("/hq", new Response(await shell.blob(), { status: 200, headers: shell.headers }));
    localStorage.setItem(SHELL_KEY, who);
    // Another theme's pages need that theme's worker, which holds its files.
    // Left to itself the browser looks for it only at some later page.
    const worker = await navigator.serviceWorker?.getRegistration();
    await worker?.update();
    askedForWorker = !!worker?.installing;
  }).catch(() => {}));
}

function requestUrl(input: RequestInfo | URL): string {
  if (typeof input === "string") return input;
  if (input instanceof URL) return input.href;
  return input.url;
}

// What earlier versions kept, and nothing reads any more: copies and mailboxes
// that don't say whose they are, and before those, responses in the shared
// keyval-store (beside drafts) as offline:<url>.
async function dropLegacy(): Promise<void> {
  for (const n of ["hz-offline", "hz-offline-t", "hz-inbox-entries", "hz-inbox-lists", "hz-inbox-posts"]) {
    indexedDB.deleteDatabase(n);
  }
  const ks = await storageKeys();
  await Promise.all(ks.filter((k) => k.startsWith("offline:")).map(storageDel));
}

export function isCacheableGet(method: string, url: string): boolean {
  return method.toUpperCase() === "GET" && !SKIP.test(url) && isSpaUrl(url);
}

export function isSpaUrl(url: string): boolean {
  try {
    return new URL(url, location.href).pathname.startsWith("/spa/");
  } catch {
    return false;
  }
}

// Hub reachability. navigator.onLine only knows whether the device has a
// link; a hub that is down (or a captive portal) still reads "online". So a
// /spa/ fetch that throws marks the hub unreachable, and any real response
// marks it reachable again. useOnlineStatus listens for REACHABILITY_EVENT.
// A gateway error is no real response: it counts as a throw, and becomes one.
//
// Every answer that gets here came from the hub: the service worker leaves
// /spa/ alone. With no request going out, the HEAD probe below finds out; any
// other HTTP status (even an error) means the hub answered.
export const REACHABILITY_EVENT = "hz-hub-reachability";
const PROBE_MS = 15_000;
let reachable = true;
let probeTimer: ReturnType<typeof setInterval> | undefined;

export function hubReachable(): boolean {
  return reachable;
}

/** A proxy answering for a hub that is down (502, 503, 504, Cloudflare's 52x),
 *  or core's own "System Unavailable" page. The API uses 502/503 as well
 *  (weather, payments), but it always answers in JSON. */
export function isGatewayError(res: Response): boolean {
  return res.status >= 502 && !res.headers.get("Content-Type")?.includes("json");
}

/** The hub answers failures in English. server-text.ts has the usual ones in
 * the reader's language; here is the one place every /spa/ answer passes, raw
 * fetches included. `{error: "…"}` with HTTP 200 is Item.php's way. */
async function inReadersLanguage(res: Response): Promise<Response> {
  const lang = pageLang();
  if (!lang || lang.startsWith("en") || !res.headers.get("Content-Type")?.includes("json")) return res;
  const body = await res.clone().json().catch(() => null);
  const sent = body?.error?.message ?? body?.error;
  if (typeof sent !== "string") return res;
  const text = await import("./server-text.ts").then((m) => m.serverText(sent), () => sent);
  if (text === sent) return res;
  const error = typeof body.error === "string" ? text : { ...body.error, message: text };
  return new Response(JSON.stringify({ ...body, error }), res);
}

export function installOfflineFallback(): void {
  const nativeFetch = window.fetch.bind(window);
  void dropLegacy().catch(() => {});
  watchOtherTabs();

  const setReachable = (v: boolean) => {
    if (v === reachable) return;
    reachable = v;
    window.dispatchEvent(new CustomEvent(REACHABILITY_EVENT, { detail: v }));
    clearInterval(probeTimer);
    probeTimer = v ? undefined : setInterval(probe, PROBE_MS);
  };
  const probe = () => {
    nativeFetch("/spa/siteinfo", { method: "HEAD", cache: "no-store" })
      .then((res) => setReachable(!isGatewayError(res)), () => setReachable(false));
  };
  // The device coming back online is worth an immediate look rather than
  // waiting out the probe interval.
  window.addEventListener("online", () => { if (!reachable) probe(); });

  const tracked = async (input: RequestInfo | URL, init: RequestInit | undefined, method: string, url: string) => {
    const asked = Date.now();
    let res: Response;
    try {
      res = await nativeFetch(input, init);
    } catch (err) {
      // An abort is the caller's choice, not the network's.
      if ((err as Error)?.name !== "AbortError") setReachable(false);
      throw err;
    }
    if (!isGatewayError(res)) {
      setReachable(true);
      // No name, no copy: whose would it be? Nor if the channel was switched
      // or signed out meanwhile: logout has just emptied this device.
      const who = observerOf(res);
      if (who !== null && nameSession(who, asked, method !== "GET" && SESSION_PATHS.test(url))) {
        void refreshShell(who);
        if (isCacheableGet(method, url)) void keep(who, url, res).catch(() => {});
      }
      return res;
    }
    // A write the hub may have stored all the same: PHP died over it while the
    // hub was up, or it ran out of time (504). Its caller gets the answer —
    // thrown, it would be queued (outbox.ts) and could go out twice.
    if (method !== "GET" && (reachable || res.status === 504)) {
      probe();
      return res;
    }
    setReachable(false);
    // Worded like the browser's own, which toast.ts recognises.
    throw new TypeError(`Failed to fetch (HTTP ${res.status})`);
  };

  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const method = (
      init?.method ?? (input instanceof Request ? input.method : "GET")
    ).toUpperCase();
    const url = requestUrl(input);
    if (!isSpaUrl(url)) return nativeFetch(input, init);
    const live = tracked(input, init, method, url);
    if (!isCacheableGet(method, url)) return inReadersLanguage(await live);

    let timer: ReturnType<typeof setTimeout> | undefined;
    const silent = new Promise<Response | undefined>((ok) => {
      timer = setTimeout(() => ok(saved(url)), patience(url));
    });
    try {
      const res = (await Promise.race([live, silent])) ?? (await live);
      return res.ok ? res : inReadersLanguage(res);
    } catch (err) {
      const copy = (err as Error)?.name === "AbortError" ? undefined : await saved(url);
      if (!copy) throw err;
      return copy;
    } finally {
      clearTimeout(timer);
    }
  };
}
