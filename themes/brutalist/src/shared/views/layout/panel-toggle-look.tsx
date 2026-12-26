import { MdFillMenu } from "solid-icons/md";
import type { PanelToggleLook } from "@/shared/views/layout/panel-toggle-look";

/**
 * brutalist: the last cell of the top bar, in the accent. Folded, unread
 * notifications stand under the icon as a figure. Where the cell sits is in
 * index.css ("The panel's switch"), since it depends on the bar being there.
 */
export const look: PanelToggleLook = {
  button: () => "items-center justify-center",
  inner: "flex flex-col items-center gap-px",
  content: (_open, _t, count) => (
    <>
      <MdFillMenu size={count ? 16 : 22} />
      {count && <span class="font-(family-name:--brut-display) text-[0.9375rem] leading-none tabular-nums">{count}</span>}
    </>
  ),
};
