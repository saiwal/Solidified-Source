// node --experimental-strip-types themes/terminal/term-path.test.ts
import assert from "node:assert/strict";
import { termPath } from "./src/term-path.ts";

const at = (path: string, nick?: string) => termPath(path, nick, "tomas");
assert.equal(at("/hq"), "~");
assert.equal(at("/network"), "~/network");
// your own channel, and one you visit
assert.equal(at("/channel/tomas", "tomas"), "~");
assert.equal(at("/channel/priya", "priya"), "~priya");
assert.equal(at("/articles/priya/planting-calendar", "priya"), "~priya/articles/planting-calendar");
// folders and names are part of the path, ids are not
assert.equal(at("/cloud/tomas/Garden%20plans/2026", "tomas"), "~/files/Garden plans/2026");
assert.equal(at("/wiki/tomas/Garden(20)Handbook/Caf(c3a9)(20)2026", "tomas"), "~/wiki/Garden Handbook/Café 2026");
assert.equal(at("/wiki/tomas/2026", "tomas"), "~/wiki/2026");
assert.equal(at("/chat/tomas/10", "tomas"), "~/chat");
assert.equal(at("/photos/tomas/image/b744d79f-54ad-4453-9387-be7ea2dd7b29", "tomas"), "~/photos/image");
assert.equal(at("/display/62057f98-b03b-421a-86a0-64201ae62cfb", "sam"), "~sam/post");
// not a valid encoding, and nobody signed in
assert.equal(at("/cloud/tomas/100%", "tomas"), "~/files/100%");
assert.equal(termPath("/directory/people"), "~/directory/people");
console.log("term-path ok");
