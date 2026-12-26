// node --experimental-strip-types src/shared/lib/prose.test.ts
import assert from "node:assert";
import { opensWithMedia } from "./prose.ts";

const yes = [
  '<img src="a.jpg">',
  '<p><img src="a.jpg"> a caption</p>',
  ' <p>&nbsp;<a href="/photo"><img src="a.jpg"></a></p>',
  '<div class="plyr"><video src="a.mp4"></video></div>',
  '<div><iframe src="https://example.com"></iframe></div>',
];
const no = [
  "",
  "<p>Text first, then <img src=\"a.jpg\"></p>",
  '<p><img class="emoji" src="smile.png"> hello</p>',
  "<h2>A headline</h2><img src=\"a.jpg\">",
  "<blockquote><img src=\"a.jpg\"></blockquote>",
];
for (const html of yes) assert.equal(opensWithMedia(html), true, html);
for (const html of no) assert.equal(opensWithMedia(html), false, html);

// Federated bodies: a long run of tags must not make the pattern back-track.
const t0 = performance.now();
opensWithMedia("<p> ".repeat(50_000));
assert.ok(performance.now() - t0 < 200, "slow on a long run of tags");

console.log("prose: ok");
