// node --experimental-strip-types src/modules/notepad/group.test.ts
import assert from "node:assert/strict";
import { noteGroup } from "./group.ts";

const now = new Date(2026, 11, 23, 9, 0);
const g = (...a: [number, number, number, number?, number?]) => noteGroup(new Date(...a), now);
assert.equal(g(2026, 11, 23, 0, 0), "today");
assert.equal(g(2026, 11, 22, 23, 59), "week");
assert.equal(g(2026, 11, 16, 0, 0), "week");
assert.equal(g(2026, 11, 15, 23, 59), "2026-12");
assert.equal(g(2025, 0, 2), "2025-01");
console.log("ok");
