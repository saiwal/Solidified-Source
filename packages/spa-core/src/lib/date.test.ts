// node --experimental-strip-types packages/spa-core/src/lib/date.test.ts
import assert from "node:assert/strict";
import { shortSpan } from "./date.ts";

const M = 60, H = 60 * M, D = 24 * H;
assert.deepEqual([0, 45, 5 * M, 3 * H, 2 * D].map((s) => shortSpan(s, "en")), ["0s", "45s", "5m", "3h", "2d"]);
// Rounds up into the next unit instead of saying 60m or 24h; a clock ahead of ours is no minus.
assert.deepEqual([59.8 * M, 23.9 * H, -5].map((s) => shortSpan(s, "en")), ["1h", "1d", "0s"]);
assert.notEqual(shortSpan(2 * D, "de"), shortSpan(2 * D, "en"));
console.log("date ok");
