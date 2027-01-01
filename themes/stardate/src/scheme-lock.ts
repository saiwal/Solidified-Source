// LCARS has one palette, so colour schemes don't apply in this theme. Every
// path that applies one (a saved pref at boot, a visited channel's scheme,
// the channel-create wizard, a cross-fade switch) ends in useTheme writing
// <html data-theme> and .dark — and scheme-specific CSS keys off data-theme
// (Sketchy's fonts and corners, the custom scheme's injected block). Pinning
// the attribute here keeps all of that from matching, now and for any
// scheme added later, without solidified knowing about LCARS. The observer
// writes only on a difference, so its own write doesn't loop.
//
// The widget style is pinned too: this theme has its own WidgetShell, and the
// attribute would only bring other looks' edges onto [share] embeds. "card" is
// the one look without embed rules of its own.
const root = document.documentElement;

function pin(): void {
  if (root.getAttribute("data-theme") !== "lcars") root.setAttribute("data-theme", "lcars");
  if (!root.classList.contains("dark")) root.classList.add("dark");
  if (root.dataset.widgetShell !== "card") root.dataset.widgetShell = "card";
}

pin();
new MutationObserver(pin).observe(root, { attributes: true, attributeFilter: ["data-theme", "class", "data-widget-shell"] });
