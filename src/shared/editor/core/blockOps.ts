/**
 * The toolbar's structural edits on the WYSIWYG surface, as plain DOM work.
 *
 * execCommand can't be trusted with these. insertHTML re-fits what it is given
 * into the caret's inline context: a spoiler around two words lost its
 * <details>, a named quote left its author in the paragraph above, and
 * insertOrderedList + re-insert turned a lettered list into a numbered one.
 * Undo doesn't depend on it either — RichEditor keeps its own history
 * (editHistory.ts) — so callers just fire an `input` event afterwards.
 *
 * The selection is held as two marker elements (withMarkers), which survive
 * every split and move; the operations below only ever see those, never a
 * Range, so they run in node against domino (blockOps.test.ts).
 */

import { outdentListItem } from "./listIndent";

export type ListKind = "bullet" | "number" | "alpha" | "check";
export interface Markers { start: Element; end: Element }

const ZWSP_RE = /\u200B/g;
const BLOCK = /^(DIV|P|H[1-6]|BLOCKQUOTE|PRE|UL|OL|DL|TABLE|HR|DETAILS|CENTER)$/;
const isBlock = (n: Node | null | undefined): n is HTMLElement => !!n && BLOCK.test(n.nodeName);
const isBr = (n: Node | null | undefined) => n?.nodeName === "BR";
const isList = (n: Node | null | undefined): n is HTMLElement => n?.nodeName === "UL" || n?.nodeName === "OL";

/** A <p>/<div> that is only "one or more lines", so an edit may take it apart. */
const isWrapper = (n: Node | null | undefined): n is HTMLElement =>
  !!n && (n.nodeName === "P" || n.nodeName === "DIV") &&
  !(n as Element).getAttribute("contenteditable") &&
  !(n as Element).getAttribute("style") &&
  !(n as Element).getAttribute("class");

/** No text and nothing that shows (images, embeds, checkboxes). */
export const isEmpty = (n: Node): boolean => {
  if ((n.textContent ?? "").replace(ZWSP_RE, "").trim()) return false;
  const el = n as Element;
  const seen = "img,video,audio,hr,table,input,[contenteditable]";
  return n.nodeType !== 1 || !(el.matches(seen) || el.querySelector(seen));
};

const childOf = (top: Node, n: Node): Node => {
  while (n.parentNode !== top) n = n.parentNode!;
  return n;
};

/** Split every ancestor of `node` below `top`, so `node` starts a child of `top`. */
function splitBefore(node: Node, top: Node): Node {
  while (node.parentNode !== top) {
    const p = node.parentNode as Element;
    if (node.previousSibling) {
      const right = p.cloneNode(false) as Element;
      for (let n: Node | null = node; n;) { const next: Node | null = n.nextSibling; right.appendChild(n); n = next; }
      p.after(right);
      node = right;
    } else node = p;
  }
  return node;
}

/** The first node after `node` in `top`, climbing out of finished ancestors. */
function following(node: Node, top: Node): Node | null {
  while (!node.nextSibling) {
    if (node.parentNode === top) return null;
    node = node.parentNode!;
  }
  return node.nextSibling;
}

/** The element whose children are the lines around the selection. */
function container(surface: Element, m: Markers): Element {
  let el = m.start.parentElement!;
  const holdsLines = (e: Element): boolean =>
    /^(LI|TD|TH|BLOCKQUOTE|CENTER|PRE)$/.test(e.nodeName) || e.parentElement!.nodeName === "DETAILS" || (e.nodeName === "DIV" && !(isWrapper(e) as boolean));
  while (el !== surface && !(el.contains(m.end) && holdsLines(el))) el = el.parentElement!;
  return el;
}

/** The newlines marked leaves between blocks: text nodes that are no line of anything. */
const isGap = (n: Node | null) => n?.nodeType === 3 && /^\s*\n\s*$/.test(n.textContent ?? "");

