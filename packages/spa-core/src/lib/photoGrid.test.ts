// node --experimental-strip-types packages/spa-core/src/lib/photoGrid.test.ts
import assert from "node:assert/strict";
import { photoGrid } from "./photoGrid.ts";
const i = (n: number) => `<img class="zrl" src="https://h/photo/a${n}-2.jpg#grid" alt="x">`;
const two = `<p>a</p>${i(1)}<br />\n${i(2)}b`;
const out = `<p>a</p><span class="hz-photo-grid" data-n="2">${i(1)}${i(2)}</span>b`;
assert.equal(photoGrid(two), out);
assert.equal(photoGrid(out), out, "idempotent");
assert.equal(photoGrid('<img src="https://h/photo/a-2.jpg">'), '<img src="https://h/photo/a-2.jpg">');
assert.equal((photoGrid(`${i(1)} text ${i(2)}`).match(/hz-photo-grid/g) ?? []).length, 2, "text splits a grid");
console.log("ok photoGrid");
