// The title/action bar and the page list are registered as widgets in
// ../index.ts (header / contentTop slots) and rendered by Layout.tsx's
// <Slot .../> around this view — see hq/views/HqView.tsx for the same
// pattern. The header also serves the menus, layouts and blocks lists, whose
// views render the body here; both widgets self-hide on the module's other
// routes (editors, rendered pages) — see ../lib/isWebpagesList.ts.
export default function WebpagesView() {
  return null;
}
