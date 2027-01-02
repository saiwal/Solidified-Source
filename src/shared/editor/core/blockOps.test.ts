// node --experimental-strip-types src/shared/editor/core/blockOps.test.ts
//
// The toolbar's DOM edits, on domino: "[" and "]" in the input stand for the
// ends of the selection ("|" for a bare caret) and come back out the same way.
import assert from "node:assert";
import { createRequire, registerHooks } from "node:module";
const domino = createRequire(import.meta.url)("@mixmark-io/domino");
registerHooks({
  resolve: (spec, ctx, next) =>
    next(spec.startsWith("./") && ctx.parentURL?.includes("/editor/core/") && !/\.ts$/.test(spec) ? `${spec}.ts` : spec, ctx),
});
const { toggleList, toggleCodeBlock, wrapBlock, unwrapBlock, insertBlock, stripMark, quoteAt, lastLine } = await import("./blockOps.ts");

const doc = domino.createDocument("<body></body>");
// domino has no ParentNode.append/prepend.
const nodes = (a: any[]) => a.map((n) => (typeof n === "string" ? doc.createTextNode(n) : n));
const proto = Object.getPrototypeOf(Object.getPrototypeOf(doc.createElement("div")));
proto.append = function (...a: any[]) { nodes(a).forEach((n) => this.appendChild(n)); };
proto.prepend = function (...a: any[]) { const f = this.firstChild; nodes(a).forEach((n) => this.insertBefore(n, f)); };
const run = (html: string, fn: (s: any, m: any) => void) => {
  const s = doc.createElement("div");
  doc.body.appendChild(s);
  s.innerHTML = html.replace("|", '<i id="s"></i><i id="e"></i>').replace("[", '<i id="s"></i>').replace("]", '<i id="e"></i>');
  fn(s, { start: s.querySelector("#s"), end: s.querySelector("#e") });
  const out = s.innerHTML.replace('<i id="s"></i><i id="e"></i>', "|").replace('<i id="s"></i>', "[").replace('<i id="e"></i>', "]");
  s.remove();
  return out;
};
const el = (n: string) => doc.createElement(n);
const quote = (s: any, m: any) => { const q = quoteAt(m.start, s); q ? unwrapBlock(q) : wrapBlock(s, m, el("blockquote")); };
const list = (k: any) => (s: any, m: any) => toggleList(s, m, k);
const spoiler = (s: any, m: any) => { const d = el("details"), b = el("div"); d.append(b); wrapBlock(s, m, d, b, true); };
const strip = (sel: string) => (s: any, m: any) => stripMark(s, m, (e: any) => e.matches(sel));
const END = "<p><br></p>";
const CK = '<ul class="checklist" style="list-style-type: none;">', BOX = '<input type="checkbox">&nbsp;', AL = '<ol class="listloweralpha" style="list-style-type: lower-alpha;">';

const CASES: [string, string, (s: any, m: any) => void, string][] = [
  // Lines, in every shape the surface has them
  ["bare line", "a<br>b|<br>c", list("bullet"), "a<br><ul><li>b|</li></ul>c"],
  ["bare first line", "a|<div>b</div>", list("bullet"), "<ul><li>a|</li></ul><div>b</div>"],
  ["line in a paragraph", "<p>a<br>b|<br>c</p>", list("number"), "<p>a<br></p><ol><li>b|</li></ol><p>c</p>"],
  ["lines across paragraphs", "<p>[a</p>\n<p>b]</p>\n<p>c</p>", list("alpha"), `${AL}<li>[a</li><li>b]</li></ol><p>c</p>`],
  ["blank lines make no items", "[a<br><br>b]", list("bullet"), `<ul><li>[a</li><li>b]</li></ul>${END}`],
  ["mark across lines", "<b>[a<br>b]</b>", list("bullet"), `<ul><li><b>[a</b></li><li><b>b]</b></li></ul>${END}`],
  ["empty surface", "|", list("check"), `${CK}<li>${BOX}|<br></li></ul>${END}`],
  ["checklist keeps the text", "a|<br>b", list("check"), `${CK}<li>${BOX}a|</li></ul>b`],
  // Lists
  ["change kind", "<ul><li>a|</li></ul>", list("alpha"), `${AL}<li>a|</li></ol>`],
  ["toggle one item off", "<ul><li>a</li><li>b|</li><li>c</li></ul>", list("bullet"), "<ul><li>a</li></ul><div>b|</div><ul><li>c</li></ul>"],
  ["toggle checklist off", `${CK}<li>${BOX}a|</li></ul>`, list("check"), "<div>a|</div>"],
  ["toggle sub-item off", "<ul><li>a<ul><li>b|</li></ul></li></ul>", list("bullet"), "<ul><li>a</li><li>b|</li></ul>"],
  ["join the list above", "<ul><li>a</li></ul>b|", list("bullet"), `<ul><li>a</li><li>b|</li></ul>${END}`],
  // Quote, code, spoiler
  ["quote a line", "a<br>b|<br>c", quote, "a<br><blockquote>b|</blockquote>c"],
  ["unquote", "a<br><blockquote>b|</blockquote>c", quote, "a<br><div>b|</div>c"],
  ["quote paragraphs", "<p>[a</p><p>b]</p><p>c</p>", quote, "<blockquote><p>[a</p><p>b]</p></blockquote><p>c</p>"],
  ["code block", "[a<br>  <b>b</b>]<br>c", toggleCodeBlock, "<pre><code>[a\n  b]</code></pre>c"],
  ["code block off", "<pre><code>a|\nb</code></pre>", toggleCodeBlock, "<div>a|<br>b</div>"],
  ["spoiler takes the words only", "one [two] three", spoiler, "one <details><div>[two]</div></details> three"],
  ["spoiler in a paragraph", "<p>one [two]</p><p>x</p>", spoiler, "<p>one </p><details><div><p>[two]</p></div></details><p>x</p>"],
  // Inserts
  ["rule mid-text", "<p>a|b</p>", (s, m) => insertBlock(s, m, el("hr")), "<p>a</p><hr><p>|b</p>"],
  ["rule at a line's end", "a|<br>b", (s, m) => insertBlock(s, m, el("hr")), "a<hr><div>|<br></div>b"],
  ["rule at the end", "a|", (s, m) => insertBlock(s, m, el("hr")), "a<hr><p>|<br></p>"],
  ["rule inside a mark", "<b>a|b</b>", (s, m) => insertBlock(s, m, el("hr")), "<b>a</b><hr>|<b>b</b>"],
  // Marks
  ["part of a mark", "<s>a [b] c</s>", strip("s"), "<s>a </s>[b]<s> c</s>"],
  ["nested", "<s>a<b>[b]</b></s>", strip("s"), "<s>a</s><b>[b]</b>"],
  ["several", "<b>a[a</b> x <b>b]b</b>", strip("b"), "<b>a</b>[a x b]<b>b</b>"],
];
for (const [name, html, fn, want] of CASES) assert.equal(run(html, fn), want, name);

// Where typing at the end goes: into the last paragraph, never after it.
for (const [html, want] of [
  ["<p>@{a@b.c} </p>", "P"], ["<p>a</p>\n<p>b</p>\n", "P"], ["<ul><li>x</li></ul><p><br></p>", "P"],
  ["<p>a</p>tail", "DIV"], ["@{a@b.c} ", "DIV"], ["a <b>b</b>", "DIV"], ["", "DIV"],
]) {
  const s = el("div");
  s.innerHTML = html;
  assert.equal(lastLine(s).nodeName, want, `last line of ${html}`);
}
console.log("blockOps: ok");
