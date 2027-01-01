// node --experimental-strip-types packages/spa-core/src/lib/offline-owner.test.ts
//
// Two channels in one browser: neither may be shown what the other one saw.
import assert from "node:assert";

// ── a browser, as far as it is asked ─────────────────────────────────────────
const dbs = new Map<string, Map<string, any>>();
const req = (result?: unknown) => {
  const r: any = { result };
  queueMicrotask(() => { r.onsuccess?.(); r.oncomplete?.(); });
  return r;
};
const storeOf = (rows: Map<string, any>) => ({
  get: (k: string) => req(rows.get(k)),
  put: (v: unknown, k: string) => void rows.set(k, v),
  delete: (k: string) => void rows.delete(k),
  clear: () => void rows.clear(),
  getAllKeys: () => req([...rows.keys()].sort()),
  get transaction() { return req(); },
});
const g = globalThis as any;
g.indexedDB = {
  open: (name: string) => {
    if (!dbs.has(name)) dbs.set(name, new Map());
    return req({ transaction: () => ({ objectStore: () => storeOf(dbs.get(name)!) }) });
  },
  deleteDatabase: (name: string) => void dbs.delete(name),
};
const local = new Map<string, string>();
Object.defineProperty(g, "localStorage", { configurable: true, value: {
  getItem: (k: string) => local.get(k) ?? null,
  setItem: (k: string, v: string) => void local.set(k, v),
  removeItem: (k: string) => void local.delete(k),
} });
g.location = { href: "https://example.org/hq" };
g.window = new EventTarget();
const realTimeout = setTimeout;
g.setTimeout = (f: () => void, ms = 0) => realTimeout(f, ms / 100); // 5 s in 50 ms
g.setInterval = () => 0;
const wait = (ms: number) => new Promise((ok) => realTimeout(ok, ms));

// ── a hub ────────────────────────────────────────────────────────────────────
let who = "";            // whose session it is
let down = false;
let slow = 0;
let nameless = false;
let abort = false;
g.window.fetch = async (url: string, init?: RequestInit) => {
  if (abort) throw new DOMException("", "AbortError");
  if (down) throw new TypeError("Failed to fetch");
  if (init?.method === "POST" && url === "/spa/manage") who = String(init.body);
  const body = JSON.stringify({ data: `${url} of ${who}` });
  const headers: Record<string, string> = { "Content-Type": url.endsWith(".zip") ? "application/zip" : "application/json" };
  if (!nameless) headers["X-Spa-Observer"] = who || "-";
  if (slow) await wait(slow);
  return new Response(body, { headers });
};
dbs.set("hz-offline", new Map([["/spa/network", "nobody knows whose"]]));

const { installOfflineFallback, clearOfflineData } = await import("./offline-fallback.ts");
const { nameSession, pageOwner, sessionIsOther, OWNER_EVENT } = await import("./offline-owner.ts");
installOfflineFallback();
let told = 0;
g.window.addEventListener(OWNER_EVENT, () => told++);

const get = async (url: string): Promise<string> => {
  const text = (await (await g.window.fetch(url)).json()).data;
  await wait(5); // the copy is written behind the answer
  return text;
};
const switchTo = async (to: string) => { await g.window.fetch("/spa/manage", { method: "POST", body: to }); await wait(5); };
const offline = async (url: string): Promise<string> => {
  down = true;
  try { return await get(url); } catch { return "nothing"; } finally { down = false; }
};

assert(!dbs.has("hz-offline"), "copies without an owner are dropped");

// Signed out has copies of its own too, under no name.
await get("/spa/pubstream");
assert.equal(pageOwner(), "");
assert.equal(await offline("/spa/pubstream"), "/spa/pubstream of ");
await g.window.fetch("/spa/login", { method: "POST", body: who = "anna" });
assert.equal(await offline("/spa/pubstream"), "nothing");

// Each channel reads its own copies, and only those.
who = "anna";
assert.equal(await get("/spa/network"), "/spa/network of anna");
assert.equal(await offline("/spa/network"), "/spa/network of anna");
await switchTo("bert");
assert.equal(await offline("/spa/network"), "nothing");
await get("/spa/network");
assert.equal(await offline("/spa/network"), "/spa/network of bert");
await switchTo("anna");
assert.equal(await offline("/spa/network"), "/spa/network of anna");
assert.equal(told, 0, "a page that switches itself needs no telling");

// Silent, not down: the copy after a while, and never the other channel's.
await get("/spa/pconfig");
slow = 200;
await switchTo("bert");
assert.equal(await get("/spa/pconfig"), "/spa/pconfig of bert", "waits rather than show anna's");
await switchTo("anna");
who = "anna (changed)"; // what a copy can't know
assert.equal(await get("/spa/pconfig"), "/spa/pconfig of anna");
await wait(250);
slow = 0; who = "anna"; told = 0;
await get("/spa/nav");

// Asked before a switch, answered after it: counts for nothing, and is not kept.
slow = 30;
const late = get("/spa/late");
await wait(5);
nameSession("bert", Date.now(), true);
assert.equal(await late, "/spa/late of anna");
assert.equal(pageOwner(), "bert");
slow = 0;
await switchTo("anna");
assert.equal(await offline("/spa/late"), "nothing");

// Another tab switches: this page is told once, still reads its own copies,
// and what the hub now answers goes to the other one.
who = "bert"; told = 0;
await get("/spa/hq-messages");
await get("/spa/hq-messages?offset=30");
assert.equal(told, 1);
assert(sessionIsOther());
assert.equal(await offline("/spa/network"), "/spa/network of anna");
assert.equal(await offline("/spa/hq-messages"), "nothing");
await switchTo("bert");
assert(!sessionIsOther());
assert.equal(await offline("/spa/hq-messages"), "/spa/hq-messages of bert");

// An answer that names nobody is not kept, nor is a file.
nameless = true;
await get("/spa/siteinfo");
nameless = false;
await get("/spa/files/a.zip");
assert.equal(await offline("/spa/siteinfo"), "nothing");
assert.equal(await offline("/spa/files/a.zip"), "nothing");

// Giving up is the caller's choice: no copy is pressed on them.
abort = true;
await assert.rejects(g.window.fetch("/spa/network"), { name: "AbortError" });
abort = false;

// One channel removed, the other kept; logout takes all.
await clearOfflineData("anna");
assert.equal(await offline("/spa/network"), "/spa/network of bert");
await switchTo("anna");
assert.equal(await offline("/spa/network"), "nothing");
await get("/spa/network");
await clearOfflineData();
assert.equal(pageOwner(), "");
assert([...dbs.values()].every((d) => d.size === 0), "nothing is left on the device");

// A clock that was set back must not lock the old name in.
local.set("hz-offline-owner", `${Date.now() + 1e9} anna`);
assert.equal(nameSession("bert", Date.now()), true);
assert(local.get("hz-offline-owner")!.endsWith(" bert"));

console.log("offline-owner: ok");
