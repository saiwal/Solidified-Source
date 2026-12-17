import { MdFillArrow_left, MdFillArrow_right } from "solid-icons/md";
import type { PanelToggleLook } from "@/shared/views/layout/panel-toggle-look";

/**
 * stardate: an LCARS end-cap. A short pill in the panel rail's colour
 * (--side-c) tucks 2px into the rail's outer edge (no seam), vertically centred;
 * collapsed, it parks at the screen edge in orange, rounded only on the open
 * side, like a bar's cap. Just an arrow icon (a label made it too long); with
 * unread notifications the count replaces the arrow on alert red.
 *
 * Open, 32px wide and centred on the rail, which is the panel's 10px left
 * border: its centre is 283px from the right, so right = 283 - 16 = 267px.
 * It sticks out only into the gutters, never over a widget.
 */
export const look: PanelToggleLook = {
  button: (open, count) =>
    `top-1/2 -translate-y-1/2 h-7 items-center justify-center after:absolute after:-inset-2 after:content-['']
     text-black text-sm leading-none tabular-nums
     transition-[right,background-color,filter] duration-300 ease-in-out hover:brightness-115
     focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--lcars-tan)
     ${open ? "right-[267px] w-8 rounded-full bg-(--side-c)"
       : `right-0 lg:right-[8px] min-w-7 px-2 rounded-l-full ${count ? "bg-(--lcars-red)" : "bg-(--lcars-orange)"}`}`,
  inner: "flex items-center",
  // Icons, not ▸/◂ text: the LCARS face's metrics put those glyphs off
  // centre in the pill.
  content: (open, _t, count) =>
    count
      ? <span aria-hidden="true">{count}</span>
      : open ? <MdFillArrow_right size={22} /> : <MdFillArrow_left size={22} />,
};
