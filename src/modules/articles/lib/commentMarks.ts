// Review anchors in a rendered article (Api/ArticleReview.php): the body
// carries [comment=<id>]words[/comment] as plain text in every format, and
// the words are always plain text too (the server refuses a selection that
// crosses formatting), so turning the markers into <mark>s is a string swap
// on the sanitized HTML — done before it reaches the DOM, never after.

/** Markers → `<mark class="hz-cmark" data-comment=id>`, plain until painted. */
export const markComments = (html: string): string =>
  html
    .replace(/\[comment=([a-z0-9]+)\]/g, '<mark class="hz-cmark" data-comment="$1">')
    .replace(/\[\/comment\]/g, "</mark>");

/** Show the marks of open threads, and which one is selected. */
export function paintCommentMarks(root: HTMLElement, open: ReadonlySet<string>, active: string | null): void {
  for (const m of root.querySelectorAll<HTMLElement>("mark.hz-cmark")) {
    const id = m.dataset.comment ?? "";
    m.classList.toggle("is-open", open.has(id));
    m.classList.toggle("is-active", id === active);
  }
}

/**
 * The selection inside `root` as the server needs it to place an anchor:
 * the words, and which copy of them it is (how many times they occur in the
 * text before it). Null for an empty selection, one outside `root`, or one
 * spanning paragraphs.
 */
export function selectionQuote(root: HTMLElement): { quote: string; nth: number; rect: DOMRect } | null {
  const sel = window.getSelection();
  if (!sel || sel.isCollapsed || !sel.rangeCount) return null;
  const range = sel.getRangeAt(0);
  if (!root.contains(range.commonAncestorContainer)) return null;
  const quote = range.toString().trim();
  if (quote.length < 2 || quote.length > 500 || /\n/.test(quote)) return null;
  const before = document.createRange();
  before.setStart(root, 0);
  before.setEnd(range.startContainer, range.startOffset);
  // Leading whitespace the trim dropped belongs to the text before.
  const prefix = before.toString() + range.toString().slice(0, range.toString().indexOf(quote));
  let nth = 0;
  for (let i = prefix.indexOf(quote); i !== -1; i = prefix.indexOf(quote, i + quote.length)) nth++;
  return { quote, nth, rect: range.getBoundingClientRect() };
}
