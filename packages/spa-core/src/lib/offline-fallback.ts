// Extension is explicit so offline-fallback.test.ts can run under plain node.
import { createStore, get, set, getMany, delMany, keys, clear, type UseStore } from "idb-keyval";
import { storageDel, storageKeys } from "./storage.ts";
import { pageLang } from "./date.ts";

// Last-resort offline cache sitting under every /spa/ GET in the app.
//
// The service worker is the primary offline path; this exists because it is
// not guaranteed to be there — a failed install, an evicted cache or a
// browser that dropped the registration all leave the app with no offline
// data at all, and its Cache Storage is HTTP storage the app can neither
// inspect nor repair. IndexedDB is ours, has no expiry, and survives all of
// that.
//
// Only a hub that could not be reached falls back here: a *thrown* fetch, or a
// proxy answering in its place (isGatewayError). The hub's own errors (401,
// 500, …) pass through untouched, so a real failure still looks like a failure
// rather than silently serving yesterday's data.

// The stream poll mints a unique ?dbegin=<now> URL every tick; caching those
// would write an IndexedDB entry per poll forever.
const SKIP = /[?&]dbegin=|\/spa\/item\/counts\b|\/spa\/admin\/logs\b|\/spa\/vault\b/; // + the live-count poll (createStreamStore.refreshCounts)
// and the admin log tail (polled every few seconds; server logs don't belong in IndexedDB);
// the credential vault — its ciphertext must not sit on disk beside the key that opens it
const MAX_BODY = 512 * 1024;

// Every distinct URL (each ?start= page, search, album…) is its own entry, so
// this is capped: past CAP the oldest writes go. Bodies and write times live
// in separate databases so a prune reads only the small timestamps, never
// hundreds of bodies of up to 512 KB each.
const CAP = 1000;
let bodies: UseStore | undefined;
let stamps: UseStore | undefined;
// Lazy: createStore opens the database at once, and the test runs under node.
const bodyDb = () => (bodies ??= createStore("hz-offline", "responses"));
const stampDb = () => (stamps ??= createStore("hz-offline-t", "stamps"));
let writesSincePrune = 0;

async function record(url: string, body: string): Promise<void> {
  await Promise.all([set(url, body, bodyDb()), set(url, Date.now(), stampDb())]);
  if (++writesSincePrune >= 50) {
    writesSincePrune = 0;
    await pruneOffline();
  }
}

async function pruneOffline(): Promise<void> {
  const ks = (await keys(stampDb())) as string[];
  if (ks.length <= CAP) return;
  const ts = await getMany<number | undefined>(ks, stampDb());
  const drop = oldestBeyondCap(ks, ts, CAP);
  await Promise.all([delMany(drop, bodyDb()), delMany(drop, stampDb())]);
}

/** Keys to drop so `cap` remain, oldest write first. Exported for the test. */
export function oldestBeyondCap(ks: string[], ts: (number | undefined)[], cap: number): string[] {
  return ks
    .map((k, i) => [k, ts[i] ?? 0] as const)
    .sort((a, b) => a[1] - b[1])
    .slice(0, Math.max(0, ks.length - cap))
    .map(([k]) => k);
}

// Logout: without this, the next offline launch answers /spa/pconfig from the
// recording and boots as the previous user, private streams included. Also
// empties the service worker's caches of the same responses, of pages (they
// embed the address, see below) and of the photos seen.
export async function clearOfflineData(): Promise<void> {
  await Promise.all([clear(bodyDb()), clear(stampDb()), dropLegacyKeys()]);
  if ("caches" in globalThis) {
    await Promise.all(["theme-api", "api-config", "api-json", "app-shell", "hz-photos"].map((n) => caches.delete(n)));
    // The warmed /hq shell is kept (it boots the app offline) but embeds the
    // signed-in user's address (default.php's `zid`): store a logged-out copy.
    // Not a navigation, so the SW's navigation route doesn't intercept it.
    const shell = await fetch("/hq", { credentials: "same-origin", cache: "reload" }).catch(() => null);
    if (shell?.ok) {
      // Rebuilt: /hq redirects when logged out, and a redirected Response
      // can't answer a navigation (see the install warm in build-sw.mjs).
      await (await caches.open("hz-shell"))
        .put("/hq", new Response(await shell.blob(), { status: 200, headers: shell.headers }));
    }
  }
}

function requestUrl(input: RequestInfo | URL): string {
  if (typeof input === "string") return input;
  if (input instanceof URL) return input.href;
  return input.url;
}

// Before the cap existed, responses sat uncapped in the shared keyval-store
// (beside drafts) as offline:<url>. Nothing reads them any more.
async function dropLegacyKeys(): Promise<void> {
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
// A cacheable GET can resolve from the service worker's NetworkFirst cache
// while the hub is down, so such a response proves nothing. Recovery comes
// from uncached requests (polls, writes) or the HEAD probe below — Workbox
// only routes GETs, so a HEAD always reaches the network, and any other HTTP
// status (even an error) means the hub answered.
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
  void dropLegacyKeys().catch(() => {});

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

  const tracked = async (input: RequestInfo | URL, init: RequestInit | undefined, method: string, swCached: boolean) => {
    let res: Response;
    try {
      res = await nativeFetch(input, init);
    } catch (err) {
      // An abort is the caller's choice, not the network's.
      if ((err as Error)?.name !== "AbortError") setReachable(false);
      throw err;
    }
    if (!isGatewayError(res)) {
      if (!swCached) setReachable(true);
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
    const cacheable = isCacheableGet(method, url);
    if (!cacheable) return inReadersLanguage(await tracked(input, init, method, false));
    const swCached = !!navigator.serviceWorker?.controller;

    try {
      const res = await tracked(input, init, method, swCached);
      if (res.ok) {
        // Fire-and-forget: never make a live response wait on a disk write.
        res
          .clone()
          .text()
          .then((body) => {
            if (body.length <= MAX_BODY) return record(url, body);
          })
          .catch(() => {});
      }
      return res.ok ? res : inReadersLanguage(res);
    } catch (err) {
      const body = await get<string | undefined>(url, bodyDb()).catch(() => undefined);
      if (body === undefined) throw err;
      return new Response(body, {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
  };
}
