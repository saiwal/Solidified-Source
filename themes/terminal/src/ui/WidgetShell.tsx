// Terminal's only widget frame. uiShadow resolves @ui/WidgetShell here in
// this theme, so Settings → widget style has no effect (widget_shell is in
// php/fixed_settings.php). It is the default `legend` look — the title sits
// in a gap in the box's top rule, ┌─ title ──┐ — with ../index.css zeroing
// the radii, so the corners come out square, and a lowercase mono title.
import type { WidgetShellProps } from "@utsukta/spa-core/types/ui.types";
import { ShellView, type Look } from "@ui-base/WidgetShell";

export * from "@ui-base/WidgetShell";

const PANEL = "flex min-h-0 flex-1 flex-col overflow-hidden";

const TERM: Look = {
  root: "hz-ws-legend hz-ws-term [--ws-px:0.875rem]",
  header: "h-7",
  title: "min-w-0 truncate px-1.5 text-[0.8125rem] font-bold lowercase text-txt",
  actions: "px-1",
  footer: "justify-end px-(--ws-px) pt-0.5 pb-2",
  noIcon: true,
  legend: true,
  panel: (titled) => `${PANEL} border-rim ${titled ? "border-x border-b" : "border"}`,
};

export function WidgetShell(props: WidgetShellProps) {
  return <ShellView {...props} look={TERM} />;
}
