// node --experimental-strip-types src/modules/channel/widgets/bonsai.test.ts
import assert from "node:assert/strict";
import { growBonsai, seasonOf, type Run } from "./bonsai.ts";

const text = (rows: Run[][]) => rows.map((r) => r.map((x) => x.text).join("")).join("\n");
const count = (rows: Run[][], kind: string) =>
  rows.flat().filter((r) => kind.split("|").includes(r.kind)).reduce((n, r) => n + r.text.replace(/ /g, "").length, 0);

// Same input, same tree.
assert.equal(text(growBonsai("alice", 200, 12, 8, "summer")), text(growBonsai("alice", 200, 12, 8, "summer")));
// Different channels, different trees.
assert.notEqual(text(growBonsai("alice", 200, 12, 8, "summer")), text(growBonsai("bob", 200, 12, 8, "summer")));
// A busy year grows more wood than a quiet one.
assert.ok(count(growBonsai("alice", 1000, 0, 0, "summer"), "wood") > count(growBonsai("alice", 2, 0, 0, "summer"), "wood"));
// A quiet month is bare, an active one leafy; more posts never remove leaves.
assert.equal(count(growBonsai("alice", 200, 0, 0, "summer"), "leaf|bloom"), 0);
assert.ok(count(growBonsai("alice", 200, 3, 3, "summer"), "leaf|bloom") <= count(growBonsai("alice", 200, 10, 3, "summer"), "leaf|bloom"));
assert.ok(count(growBonsai("alice", 200, 10, 3, "summer"), "leaf|bloom") > 0);
// Nothing posted ever: still a sprout in a pot.
assert.ok(count(growBonsai("alice", 0, 0, 0, "winter"), "wood") > 0);
assert.equal(seasonOf(3), "spring");
assert.equal(seasonOf(11), "winter");

console.log(text(growBonsai("alice", 400, 14, 10, "spring")));
console.log("bonsai ok");
