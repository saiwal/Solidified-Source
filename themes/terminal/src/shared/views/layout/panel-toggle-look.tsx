import type { PanelToggleLook } from "@/shared/views/layout/panel-toggle-look";

/**
 * terminal: a vertically centred text tab. `[>]` pushes the open panel away,
 * `[<]`, the same box at the screen edge, pulls it back. Unread notifications
 * add the count at its top-left in reverse video, like a mail flag. Phosphor
 * (accent) text in a dashed box on the page background, inverted on hover
 * like a selected menu line (the ring keeps the count apart from it then).
 *
 * Open, 32px wide and centred on the panel seam (right 272px), like every
 * look: it sticks out only into the gutters, never over a widget.
 */
export const look: PanelToggleLook = {
  button: (open) =>
    `top-1/2 -translate-y-1/2 h-8 w-8 items-center justify-center after:absolute after:-inset-2 after:content-['']
     rounded-none border border-dashed border-accent
     bg-base text-accent-txt text-xs leading-none hover:bg-accent hover:text-accent-fg
     transition-[right] duration-300 ease-in-out ${open ? "right-[272px]" : "right-0"}`,
  inner: "flex",
  content: (open, _t, count) => (
    <>
      <span aria-hidden="true">{open ? "[>]" : "[<]"}</span>
      {count && (
        <span
          class="absolute -top-1.5 right-3.5 flex h-4 min-w-4 items-center justify-center px-1
                 leading-none tabular-nums bg-accent text-accent-fg text-[10px] font-bold ring-1 ring-base"
        >
          {count}
        </span>
      )}
    </>
  ),
};
