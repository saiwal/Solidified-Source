import { MdFillMenu } from "solid-icons/md";
import type { PanelToggleLook } from "@/shared/views/layout/panel-toggle-look";

/**
 * brutalist: a vertically centred square tab in the theme's ink border and
 * hard offset shadow. Open, it straddles the panel's edge filled with the
 * accent; collapsed, it sits flush against the screen edge (no right border)
 * in the surface colour, or, with unread notifications, the accent with the
 * count in the display face in place of the icon. Pressing it collapses the
 * shadow, as the theme's buttons do.
 *
 * Open, 32px wide and centred on the panel seam (right 272px), like every
 * look: it sticks out only into the gutters, never over a widget.
 */
export const look: PanelToggleLook = {
  button: (open, count) =>
    `top-1/2 -translate-y-1/2 items-center justify-center rounded-none after:absolute after:-inset-2 after:content-['']
     border-(length:--brut-border) border-txt [box-shadow:var(--brut-shadow-sm)]
     active:translate-x-[3px] active:translate-y-[calc(-50%+3px)] active:[box-shadow:none]
     transition-[right,background-color,color] duration-200
     ${open ? "right-[272px] w-8 h-8 bg-accent text-accent-fg"
       : count ? "right-0 lg:right-[10px] min-w-7 h-10 px-1 border-r-0 bg-accent text-accent-fg"
       : "right-0 lg:right-[10px] min-w-7 h-10 px-1 border-r-0 bg-surface text-txt hover:bg-accent hover:text-accent-fg"}`,
  inner: "flex",
  content: (_open, _t, count) =>
    count
      ? <span class="font-(family-name:--brut-display) text-sm leading-none tabular-nums">{count}</span>
      : <MdFillMenu size={18} />,
};
