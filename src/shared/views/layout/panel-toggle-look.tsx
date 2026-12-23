import type { JSX } from "@solidjs/web";
import { MdFillMenu } from "solid-icons/md";
import type { useI18n } from "@utsukta/spa-core/i18n";

/**
 * What PanelToggle.tsx draws. An overlay theme shadows this file. `count` is
 * the formatted unread count, set only while the panel is hidden and there is
 * something unread; a look shows it on or in place of its icon.
 */
export interface PanelToggleLook {
  /** Button classes: shape, colours, `top-*`/`right-*`, alignment, transition. */
  button: (open: boolean, count?: string) => string;
  /** Wrapper around the content. */
  inner: string;
  content: (open: boolean, t: ReturnType<typeof useI18n>["t"], count?: string) => JSX.Element;
}

/**
 * solidified: a round handle in the panel's surface and border, vertically
 * centred, 32px wide and centred on the panel's left edge. It looks the same
 * open and collapsed and only rides that edge: open it sits at right
 * 288 - 16 = 272px; collapsed, panel and handle close up to the handle's own
 * right edge, so the panel leaves a 16px strip (Layout.tsx) and the handle
 * sits at right 0. It sticks out only into <main>'s 16px gutter and the
 * panel's 16px padding and never covers a widget. Unread notifications add a
 * small accent badge on its top-left; the badge is anchored on the right, so
 * a longer count grows outward and the handle keeps its size. An invisible
 * `after:` box 0.5rem outside it widens what takes the click.
 */
export const look: PanelToggleLook = {
  button: (open) =>
    `top-1/2 -translate-y-1/2 h-10 w-8 items-center justify-center rounded-full
     bg-surface text-muted hover:text-accent-txt border border-rim shadow-sm
     after:absolute after:-inset-2 after:content-['']
     transition-[right,color] duration-300 ease-in-out ${open ? "right-[272px]" : "right-0"}`,
  inner: "flex items-center",
  content: (_open, _t, count) => (
    <>
      <MdFillMenu size={18} />
      {count && (
        <span
          class="absolute -top-1.5 right-3.5 flex h-4 min-w-4 items-center justify-center rounded-full
                 bg-accent px-1 text-[10px] font-bold leading-none tabular-nums text-accent-fg"
        >
          {count}
        </span>
      )}
    </>
  ),
};
