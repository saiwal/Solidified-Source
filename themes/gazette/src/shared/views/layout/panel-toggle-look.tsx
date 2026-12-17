import { MdFillMenu } from "solid-icons/md";
import type { PanelToggleLook } from "@/shared/views/layout/panel-toggle-look";

/**
 * gazette: a ribbon flag, vertically centred on the "In brief" column's ink
 * rule, its notched tail pointing into the page; collapsed, it hangs from
 * the page's right edge in the accent. The flag is a clipped span behind
 * the icon, not the button's own background. With unread notifications the
 * count, in bold serif, replaces the icon.
 *
 * Open, 32px wide and centred on the panel seam (right 272px), like every
 * look: it sticks out only into the gutters, never over a widget.
 */
export const look: PanelToggleLook = {
  button: (open) =>
    `top-1/2 -translate-y-1/2 w-8 h-8 pl-2 items-center justify-center
     after:absolute after:-inset-2 after:content-[''] transition-[right] duration-300 ease-in-out
     ${open ? "right-[272px] text-surface" : "right-0 lg:right-[10px] text-accent-fg"}`,
  inner: "flex items-center",
  content: (open, _t, count) => (
    <>
      <span
        aria-hidden="true"
        class={`absolute inset-0 [clip-path:polygon(0_0,100%_0,100%_100%,0_100%,28%_50%)]
                transition-colors ${open ? "bg-txt" : "bg-accent"}`}
      />
      {count
        ? <span class="relative font-serif font-bold text-sm leading-none tabular-nums">{count}</span>
        : <MdFillMenu size={18} class="relative" />}
    </>
  ),
};