/** Lift blocks out of wrappers (Chrome leaves <h2>s inside <p>s) and <br>s out of inline marks. */
function flatten(top: Element) {
  if (top.nodeName === "PRE") return;
  for (const n of Array.from(top.childNodes)) {
    if (isGap(n) && (!n.previousSibling || isBlock(n.previousSibling) || !n.nextSibling || isBlock(n.nextSibling))) n.parentNode!.removeChild(n);
  }
  for (const w of Array.from(top.childNodes)) {
    if (!isWrapper(w)) continue;
    flatten(w);
    for (const b of Array.from(w.childNodes)) if (isBlock(b)) {
      splitBefore(b, top);
      const next = b.nextSibling;
      if (next) splitBefore(next, top);
      const holder = b.parentNode as Element;
      holder.replaceWith(b);
    }
    if (!w.firstChild) w.remove();
  }
  for (const br of Array.from(top.querySelectorAll("br"))) {
    let p: Element = br.parentElement!;
    if (p === top || br.closest("[contenteditable=false]")) continue;
    while (p !== top && !/^(LI|TD|TH)$/.test(p.nodeName) && !(isBlock(p) as boolean)) p = p.parentElement!;
    if (p !== top) continue;
    splitBefore(br, top);
    if (br.nextSibling) splitBefore(br.nextSibling, top);
    (childOf(top, br) as Element).replaceWith(br);
  }
}

/**
 * Take the selected part out of the document, leaving `at` where it stood.
 * By default that is every line the selection touches; `exact` takes only
 * what is selected. A bare line's terminating <br> goes with it: the block
 * that replaces the line ends it already.
 */
function take(surface: Element, m: Markers, exact = false): { nodes: Node[]; at: Comment; eol: boolean } {
  const top = container(surface, m);
  flatten(top);
  const lineTop = (n: Node) => { const c = childOf(top, n); return isWrapper(c) ? c : top; };

  let from: Node = m.start;
  let to: Node = m.end;
  if (!exact) {
    from = childOf(lineTop(from), from);
    while (!isBlock(from) && from.previousSibling && !isBr(from.previousSibling) && !isBlock(from.previousSibling)) from = from.previousSibling;
    to = childOf(lineTop(to), to);
    while (!isBlock(to) && to.nextSibling && !isBr(to.nextSibling) && !isBlock(to.nextSibling)) to = to.nextSibling;
  }
  const first = splitBefore(from, top);
  const br = isBlock(to) ? null : following(to, lineTop(to));
  let after = following(to, top);
  // Whether the selection ran to the end of its line, so `after` is another one.
  const eol = isBr(br) || !following(to, lineTop(to));
  if (br && br === after && isBr(br)) {
    after = following(br, top);
    br.parentNode!.removeChild(br);
  }
  if (after) after = splitBefore(after, top);

  const at = surface.ownerDocument.createComment("");
  top.insertBefore(at, first);
  const nodes: Node[] = [];
  for (let n = at.nextSibling; n && n !== after; n = at.nextSibling) nodes.push(top.removeChild(n));
  return { nodes, at, eol };
}

/** `nodes` cut into lines: a wrapper's own <br>s count, a heading is one line, other blocks stay whole. */
function toLines(nodes: Node[]): { nodes: Node[]; block: boolean; para: boolean }[] {
  const out: { nodes: Node[]; block: boolean; para: boolean }[] = [];
  let cur: Node[] | null = null;
  const push = () => { if (cur) out.push({ nodes: cur, block: false, para: false }); cur = null; };
  for (const n of nodes) {
    if (isWrapper(n) || /^H[1-6]$/.test(n.nodeName)) {
      push();
      const i = out.length;
      out.push(...toLines(Array.from(n.childNodes)));
      if (i === out.length) out.push({ nodes: [], block: false, para: false });
      out[i].para = n.nodeName === "P";
    } else if (isBlock(n)) { push(); out.push({ nodes: [n], block: true, para: false }); }
    else if (isBr(n)) { cur ??= []; push(); }
    else (cur ??= []).push(n);
  }
  push();
  return out;
}

const filler = (el: Element) => {
  if (!el.querySelector("br") && isEmpty(el)) el.appendChild(el.ownerDocument.createElement("br"));
  return el;
};

/** Put `what` where the text was; the last thing on the surface gets a line after it for the caret to reach. */
function place(surface: Element, at: Comment, what: Element | DocumentFragment): Element {
  const doc = surface.ownerDocument;
  const last = (what.nodeType === 11 ? what.lastChild : what) as Element;
  at.parentNode!.replaceChild(what, at);
  if (!last.nextSibling && last.parentNode === surface) {
    const p = doc.createElement("p");
    p.appendChild(doc.createElement("br"));
    surface.appendChild(p);
  }
  return last;
}

/** Caret after `block`: on what followed it in its line, or (`eol`) on a line of its own. */
function landAfter(block: Element, m: Markers, eol: boolean) {
  const next = block.nextSibling;
  if (isWrapper(next) && (!eol || isEmpty(next))) next.prepend(m.start, m.end);
  else if (!next || isBlock(next) || (eol && !isBr(next))) {
    const line = block.ownerDocument.createElement("div");
    line.append(m.start, m.end, block.ownerDocument.createElement("br"));
    block.after(line);
  } else block.after(m.start, m.end);
}

