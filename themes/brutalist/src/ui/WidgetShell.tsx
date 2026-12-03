// Brutalist's only widget frame. uiShadow resolves @ui/WidgetShell here in
// this theme, so Settings → widget style has no effect (widget_shell is in
// php/fixed_settings.php): every widget renders this look through the
// default's ShellView (same header, tabs and footer wiring).
// A slab: cardClass() (so ../index.css gives it the thick ink border and hard
// shadow, and "Translucent surfaces" still frosts it) under an inverted ink
// title band. Untitled widgets are just the slab.
import type { WidgetShellProps } from "@utsukta/spa-core/types/ui.types";
import { ShellView, type Look } from "@ui-base/WidgetShell";
import { cardClass } from "@ui-base/Card";

export * from "@ui-base/WidgetShell";

const BRUTAL: Look = {
  root: `${cardClass()} overflow-hidden [--ws-px:1rem]`,
  header: "gap-2 min-h-9 px-4 py-1.5 bg-txt text-surface",
  title:
    "flex-1 min-w-0 truncate text-left text-[0.8125rem] font-bold uppercase tracking-widest text-surface",
  actions: "flex items-center [&_a]:!text-surface [&_button]:!text-surface",
  footer: "justify-end border-t-[3px] border-txt px-4 py-2",
};

export function WidgetShell(props: WidgetShellProps) {
  return <ShellView {...props} look={BRUTAL} />;
}
