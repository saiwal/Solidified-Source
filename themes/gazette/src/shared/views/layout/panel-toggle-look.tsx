import { MdFillMenu } from "solid-icons/md";
import type { PanelToggleLook } from "@/shared/views/layout/panel-toggle-look";

/**
 * gazette: a ribbon flag, vertically centred on the "In brief" column's ink
 * rule, its notched tail pointing into the page; collapsed, the same flag
 * hangs from the page's right edge. The flag is a clipped span behind the
 * icon, not the button's own background. Unread notifications add the count
 * in bold serif on an accent label at its top-left.
 *
 * Open, 32px wide and centred on the panel seam (right 272px), like every
 * look: it sticks out only into the gutters, never over a widget.
 */
export const look: PanelToggleLook = {
  button: (open) =>
    `top-1/2 -translate-y-1/2 w-8 h-8 pl-2 items-center justify-center
     after:absolute after:-inset-2 after:content-[''] text-surface
     transition-[right] duration-300 ease-in-out ${open ? "right-[272px]" : "right-0"}`,
  inner: "flex items-center",
  content: (_open, _t, count) => (
    <>
      <span
        aria-hidden="true"
        class="absolute inset-0 bg-txt [clip-path:polygon(0_0,100%_0,100%_100%,0_100%,28%_50%)]"
      />
      <MdFillMenu size={18} class="relative" />
      {count && (
        <span
          class="absolute -top-1.5 right-3.5 flex h-4 min-w-4 items-center justify-center px-1
                 leading-none tabular-nums bg-accent text-accent-fg font-serif font-bold text-[11px]"
        >
          {count}
        </span>
      )}
    </>
  ),
};
