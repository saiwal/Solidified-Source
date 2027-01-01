import type { JSX } from "@solidjs/web";
import { MdOutlineDrag_indicator } from "solid-icons/md";
import { useI18n } from "@utsukta/spa-core/i18n";
import { IconButton } from "@ui/Button";
import AppTile from "./AppTile";

/** One entry of a list on Settings → Navigation: its handle, icon and name, then what you can do with it. */
export default function ArrangeRow(props: {
  ref: (el: HTMLLIElement) => void;
  name: string;
  icon: JSX.Element;
  off?: boolean;
  dragging: boolean;
  onGrab: () => void;
  /** -1 = up, 1 = down; false when it can't go there. */
  onStep: (by: -1 | 1) => boolean;
  children?: JSX.Element;
}) {
  const { t } = useI18n();
  return (
    <li
      ref={props.ref}
      class={`flex items-center gap-3 rounded-xl px-1.5 py-1.5 transition-colors ${props.dragging ? "bg-elevated" : "hover:bg-elevated/40"}`}
    >
      <IconButton
        size="sm"
        class="shrink-0 cursor-grab touch-none"
        label={t("settings.tabs_move", { name: props.name })}
        onPointerDown={(e) => { e.preventDefault(); props.onGrab(); }}
        onKeyDown={(e) => {
          const by = e.key === "ArrowUp" ? -1 : e.key === "ArrowDown" ? 1 : 0;
          if (!by) return;
          e.preventDefault();
          const handle = e.currentTarget;
          // Moving the row in the page drops its focus.
          if (props.onStep(by)) requestAnimationFrame(() => handle.focus());
        }}
      >
        <MdOutlineDrag_indicator size={16} />
      </IconButton>
      <AppTile off={props.off}>{props.icon}</AppTile>
      <span class={`min-w-0 flex-1 truncate text-sm font-medium ${props.off ? "text-muted" : "text-txt"}`}>{props.name}</span>
      {props.children}
    </li>
  );
}
