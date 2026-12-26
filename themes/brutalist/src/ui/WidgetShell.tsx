// Brutalist's only widget frame. uiShadow resolves @ui/WidgetShell here in
// this theme, so Settings → widget style has no effect (widget_shell is in
// php/fixed_settings.php): every widget renders this look through the
// default's ShellView (same header, tabs and footer wiring).
// A cell of the slab under a word in display type. The word's size follows its
// longest part (--word) and the room beside the header's buttons — the <h3> is
// the container — so ../index.css can wrap it without cutting a German compound.
import type { WidgetShellProps } from "@utsukta/spa-core/types/ui.types";
import { ShellView, type Look } from "@ui-base/WidgetShell";
import { cardClass } from "@ui-base/Card";
import { fitVars } from "@/shared/lib/fit-vars";

export * from "@ui-base/WidgetShell";

const BRUTAL: Look = {
  noIcon: true,
  root: `hz-ws ${cardClass()} overflow-hidden`,
  header: "gap-2 shrink-0 px-(--pad) pt-3.5 pb-2.5",
  title: "@container flex-1 min-w-0 text-left",
  actions: "text-txt",
  footer: "justify-end border-t border-txt px-(--pad) py-2",
};

export function WidgetShell(props: WidgetShellProps) {
  const title = () =>
    typeof props.title === "string" && props.title ? (
      <span class="hz-title-word" style={fitVars(props.title.replaceAll("-", " "))}>{props.title}</span>
    ) : (
      props.title
    );
  return <ShellView {...props} title={title()} look={BRUTAL} />;
}
