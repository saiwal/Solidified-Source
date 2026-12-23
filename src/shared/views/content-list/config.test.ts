// node --experimental-strip-types src/shared/views/content-list/config.test.ts
import assert from "node:assert";
import { listConfig, listFromLink, listHref } from "./config.ts";

const c = listConfig({ title: "From *us*", types: ["post", "article", "nope"], topic: "#a_b & (c)*", order: "title", count: "3", look: "tiles" });
assert.deepEqual(c, { title: "From *us*", types: ["article", "post"], topic: "a_b & (c)*", order: "title", count: 3, look: "tiles" });
const href = listHref("https://h", "nick", c);
assert.match(href, /^https:\/\/h\/channel\/nick#hz-list&/);
assert.doesNotMatch(href.slice(9), /[()[\]*_\s]/); // nothing bbcode or markdown would eat
assert.deepEqual(listFromLink(href, " From *us* "), c);
assert.equal(listFromLink("https://h/articles/nick", "x"), null);
// Junk falls back; upcoming needs events alone.
assert.deepEqual(listConfig({ types: "x", order: "upcoming", count: 999, look: "?" }),
  { title: "", types: ["article"], topic: "", order: "new", count: 20, look: "list" });
assert.equal(listConfig({ types: ["event"], order: "upcoming" }).order, "upcoming");
console.log("ok");
