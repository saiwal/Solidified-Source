// node --experimental-strip-types src/modules/channel/feed-views.test.ts
import assert from "node:assert";
import { activeView, includedViews } from "./feed-views.ts";

const four = ["feed", "masonry", "list", "timeline"];
assert.deepEqual(includedViews(undefined), four);
assert.deepEqual(includedViews({ views: [] }), four);
assert.deepEqual(includedViews({ views: ["gone"] }), four);
// Fixed order whatever the stored one; unknown names dropped.
assert.deepEqual(includedViews({ views: ["newspaper", "gone", "list"] }), ["list", "newspaper"]);

assert.equal(activeView("list", ["feed", "list"]), "list");
assert.equal(activeView("masonry", ["list", "newspaper"]), "list");

console.log("feed-views: ok");
