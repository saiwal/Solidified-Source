// LCARS's only widget frame. uiShadow resolves @ui/WidgetShell here in this
// theme, so Settings → widget style has no effect: every widget renders this
// look through the default's ShellView (same header, tabs and footer wiring).
// The frame itself (title bar, segmented rail and foot, elbows, tabs lettered
// into the rail) is drawn on hz-ws-lcars / hz-ws-body in ../index.css.
import type { WidgetShellProps } from "@utsukta/spa-core/types/ui.types";
import { ShellView, type Look } from "@ui-base/WidgetShell";

export * from "@ui-base/WidgetShell";

const LCARS: Look = {
  root: "hz-ws-lcars [--ws-px:0.75rem]",
  header: "gap-2 pl-3 pr-2 text-black",
  title:
    "flex-1 min-w-0 truncate text-left text-[0.9375rem] font-semibold uppercase tracking-wider text-black",
  actions: "flex items-center [&_*]:!text-black",
  footer: "justify-end px-(--ws-px) pt-1 pb-2",
  noIcon: true,
  panel: () => "hz-ws-body flex min-h-0 flex-1 flex-col overflow-hidden",
};

export function WidgetShell(props: WidgetShellProps) {
  return <ShellView {...props} look={LCARS} />;
}
