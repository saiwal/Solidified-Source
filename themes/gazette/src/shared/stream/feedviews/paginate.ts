// Which page of the paper a post stands on (FeedView.tsx): twelve to a page,
// and a post keeps the page it once got. So a page you have read is never set
// again: new posts join the first page, older ones fill the last, then open
// the next. Check: node --experimental-strip-types themes/gazette/paginate.test.ts
export const PAGE = 12;

/** `seen` (uuid → page) is the caller's memory between calls. */
export function paginate<T extends { uuid: string }>(posts: readonly T[], seen: Map<string, number>): T[][] {
  const pages: T[][] = [];
  const lastKnown = posts.findLastIndex((p) => seen.has(p.uuid));
  let n = 0;
  posts.forEach((p, i) => {
    // max: pages only ever go forward, whatever order a known post turns up in.
    if (i <= lastKnown) n = Math.max(n, seen.get(p.uuid) ?? n);
    else if ((pages[n]?.length ?? 0) >= PAGE) n++;
    seen.set(p.uuid, n);
    (pages[n] ??= []).push(p);
  });
  return pages.filter(Boolean); // a page whose posts are all gone
}
