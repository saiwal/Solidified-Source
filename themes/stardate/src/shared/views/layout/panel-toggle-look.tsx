import { MdFillArrow_left, MdFillArrow_right } from "solid-icons/md";
import type { PanelToggleLook } from "@/shared/views/layout/panel-toggle-look";

/**
 * stardate: an LCARS end-cap. A short pill in the panel rail's colour
 * (--side-c) tucks 2px into the rail's outer edge (no seam), vertically centred;
 * collapsed, pill and rail slide together until the pill meets the screen
 * edge. Just an arrow icon (a label made it too long); unread notifications
 * add the count on an alert-red pill at its top-left.
 *
 * Open, 32px wide and centred on the rail, which is the panel's 10px left
 * border: its centre is 283px from the right, so right = 283 - 16 = 267px.
 * It sticks out only into the gutters, never over a widget.
 */
export const look: PanelToggleLook = {
  button: (open) =>
    `top-1/2 -translate-y-1/2 h-7 w-8 rounded-full bg-(--side-c) items-center justify-center after:absolute after:-inset-2 after:content-['']
     text-black transition-[right,filter] duration-300 ease-in-out hover:brightness-115
     focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--lcars-tan)
     ${open ? "right-[267px]" : "right-0"}`,
  inner: "flex items-center",
  // Icons, not ▸/◂ text: the LCARS face's metrics put those glyphs off
  // centre in the pill.
  content: (open, _t, count) => (
    <>
      {open ? <MdFillArrow_right size={22} /> : <MdFillArrow_left size={22} />}
      {count && (
        <span
          class="absolute -top-1.5 right-3.5 flex h-4 min-w-4 items-center justify-center px-1
                 leading-none tabular-nums rounded-full bg-(--lcars-red) text-black text-xs"
        >
          {count}
        </span>
      )}
    </>
  ),
};
