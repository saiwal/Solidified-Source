import { MdFillMenu } from "solid-icons/md";
import type { PanelToggleLook } from "@/shared/views/layout/panel-toggle-look";

/**
 * brutalist: a vertically centred square tab in the theme's ink border and
 * hard offset shadow, straddling the panel's edge in the accent. Collapsed,
 * the same tab sits at the screen edge; unread notifications add the count in
 * the display face on an ink-bordered label at its top-left. Pressing it
 * collapses the shadow, as the theme's buttons do.
 *
 * Open, 32px wide and centred on the panel seam (right 272px), like every
 * look: it sticks out only into the gutters, never over a widget.
 */
export const look: PanelToggleLook = {
  button: (open) =>
    `top-1/2 -translate-y-1/2 w-8 h-8 bg-accent text-accent-fg items-center justify-center rounded-none after:absolute after:-inset-2 after:content-['']
     border-(length:--brut-border) border-txt [box-shadow:var(--brut-shadow-sm)]
     active:translate-x-[3px] active:translate-y-[calc(-50%+3px)] active:[box-shadow:none]
     transition-[right] duration-200
     ${open ? "right-[272px]" : "right-0"}`,
  inner: "flex",
  content: (_open, _t, count) => (
    <>
      <MdFillMenu size={18} />
      {count && (
        <span
          class="absolute -top-2.5 right-3 flex h-5 min-w-5 items-center justify-center px-1
                 leading-none tabular-nums border-2 border-txt bg-surface text-txt font-(family-name:--brut-display) text-[10px]"
        >
          {count}
        </span>
      )}
    </>
  ),
};
