// node --conditions=browser --experimental-strip-types packages/spa-core/src/store/nav-order.test.ts
//
// Dragging favorites commits only their order; everything else in the nav stays
// put, and a favorite the nav doesn't list (a module's section) is kept.
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { flush } from "solid-js";

// The store's own imports are extensionless, as Vite takes them.
registerHooks({
  resolve: (spec, ctx, next) => next(spec.startsWith(".") && !/\.[a-z]+$/i.test(spec) ? `${spec}.ts` : spec, ctx),
});

const sent: string[][] = [];
globalThis.fetch = (async (_url: string, init?: RequestInit) => {
  if (init?.body) sent.push(JSON.parse(String(init.body)).order);
  return new Response(JSON.stringify({ data: { token: "x" } }), { headers: { "Content-Type": "application/json" } });
}) as typeof fetch;

const { applyNavItemOrder, commitNavOrder, navOrder } = await import("./nav-order.ts");
const nav = ["/channel/me", "/directory", "/hq", "/network"].map((path) => ({ path, href: path, label: path, icon: "x" })) as Parameters<typeof commitNavOrder>[0];
const commit = (order: string[]) => { commitNavOrder(nav, order); flush(); return navOrder(); };

assert.deepEqual(commit(["/hq", "/channel/me"]), ["/hq", "/directory", "/channel/me", "/network"], "subset swaps, the rest stays");
assert.deepEqual(commit(["/directory/hubs", "/hq", "/channel/me"]), ["/directory/hubs", "/directory", "/hq", "/network", "/channel/me"], "a section can go first");
assert.deepEqual(applyNavItemOrder(nav).map((i) => i.path), ["/directory", "/hq", "/network", "/channel/me"]);
await new Promise((r) => setTimeout(r, 20));
assert.deepEqual(sent.at(-1), navOrder(), "the hub gets the same list");
console.log("nav-order: ok");
