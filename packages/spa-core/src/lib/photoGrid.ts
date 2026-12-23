// Own file so it is testable without the DOM (photoGrid.test.ts).
// An inserted album is ordinary images whose URL ends in "#grid", in whatever
// format the body is written: other themes and hubs show them one after
// another, and here each run of them becomes a masonry grid (.hz-photo-grid in
// index.css). Runs on sanitized output, before the page's lightbox attaches.
const IMG = String.raw`<img\b[^>]*\ssrc="[^"]*#grid"[^>]*>`;
const GAP = String.raw`(?:\s|<br\s*/?>|&nbsp;|\u200B)*`;
const RUN = new RegExp(`<span class="hz-photo-grid"[\\s\\S]*?</span>|${IMG}(?:${GAP}${IMG})*`, "gi");

export function photoGrid(html: string): string {
  if (!html.includes("#grid")) return html;
  return html.replace(RUN, (run) => {
    if (run.startsWith("<span")) return run; // already grouped: rendering runs this twice
    const imgs = run.match(new RegExp(IMG, "gi"))!;
    return `<span class="hz-photo-grid" data-n="${Math.min(imgs.length, 3)}">${imgs.join("")}</span>`;
  });
}