/** Replace the selection with `what`; the caret goes into `into`, or after it. */
export function insertBlock(surface: Element, m: Markers, what: Element | DocumentFragment, into?: Element | null) {
  const { at, eol } = take(surface, m, true);
  const last = place(surface, at, what);
  if (into) into.prepend(m.start, m.end);
  else landAfter(last, m, eol);
}

/** Wrap in `block`: its `body` gets the selected lines (or, `exact`, just the selection). */
export function wrapBlock(surface: Element, m: Markers, block: Element, body: Element = block, exact = false) {
  const { nodes, at } = take(surface, m, exact);
  nodes.forEach((n) => { if (isWrapper(n)) filler(n); });
  body.append(...nodes);
  filler(body);
  place(surface, at, block);
}

const closest = (m: Markers, surface: Element, sel: string): HTMLElement | null => {
  const el = m.start.closest(sel) as HTMLElement | null;
  return el && el !== surface && surface.contains(el) ? el : null;
};

/** The quote `at` sits in. A rendered spoiler's <blockquote> is only its styling. */
export const quoteAt = (at: Element, surface: Element): HTMLElement | null => {
  const q = at.closest("blockquote");
  return q && q !== surface && surface.contains(q) && q.parentElement!.nodeName !== "DETAILS" ? (q as HTMLElement) : null;
};

/** Dissolve a block into its lines. */
export function unwrapBlock(el: Element) {
  const doc = el.ownerDocument;
  const label = el.previousElementSibling;
  if (el.nodeName === "BLOCKQUOTE" && label?.classList.contains("bb-quote")) label.remove();
  const kids = Array.from(el.childNodes);
  if (kids.some(isBlock)) { el.replaceWith(...kids); return; }
  const line = doc.createElement("div");
  line.append(...kids);
  el.replaceWith(filler(line));
}

/** The selected lines as one code block; inside one already, back to plain lines. */
export function toggleCodeBlock(surface: Element, m: Markers) {
  const doc = surface.ownerDocument;
  const pre = closest(m, surface, "pre");
  if (pre) {
    const line = doc.createElement("div");
    const code = pre.querySelector("code") ?? pre;
    code.normalize();
    for (const n of Array.from(code.childNodes)) {
      if (n.nodeType !== 3) { line.appendChild(n); continue; }
      (n.textContent ?? "").split("\n").forEach((t, i) => {
        if (i) line.appendChild(doc.createElement("br"));
        if (t) line.appendChild(doc.createTextNode(t));
      });
    }
    pre.replaceWith(filler(line));
    return;
  }
  const { nodes, at } = take(surface, m);
  const code = doc.createElement("code");
  toLines(nodes).forEach((l, i) => {
    if (i) code.appendChild(doc.createTextNode(l.para ? "\n\n" : "\n"));
    // Text only (code has no formatting), the markers kept in their place.
    const walk = (n: Node): void => {
      if (n === m.start || n === m.end) code.appendChild(n);
      else if (n.nodeType === 3) code.appendChild(doc.createTextNode((n.textContent ?? "").replace(/\u00a0/g, " ")));
      else if (isBr(n)) code.appendChild(doc.createTextNode("\n"));
      else Array.from(n.childNodes).forEach(walk);
    };
    l.nodes.forEach(walk);
  });
  const pre2 = doc.createElement("pre");
  pre2.appendChild(code);
  filler(code);
  place(surface, at, pre2);
}

// ── Lists ────────────────────────────────────────────────────────────────────

const boxOf = (li: Element) => Array.from(li.children).find((c) => c.nodeName === "INPUT");

export const kindOf = (l: Element): ListKind =>
  l.nodeName === "UL"
    ? (l.classList.contains("checklist") || Array.from(l.children).some(boxOf) ? "check" : "bullet")
    : (/lower-alpha/.test(l.getAttribute("style") ?? "") || l.classList.contains("listloweralpha") ? "alpha" : "number");

/** The markup bbcode.ts renders for each kind, which both serializers read back. */
function emptyList(doc: Document, kind: ListKind): Element {
  const l = doc.createElement(kind === "bullet" || kind === "check" ? "ul" : "ol");
  if (kind === "alpha") { l.className = "listloweralpha"; l.setAttribute("style", "list-style-type: lower-alpha;"); }
  if (kind === "check") { l.className = "checklist"; l.setAttribute("style", "list-style-type: none;"); }
  return l;
}

