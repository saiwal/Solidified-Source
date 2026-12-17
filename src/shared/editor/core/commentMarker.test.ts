// node --experimental-strip-types src/shared/editor/core/commentMarker.test.ts
//
// Review comments anchor to the article text with a plain-text marker,
// [comment=<id>]words[/comment] (Api/ArticleReview.php), spelled the same in
// every format. It must survive the visual editor's round trip byte-for-byte
// in each of them, or opening the Write tab would drop every anchor (and
// wysiwygSafe would lock the visual view for any article under review).
// Same domino shim as editableBbcode.test.ts.
import assert from "node:assert";
import { createRequire, registerHooks } from "node:module";

const domino = createRequire(import.meta.url)("@mixmark-io/domino");
registerHooks({
  resolve(spec, ctx, next) {
    return spec.startsWith(".") && !/\.[a-z]+$/i.test(spec)
      ? next(`${spec}.ts`, ctx)
      : next(spec, ctx);
  },
});
const win = domino.createWindow("<body></body>");
(globalThis as any).window = win;
(globalThis as any).document = win.document;
(globalThis as any).Node = { TEXT_NODE: 3, ELEMENT_NODE: 1 };
(globalThis as any).DOMParser = class {
  parseFromString(html: string) { return domino.createDocument(`<body>${html}</body>`); }
};

const { sourceToHtml } = await import("./sourceToHtml.ts");
const { htmlToSource } = await import("./htmlToSource.ts");

const trip = (body: string, mime: any) => {
  const el = win.document.createElement("div");
  el.innerHTML = sourceToHtml(body, mime);
  return htmlToSource(el.innerHTML, mime);
};

const CASES: [string, string][] = [
  ["text/bbcode",   "Before [comment=c1a2b3]the quoted words[/comment] after."],
  ["text/bbcode",   "[b]Bold[/b] and [comment=c9]plain[/comment] text.\n\nSecond [comment=c8]para[/comment]."],
  ["text/markdown", "Before [comment=c1a2b3]the quoted words[/comment] after."],
  ["text/markdown", "**Bold** and [comment=c9]plain[/comment] text.\n\nSecond [comment=c8]para[/comment]."],
  ["text/html",     "<p>Before [comment=c1a2b3]the quoted words[/comment] after.</p>"],
];
let fail = 0;
for (const [mime, body] of CASES) {
  const got = trip(body, mime);
  try { assert.strictEqual(got, body); console.log("ok   ", mime, JSON.stringify(body)); }
  catch { fail++; console.log("FAIL ", mime, "\n  in ", JSON.stringify(body), "\n  out", JSON.stringify(got)); }
}
if (fail) process.exit(1);
