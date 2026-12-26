// node --experimental-strip-types packages/spa-core/src/lib/offline-fallback.test.ts
import assert from "node:assert";

(globalThis as any).location = { href: "https://example.org/network" };

const { isCacheableGet, isSpaUrl, isGatewayError, oldestBeyondCap } = await import("./offline-fallback.ts");

assert(isCacheableGet("GET", "/spa/network?star=1"));
assert(isCacheableGet("get", "https://example.org/spa/hq-messages?offset=0"));
// poll URLs are unique per tick — caching them fills IndexedDB forever
assert(!isCacheableGet("GET", "/spa/network?order=created&dbegin=2026-08-16"));
assert(!isCacheableGet("GET", "/spa/item/counts?uid=2&uuids%5B%5D=x"));
assert(!isCacheableGet("GET", "/spa/vault/jellyfin"));
// mutations must never be served from cache
assert(!isCacheableGet("POST", "/spa/item"));
// classic API and non-API paths are none of our business
assert(!isCacheableGet("GET", "/api/z/1.0/channel/stream"));
assert(!isCacheableGet("GET", "/photo/abc"));

// reachability tracks every /spa/ request, cacheable or not
assert(isSpaUrl("/spa/item"));
assert(isSpaUrl("/spa/network?dbegin=x"));
assert(!isSpaUrl("/api/z/1.0/channel/stream"));

// a proxy speaking for a dead hub is not the hub; the API's own 502/503 is
const answer = (status: number, type?: string) => new Response("", { status, headers: type ? { "Content-Type": type } : {} });
for (const s of [502, 503, 504, 521]) assert(isGatewayError(answer(s, "text/html")), String(s));
assert(isGatewayError(answer(503)));
assert(!isGatewayError(answer(503, "application/json")));
assert(!isGatewayError(answer(500, "text/html")));
assert(!isGatewayError(answer(200, "text/html")));

// the cap drops the oldest writes; a missing stamp counts as oldest
assert.deepEqual(oldestBeyondCap(["a", "b", "c", "d"], [30, 10, undefined, 20], 2), ["c", "b"]);
assert.deepEqual(oldestBeyondCap(["a"], [1], 2), []);

console.log("offline-fallback: ok");