export function setBox(li: Element, on: boolean) {
  const box = boxOf(li);
  if (on && !box) {
    const b = li.ownerDocument.createElement("input");
    b.setAttribute("type", "checkbox");
    // Non-breaking: Chrome swallows a plain space once you type after it.
    li.prepend(b, li.ownerDocument.createTextNode("\u00a0"));
  } else if (!on && box) {
    const sp = box.nextSibling;
    if (sp?.nodeType === 3) sp.textContent = (sp.textContent ?? "").replace(/^\s/, "");
    box.remove();
  }
}

/** A list button: make a list, change its kind, or — the kind it already is — take the lines out of it. */
export function toggleList(surface: Element, m: Markers, kind: ListKind) {
  const doc = surface.ownerDocument;
  const cur = closest(m, surface, "ul, ol");
  if (cur && cur.contains(m.end)) {
    if (kindOf(cur) !== kind) {
      const n = emptyList(doc, kind);
      n.append(...Array.from(cur.childNodes));
      Array.from(n.children).forEach((li) => { if (li.nodeName === "LI") setBox(li, kind === "check"); });
      cur.replaceWith(n);
      return;
    }
    // Only the touched items leave; the rest stays a list on either side.
    const items = Array.from(cur.children);
    const has = (x: Element) => items.findIndex((li) => li.contains(x));
    const a = has(m.start), b = Math.max(a, has(m.end));
    if (cur.parentElement!.nodeName === "LI") { // a sub-list: one level out, as Shift+Tab does
      items.slice(a, b + 1).reverse().forEach((li) => outdentListItem(li as HTMLElement));
      return;
    }
    const tail = cur.cloneNode(false) as Element;
    tail.append(...items.slice(b + 1));
    if (tail.firstChild) cur.after(tail);
    const out: Node[] = [];
    for (const li of items.slice(a, b + 1)) {
      setBox(li, false);
      const line = doc.createElement("div");
      for (const n of Array.from(li.childNodes)) if (!isBlock(n)) line.appendChild(n);
      if (line.firstChild || !li.firstChild) out.push(filler(line));
      out.push(...Array.from(li.childNodes)); // sub-lists, paragraphs
      li.remove();
    }
    cur.after(...out);
    if (!cur.children.length) cur.remove();
    return;
  }

  const { nodes, at } = take(surface, m);
  const list = emptyList(doc, kind);
  const lines = toLines(nodes);
  // Blank lines between the selected ones don't become empty items.
  const real = lines.filter((l) => l.nodes.some((n) => !isEmpty(n)));
  for (const l of real.length ? lines : lines.slice(0, 1)) {
    if (l.block && isList(l.nodes[0])) {
      list.append(...Array.from(l.nodes[0].childNodes));
    } else if (real.length && !real.includes(l)) {
      const held = [m.start, m.end].filter((x) => l.nodes.some((n) => n.contains(x)));
      (list.lastElementChild ?? list).append(...held);
    } else {
      const li = doc.createElement("li");
      li.append(...l.nodes);
      list.appendChild(filler(li));
    }
  }
  if (!list.children.length) list.appendChild(filler(doc.createElement("li")));
  // A marker on a skipped leading blank line belongs in the first item.
  for (const s of [m.end, m.start]) if (s.parentElement === list || !list.contains(s)) list.firstElementChild!.prepend(s);
  Array.from(list.children).forEach((li) => { if (li.nodeName === "LI") setBox(li, kind === "check"); });
  place(surface, at, list);
  // Next to a list of the same kind, they are one list.
  for (const side of [list.previousSibling, list.nextSibling]) {
    if (!isList(side) || kindOf(side) !== kind) continue;
    side === list.previousSibling ? list.prepend(...Array.from(side.childNodes)) : list.append(...Array.from(side.childNodes));
    side.remove();
  }
}

// ── Inline marks ─────────────────────────────────────────────────────────────

/**
 * Take the mark `test` describes off the selection only, splitting an element
 * that reaches past it. `unstyle` may clear just its own style off an element
 * that carries others too, returning true when the element should stay.
 */
