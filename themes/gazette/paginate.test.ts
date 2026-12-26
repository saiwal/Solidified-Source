// node --experimental-strip-types themes/gazette/paginate.test.ts
import assert from "node:assert/strict";
import { paginate } from "./src/shared/stream/feedviews/paginate.ts";

const posts = (from: number, to: number) => Array.from({ length: to - from }, (_, i) => ({ uuid: `p${from + i}` }));
const sizes = (pages: unknown[][]) => pages.map((p) => p.length);
const seen = new Map<string, number>();

assert.deepEqual(paginate([], seen), []);
// Loaded ten at a time: the last page fills up, then the next one opens.
assert.deepEqual(sizes(paginate(posts(0, 10), seen)), [10]);
assert.deepEqual(sizes(paginate(posts(0, 20), seen)), [12, 8]);
const before = paginate(posts(0, 30), seen);
assert.deepEqual(sizes(before), [12, 12, 6]);
// New posts join the first page; nobody else moves.
const after = paginate([...posts(100, 103), ...posts(0, 30)], seen);
assert.deepEqual(sizes(after), [15, 12, 6]);
assert.equal(after[0][0].uuid, "p100");
assert.deepEqual(after[1], before[1]);
// A post that goes leaves its page short, the pages after it stay as they are.
assert.deepEqual(sizes(paginate(posts(0, 30).filter((p) => p.uuid !== "p3"), new Map(seen))), [11, 12, 6]);
// A whole page gone, or the list re-sorted: still every post once, no holes.
assert.deepEqual(sizes(paginate(posts(12, 30), new Map(seen))), [12, 6]);
assert.equal(paginate(posts(0, 30).reverse(), new Map(seen)).flat().length, 30);
console.log("paginate ok");
