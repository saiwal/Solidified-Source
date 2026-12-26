// Gazette's only widget frame. uiShadow resolves @ui/WidgetShell here in
// this theme, so Settings → widget style has no effect (widget_shell is in
// php/fixed_settings.php): every widget renders this look through the
// default's ShellView (same header, tabs and footer wiring).
// A newspaper column item: no box, a sans kicker over a thin ink rule ("In
// brief"), body flush under it. The inset keeps heads clear of the panel's
// ribbon (panel-toggle-look.tsx), whose tail reaches into the column.
// hz-ws-clear gives it the section look's tint over a wallpaper (see
// src/index.css). Untitled widgets are just the body.
import type { WidgetShellProps } from "@utsukta/spa-core/types/ui.types";
import { ShellView, type Look } from "@ui-base/WidgetShell";

export * from "@ui-base/WidgetShell";

const GAZETTE: Look = {
  root: "hz-ws-clear hz-ws-gazette overflow-hidden [--ws-px:0.5rem]",
  header: "hz-gz-ws-head gap-2 min-h-8 px-(--ws-px) pb-1 mb-2 border-b border-txt",
  title: "hz-gazette-kicker flex-1 min-w-0 truncate text-left text-txt",
  actions: "flex items-center",
  footer: "justify-end px-(--ws-px) pt-2 mt-2 border-t border-rim",
  noIcon: true,
};

export function WidgetShell(props: WidgetShellProps) {
  return <ShellView {...props} look={GAZETTE} />;
}