export function stripMark(surface: Element, m: Markers, test: (el: Element) => boolean, unstyle?: (el: HTMLElement) => boolean) {
  const outermost = (n: Element) => {
    let hit: HTMLElement | null = null;
    for (let p = n.parentElement; p && p !== surface; p = p.parentElement) if (test(p)) hit = p;
    return hit;
  };
  const head = outermost(m.start);
  if (head) splitBefore(m.start, head.parentNode!);
  const tail = outermost(m.end);
  const next = tail && following(m.end, tail);
  if (next) splitBefore(next, tail!.parentNode!);
  // Every marked element that reaches between the markers is now wholly selected.
  const inside = (el: Element) =>
    (el.contains(m.start) || !!(m.start.compareDocumentPosition(el) & 4)) &&
    (el.contains(m.end) || !!(m.end.compareDocumentPosition(el) & 2));
  for (const el of Array.from(surface.querySelectorAll<HTMLElement>("*"))) {
    if (!test(el) || !inside(el) || el.closest("[contenteditable=false]") || unstyle?.(el)) continue;
    el.replaceWith(...Array.from(el.childNodes));
  }
}

// ── Selection ────────────────────────────────────────────────────────────────

/** A triple click ends at the start of the *next* line: bring the end back to the line it means. */
function pullBack(m: Markers) {
  const block = m.end.closest("p,div,li,h1,h2,h3,h4,h5,h6");
  if (isBr(m.end.previousSibling)) m.end.previousSibling!.before(m.end);
  else if (block && !block.contains(m.start) && !m.end.previousSibling) {
    let prev = block.previousSibling;
    while (isGap(prev)) prev = prev!.previousSibling;
    if (!prev || !(prev.contains(m.start) || m.start.compareDocumentPosition(prev) & 4)) return;
    if (/^(P|DIV|LI|H[1-6])$/.test(prev.nodeName)) (prev as Element).append(m.end);
    else (prev as ChildNode).after(m.end);
  }
}

/** Run `fn` with the selection held by markers, then restore it and tidy up. */
export function withMarkers(surface: HTMLElement, fn: (m: Markers) => void): boolean {
  const sel = window.getSelection();
  if (!sel?.rangeCount) return false;
  const r = sel.getRangeAt(0);
  if (!surface.contains(r.commonAncestorContainer)) return false;
  const mk = () => { const s = document.createElement("span"); s.setAttribute("data-hz-sel", ""); return s; };
  const m: Markers = { start: mk(), end: mk() };
  const [s, e, collapsed] = [r.cloneRange(), r.cloneRange(), r.collapsed];
  s.collapse(true);
  e.collapse(false);
  e.insertNode(m.end);
  if (collapsed) m.end.before(m.start);
  else { s.insertNode(m.start); pullBack(m); }
  surface.normalize(); // insertNode leaves empty text nodes, which would pass for content
  try {
    fn(m);
  } finally {
    const out = document.createRange();
    const held = surface.contains(m.start) && surface.contains(m.end);
    if (held) { out.setStartAfter(m.start); out.setEndBefore(m.end); }
    m.start.remove();
    m.end.remove();
    surface.normalize(); // a live range follows the merged text
    if (held) {
      const { startContainer: c, startOffset: o } = out;
      // A caret between two nodes goes into the text beside it.
      const [prev, next] = [c.childNodes[o - 1], c.childNodes[o]];
      if (out.collapsed && prev?.nodeType === 3) out.setStart(prev, prev.textContent!.length);
      else if (next?.nodeType === 3) out.setStart(next, 0);
      if (collapsed) out.collapse(true);
      sel.removeAllRanges();
      sel.addRange(out);
    }
  }
  return true;
}

/** withMarkers, reported the way typing is: a DOM edit fires no input event of its own, and RichEditor records on one. */
export function editSurface(surface: HTMLElement, fn: (m: Markers) => void): boolean {
  const ok = withMarkers(surface, fn);
  if (ok) surface.dispatchEvent(new Event("input", { bubbles: true }));
  return ok;
}

/** Where text typed at the end of the surface belongs: its last paragraph, or
 *  the surface itself when the text isn't in one (bbcode). */
export function lastLine(surface: Element): Element {
  const p = surface.lastElementChild;
  return p?.nodeName === "P" && !p.nextSibling?.textContent?.trim() ? p : surface;
}

/** Caret to the end of the text. Never after the last paragraph: it looks the
 *  same there, but Firefox starts a new line with what is typed next. */
export function caretToEnd(surface: Element) {
  const line = lastLine(surface);
  const r = document.createRange();
  r.selectNodeContents(line);
  r.collapse(line.childNodes.length === 1 && line.firstChild!.nodeName === "BR"); // an empty line: before its <br>
  const sel = window.getSelection();
  sel?.removeAllRanges();
  sel?.addRange(r);
}
