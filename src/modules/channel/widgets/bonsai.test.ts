// node --experimental-strip-types src/modules/channel/widgets/bonsai.test.ts
import assert from "node:assert/strict";
import { growBonsai, seasonOf, type Run } from "./bonsai.ts";

const text = (rows: Run[][]) => rows.map((r) => r.map((x) => x.text).join("")).join("\n");
const count = (rows: Run[][], kind: string) =>
  rows.flat().filter((r) => kind.split("|").includes(r.kind)).reduce((n, r) => n + r.text.replace(/ /g, "").length, 0);
// Leaves are the block glyphs (the pot rim's "_" shares leaf colour 2 in cbonsai).
const leaves = (rows: Run[][]) => (text(rows).match(/[█▒░]/g) ?? []).length;
const wood = (age: number, year: number) => count(growBonsai("alice", age, year, 0, 0, "summer"), "p20|p20b|p21|p21b|p24");

// Same input, same tree; different channels, different trees.
assert.equal(text(growBonsai("alice", 400, 200, 12, 8, "summer")), text(growBonsai("alice", 400, 200, 12, 8, "summer")));
assert.notEqual(text(growBonsai("alice", 400, 200, 12, 8, "summer")), text(growBonsai("bob", 400, 200, 12, 8, "summer")));
// Age sets the size: an old quiet channel outgrows a new busy one.
assert.ok(wood(1500, 0) > wood(20, 300));
assert.ok(wood(1500, 0) > wood(7, 0));
// A quiet month is bare, an active one leafy; more posts never remove leaves.
assert.equal(leaves(growBonsai("alice", 400, 200, 0, 0, "summer")), 0);
assert.ok(leaves(growBonsai("alice", 400, 200, 3, 3, "summer")) <= leaves(growBonsai("alice", 400, 200, 10, 3, "summer")));
assert.ok(leaves(growBonsai("alice", 400, 200, 10, 3, "summer")) > 0);
// Brand new, nothing posted: still a sprout in a pot.
assert.ok(wood(0, 0) > 0);
assert.equal(seasonOf(3), "spring");
assert.equal(seasonOf(11), "winter");

console.log("bonsai ok");
