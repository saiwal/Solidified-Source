import assert from "node:assert/strict";
import { imagePath, newer, trustedImage } from "./scene-merge.ts";

const room = new Map([["a", { id: "a", version: 3 }], ["b", { id: "b", version: 5 }]]);
const local = [{ id: "a", version: 4 }, { id: "b", version: 5 }, { id: "c", version: 1 }];
assert.deepEqual(newer(local, room).map((e) => e.id), ["a", "c"], "edited and new go out; unchanged stays");
assert.deepEqual(newer([{ id: "b", version: 2 }], room), [], "an older local copy never overwrites the room");
assert.equal(imagePath("plans/garden.excalidraw", "0123456789abcdef", "image/png"), "plans/garden-01234567.png");
assert.equal(imagePath("x.excalidraw", "abcdefghij", "image/svg+xml"), "x-abcdefgh.svg");
assert.equal(imagePath("x.excalidraw", "abcdefghij", "image/jpeg"), "x-abcdefgh.jpg");
// Image entries from the room: only the path our own upload would make.
const id = "0123456789abcdef";
assert.ok(trustedImage("plans/garden.excalidraw", id, { mimeType: "image/png", path: "plans/garden-01234567.png" }));
assert.ok(!trustedImage("plans/garden.excalidraw", id, { mimeType: "image/png", path: "private/salary.png" }), "another file");
assert.ok(!trustedImage("plans/garden.excalidraw", id, { mimeType: "image/png", path: "plans/../private/garden-01234567.png" }), "traversal");
assert.ok(!trustedImage("plans/garden.excalidraw", id, { mimeType: "text/html", path: "plans/garden-01234567.html" }), "not an image");
console.log("scene-merge ok");
