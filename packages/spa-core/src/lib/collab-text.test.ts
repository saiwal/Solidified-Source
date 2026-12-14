import assert from "node:assert/strict";
import { mapSelection, splice } from "./collab-text.ts";

// A textarea edit → one splice.
assert.equal(splice("abc", "abc"), null);
assert.deepEqual(splice("hello world", "hello brave world"), { at: 6, del: 0, ins: "brave " });
assert.deepEqual(splice("hello world", "hello"), { at: 5, del: 6, ins: "" });
assert.deepEqual(splice("aaa", "aaaa"), { at: 3, del: 0, ins: "a" }, "repeats: prefix first");
assert.deepEqual(splice("abc", "xyz"), { at: 0, del: 3, ins: "xyz" });

// Someone else's change moves our caret only when it lands before it.
assert.deepEqual(mapSelection([{ insert: ">> " }], 5, 5), [8, 8], "insert before");
assert.deepEqual(mapSelection([{ retain: 9 }, { insert: "!" }], 5, 5), [5, 5], "insert after");
assert.deepEqual(mapSelection([{ retain: 5 }, { insert: "X" }], 5, 5), [5, 5], "insert at the caret stays behind it");
assert.deepEqual(mapSelection([{ delete: 3 }], 5, 8), [2, 5], "delete before a selection");
assert.deepEqual(mapSelection([{ retain: 4 }, { delete: 4 }], 5, 10), [4, 6], "delete across the start");
assert.deepEqual(mapSelection([{ retain: 2 }, { insert: "ab" }, { retain: 1 }, { delete: 1 }], 4, 4), [5, 5]);
console.log("collab-text ok");
