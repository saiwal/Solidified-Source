// node --experimental-strip-types packages/spa-core/src/lib/outbox.test.ts
import assert from "node:assert";

// As much of IndexedDB as idb-keyval asks for, over one Map.
const rows = new Map<string, any>();
const req = (result?: unknown) => {
  const r: any = { result };
  queueMicrotask(() => r.onsuccess?.());
  return r;
};
const objectStore = {
  get: (k: string) => req(rows.get(k)),
  put: (v: unknown, k: string) => void rows.set(k, v),
  delete: (k: string) => void rows.delete(k),
  getAllKeys: () => req([...rows.keys()].sort()),
  get transaction() { return req(); },
};
(globalThis as any).indexedDB = { open: () => req({ transaction: () => ({ objectStore: () => objectStore }) }) };
(globalThis as any).window = new EventTarget();

const { enqueue, flushOutbox, setOutboxOwner, isQueueable, OUTBOX_EVENT } = await import("./outbox.ts");

let events: any[] = [];
window.addEventListener(OUTBOX_EVENT, (e) => events.push((e as CustomEvent).detail));
const json = (status: number, body: unknown) => async () => new Response(JSON.stringify(body), { status });
const refused = (status: number, message: string) => json(status, { error: { status, message } });
/** Flushes with that answer: what the UI was told, and how many entries stay. */
const flush = async (send: (path: string, body: string, who: string) => Promise<Response>) => {
  events = [];
  await flushOutbox(send);
  return { told: events, left: rows.size };
};
const never = async () => assert.fail("must not be sent");
const post = JSON.stringify({ body: "hello" });

assert(isQueueable("post", "/spa/item"));
assert(isQueueable("POST", "/spa/item/abc/comment"));
assert(!isQueueable("POST", "/spa/item/abc/like"));

// A post is its author's: nobody else sends it, signed out or as another channel.
setOutboxOwner("alice");
await enqueue("/spa/item", post);
setOutboxOwner("");
assert.deepEqual(await flush(never), { told: [], left: 1 });
setOutboxOwner("bob");
assert.deepEqual(await flush(never), { told: [], left: 1 });
setOutboxOwner("alice");

// It stays while the hub can't be reached, or doesn't know the author.
assert.deepEqual(await flush(async () => { throw new TypeError("Failed to fetch"); }), { told: [], left: 1 });
for (const answer of [refused(401, "Authentication required"), refused(403, "Invalid CSRF token")]) {
  const { told, left } = await flush(answer);
  assert.deepEqual([told[0].kind, told.length, left], ["waiting", 1, 1]);
}
// Those never count against it; a page that isn't the API's, or a server error, does.
assert.equal((await flush(async () => new Response("<html>", { status: 200 }))).told[0].kind, "waiting");
for (let i = 0; i < 3; i++) assert.equal((await flush(refused(500, "db"))).left, 1);
assert.deepEqual(await flush(refused(500, "db")), { told: [{ kind: "failed", body: "hello", error: "db" }], left: 0 });

// A clear no hands the text back, and the rest still goes out, in order, as its author.
await enqueue("/spa/item", post);
await new Promise((r) => setTimeout(r, 2)); // keys sort by the millisecond
await enqueue("/spa/item/abc/comment", post);
const seen: string[] = [];
const { told, left } = await flush(async (path, _body, who) => {
  seen.push(`${who} ${path}`);
  return path === "/spa/item" ? refused(403, "Permission denied")() : json(200, { success: true })();
});
assert.deepEqual(seen, ["alice /spa/item", "alice /spa/item/abc/comment"]);
assert.deepEqual(told, [{ kind: "failed", body: "hello", error: "Permission denied" }, { kind: "sent", count: 1 }]);
assert.equal(left, 0);

// Item.php can say no with HTTP 200.
await enqueue("/spa/item/abc/comment", post);
assert.equal((await flush(json(200, { error: "Permission denied" }))).told[0].kind, "failed");

console.log("outbox: ok");
