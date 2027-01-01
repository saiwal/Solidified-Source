// node --experimental-strip-types src/modules/settings/app-support.test.ts
import assert from "node:assert/strict";
import { appSupport } from "./app-support.ts";

const hub = "https://hub.example";
const is = (url: string, installed = false) => appSupport({ url, installed }, hub, (u) => u.includes("/wiki/"));
assert.equal(is(`${hub}/wiki/me`), "supported");
assert.equal(is(`${hub}/pubcrawl`), "supported");
// Known dead: gone, unless there is something to remove.
assert.equal(is(`${hub}/calc`), "hidden");
assert.equal(is(`${hub}/calc`, true), "unknown");
assert.equal(is("https://framagit.org/hubzilla/core/issues"), "hidden");
assert.equal(is(`${hub}/notes`), "hidden");
assert.equal(is(`${hub}/notes`, true), "hidden");
// Anyone else's addon always keeps its row, a look-alike address included.
assert.equal(is(`${hub}/simplenotes`), "unknown");
assert.equal(is(`${hub}/calculus`), "unknown");
assert.equal(is("https://other.example/calc"), "unknown");
assert.equal(is(""), "unknown");
console.log("ok");
