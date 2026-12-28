// Ends a delegated event's walk up the component tree, and only that: for a
// container inside a clickable row, card or dialog.
//
// Not stopPropagation() where the container holds links: Solid 2 listens on
// each render root and portal, so a native stop there also keeps the click
// from the router's listener on document. The link then does a full page load,
// and core answers some of those differently (/chanview redirects to the remote
// profile). Solid reads cancelBubble after each handler; shadowing it stops
// Solid alone.
export function stopBubble(e: Event): void {
  Object.defineProperty(e, "cancelBubble", { value: true, configurable: true });
}
