// node --conditions=browser --experimental-strip-types src/modules/messenger/matrix/text.test.ts
import assert from "node:assert";
import { freeName, isMessage, safeName, splitLinks, summary } from "./text.ts";
import { emojiChar } from "@utsukta/spa-core/store/emoji-store";

const hrefs = (s: string) => splitLinks(s).flatMap((p) => p.href ?? []);

// ── what counts as a message, and what a quote or an alert says ──
const ev = (content: Record<string, unknown>, type = "m.room.message", redacted = false) =>
  ({ getType: () => type, getContent: () => content, isRedacted: () => redacted }) as never;
const re = { "m.in_reply_to": { event_id: "$1" } };
assert.ok(isMessage(ev({ body: "hi" })) && isMessage(ev({ body: "hi", "m.relates_to": re })) && isMessage(ev({}, "m.sticker")));
assert.ok(!isMessage(ev({ body: "* hi", "m.relates_to": { rel_type: "m.replace" } })), "an edit");
assert.ok(!isMessage(ev({}, "m.reaction")) && !isMessage(ev({}, "m.room.member")) && !isMessage(ev({}, "m.room.message", true)));
assert.equal(summary(ev({ body: "> <@a:x> old\n> text\n\nnew", "m.relates_to": re })), "new");
assert.equal(summary(ev({ body: "> a quote of my own" })), "> a quote of my own");
assert.equal(summary(ev({ msgtype: "m.image", body: "cat.png" })), "[image] cat.png");
assert.equal(summary(ev({ body: "cat" }, "m.sticker")), "[sticker] cat");
assert.equal(summary(ev({})), "");

// ── links ──
assert.deepEqual(splitLinks("see https://a.example/x, ok"), [
  { text: "see " }, { text: "https://a.example/x", href: "https://a.example/x" }, { text: ", ok" },
]);
assert.deepEqual(hrefs("(https://a.example/w/A_(b)). [https://b.example] “http://c.example”"), [
  "https://a.example/w/A_(b)", "https://b.example", "http://c.example",
]);
assert.deepEqual(hrefs("javascript:alert(1) xhttps://a.example https:// ftp://a.example"), []);
assert.deepEqual(hrefs('https://a.example/"onmouseover="x'), ["https://a.example/"]);
// Nothing is lost or repeated, whatever is in between.
const mixed = "a https://a.example/) https:// b\nhttps://b.example/?q=1&r=[2]…";
assert.equal(splitLinks(mixed).map((p) => p.text).join(""), mixed);
// A message built to be slow (the size Matrix allows) stays instant.
const start = performance.now();
splitLinks("https://a" + ")".repeat(65_000));
safeName(".".repeat(65_000) + "x");
assert(performance.now() - start < 500);

// ── attachment names ──
assert.equal(safeName("../../etc/passwd"), "_.._etc_passwd");
assert.equal(safeName(".htaccess"), "htaccess");
assert.equal(safeName(".."), "file");
assert.equal(safeName(""), "file");
assert.equal(safeName("a\u0000b\nc.png"), "a_b_c.png");
assert.equal(safeName("photo\u202Egnp.exe"), "photognp.exe");
assert.equal(safeName("रिपोर्ट.pdf"), "रिपोर्ट.pdf");
assert.equal(safeName("cat", "image/webp"), "cat.webp");
assert.equal(safeName("cat.png", "image/webp"), "cat.png");
assert.equal(safeName("x".repeat(300) + ".png"), "x".repeat(100) + ".png");
assert.equal(safeName("a\u2028b.png"), "a\u2028b.png"); // a line separator must not break the split

assert.equal(freeName("image.png", []), "image.png");
assert.equal(freeName("image.png", ["image.png", "image (1).png"]), "image (2).png");
assert.equal(freeName("résumé.pdf", ["Resume.PDF"]), "résumé (1).pdf");
assert.equal(freeName("README", ["readme"]), "README (1)");

// ── hub emoji → characters ──
const char = (filepath: string) => emojiChar({ shortname: ":x:", filepath });
assert.equal(char("addon/emoji/emojitwo/1f468-200d-1f373.png"), "👨‍🍳");
assert.equal(char("images/emoji/emojitwo/red_heart.png"), "❤️");
assert.equal(char("images/emoji/custom/blobs/cafe.png"), null); // the hub's own, though "cafe" is hex
assert.equal(char("addon/emoji/emojitwo/unknown_name.png"), null);

console.log("matrix text: ok");
