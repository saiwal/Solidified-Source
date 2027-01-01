// node --experimental-strip-types packages/spa-core/src/lib/date.test.ts
import assert from "node:assert/strict";
import { dayAge, listDate, shortDate, shortSpan, utcDate } from "./date.ts";

const M = 60, H = 60 * M, D = 24 * H;
assert.deepEqual([0, 45, 5 * M, 3 * H, 2 * D].map((s) => shortSpan(s, "en")), ["0s", "45s", "5m", "3h", "2d"]);
// Rounds up into the next unit instead of saying 60m or 24h; a clock ahead of ours is no minus.
assert.deepEqual([59.8 * M, 23.9 * H, -5].map((s) => shortSpan(s, "en")), ["1h", "1d", "0s"]);
assert.notEqual(shortSpan(2 * D, "de"), shortSpan(2 * D, "en"));

const now = new Date(2027, 0, 1, 9, 0), at = (...a: [number, number, number, number?]) => new Date(...a);
// Yesterday evening is yesterday, though it's only ten hours ago.
assert.deepEqual([at(2027, 0, 1, 1), at(2026, 11, 31, 23), at(2026, 11, 25, 8)].map((d) => dayAge(d, now)), [0, 1, 7]);
assert.equal(listDate(at(2026, 11, 28, 9), "en", now), "4d");
// After a week the date; the year only when it isn't obvious, so not just because it's January.
assert.equal(listDate(at(2026, 11, 23, 9), "en-GB", now), "23 Dec");
assert.equal(listDate(at(2025, 10, 27, 9), "en-GB", now), "27 Nov 2025");
assert.match(shortDate(at(2027, 0, 3, 14), "en-GB", { time: true, now }), /^3 Jan.* 14:00$/);
assert.equal(utcDate("2027-01-01 09:00:00").toISOString(), "2027-01-01T09:00:00.000Z");
console.log("date ok");
