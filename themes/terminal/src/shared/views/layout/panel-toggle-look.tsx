import type { PanelToggleLook } from "@/shared/views/layout/panel-toggle-look";

/**
 * terminal: a vertically centred text tab. `[>]` pushes the open panel away,
 * `[<]` pulls it back (flush on the screen edge), and with unread notifications `[10]` takes its place
 * in reverse video, like a mail flag. Phosphor (accent) text in a dashed box
 * on the page background, inverted on hover like a selected menu line.
 *
 * Open, 32px wide and centred on the panel seam (right 272px), like every
 * look: it sticks out only into the gutters, never over a widget.
 */
export const look: PanelToggleLook = {
  button: (open, count) =>
    `top-1/2 -translate-y-1/2 h-8 px-1 items-center justify-center after:absolute after:-inset-2 after:content-['']
     rounded-none border border-dashed border-accent
     text-xs leading-none hover:bg-accent hover:text-accent-fg
     transition-[right] duration-300 ease-in-out
     ${count ? "bg-accent text-accent-fg" : "bg-base text-accent-txt"}
     ${open ? "right-[272px] w-8" : "right-0 lg:right-[10px] border-r-0"}`,
  inner: "flex",
  content: (open, _t, count) => <span aria-hidden="true">{count ? `[${count}]` : open ? "[>]" : "[<]"}</span>,
};
