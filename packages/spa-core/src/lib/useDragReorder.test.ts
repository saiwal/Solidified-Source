// node --conditions=browser --experimental-strip-types packages/spa-core/src/lib/useDragReorder.test.ts
import assert from "node:assert/strict";
import { dropSlot } from "./useDragReorder.ts";

const col = (...ys: number[]) => ys.map((y) => ({ x: 100, y }));
const at = (x: number, y: number) => ({ x, y });
const list = col(20, 60, 100, 140);

// The pointer is on a handle at the left edge, not at the row's centre.
assert.equal(dropSlot(list, 0, at(10, 25)), 0, "barely moved: stays");
assert.equal(dropSlot(list, 0, at(10, 55)), 0, "not past the next one's centre yet");
assert.equal(dropSlot(list, 0, at(10, 65)), 1);
assert.equal(dropSlot(list, 0, at(10, 150)), 3, "to the very end");
assert.equal(dropSlot(list, 3, at(10, 10)), 0, "to the very start");
assert.equal(dropSlot(list, 2, at(10, 45)), 1);
// Entries of different heights don't flicker: once swapped, the same pointer
// position keeps them that way. [dragged a, other b] becomes [b, a].
for (const [a, b] of [[50, 30], [30, 50], [20, 200]])
  for (let y = 0; y <= a + b; y++)
    if (dropSlot(col(a / 2, a + b / 2), 0, at(10, y)) === 1)
      assert.equal(dropSlot(col(b / 2, b + a / 2), 1, at(10, y)), 1, `settled at ${y} of ${a}/${b}`);
assert.equal(dropSlot([null, ...col(20, 60)], 2, at(10, -50)), 1, "never above an unregistered heading");
const row = [0, 50, 100].map((x) => ({ x, y: 10 }));
assert.equal(dropSlot(row, 0, at(120, 12)), 2, "a row of tabs");
console.log("drag: ok");
