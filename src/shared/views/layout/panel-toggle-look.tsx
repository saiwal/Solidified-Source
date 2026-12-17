import type { JSX } from "@solidjs/web";
import { MdFillMenu } from "solid-icons/md";
import type { useI18n } from "@utsukta/spa-core/i18n";

/**
 * What PanelToggle.tsx draws. An overlay theme shadows this file. `count` is
 * the formatted unread count, set only while the panel is hidden and there is
 * something unread; a look shows it in place of its icon.
 */
export interface PanelToggleLook {
  /** Button classes: shape, colours, `top-*`/`right-*`, alignment, transition. */
  button: (open: boolean, count?: string) => string;
  /** Wrapper around the content. */
  inner: string;
  content: (open: boolean, t: ReturnType<typeof useI18n>["t"], count?: string) => JSX.Element;
}

/**
 * solidified: vertically centred on the panel's left edge. Open, a round
 * handle in the panel's surface and border, 32px wide and centred on the
 * seam (right 288 - 16 = 272px), so it sticks out only into <main>'s 16px
 * gutter and the panel's own 16px padding and never covers a widget.
 * Collapsed, a tab rounded on its open side, sitting on the 10px strip the
 * hidden panel leaves (Layout.tsx) in the accent colour, at most ~28px wide
 * so it covers little of <main>'s scrollbar. With unread notifications the
 * count replaces the icon, and the tab widens to fit it. An invisible `after:` box
 * 0.5rem outside it widens what takes the click.
 */
export const look: PanelToggleLook = {
  button: (open) =>
    `top-1/2 -translate-y-1/2 h-10 items-center justify-center after:absolute after:-inset-2 after:content-['']
     transition-[right,background-color,color,box-shadow,border-radius] duration-300 ease-in-out
     ${open
       ? "right-[272px] w-8 rounded-full bg-surface text-muted hover:text-accent-txt border border-rim shadow-sm"
       : "right-0 lg:right-[9px] min-w-7 px-1.5 rounded-l-xl bg-accent text-accent-fg shadow-[-2px_0_6px_rgb(0_0_0/0.2)] hover:shadow-[-3px_0_10px_rgb(0_0_0/0.3)]"}`,
  inner: "flex items-center",
  content: (_open, _t, count) =>
    count
      ? <span class="text-xs font-bold leading-none tabular-nums">{count}</span>
      : <MdFillMenu size={18} />,
};
