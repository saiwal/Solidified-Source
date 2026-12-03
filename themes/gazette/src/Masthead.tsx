// Gazette's masthead: a dateline, then the site name set as the paper's
// title. At lg+ it sits above the section nav (the shared TopBar, restyled
// in ./index.css); below lg it stands alone over the page, smaller.
// Overlay-only file, so Layout.tsx imports it relatively (srcShadow only
// swaps files that exist in src/). No words of its own, so no i18n keys:
// the dateline is the locale's long date and whose edition this is — the
// visited channel, else the viewer. Scrolled past the fold it shrinks to a
// single line (data-compact), so it doesn't hold a fifth of the screen.
import { Show } from "solid-js";
import DOMPurify from "dompurify";
import { useI18n } from "@utsukta/spa-core/i18n";
import type { LayoutChrome } from "@utsukta/spa-core/lib/useLayoutChrome";

export default function Masthead(props: { chrome: LayoutChrome }) {
  const { locale } = useI18n();
  const { navData, hidesNavChrome, showScrollTop } = props.chrome;
  // ponytail: the date is read on render, so a tab left open past midnight
  // keeps yesterday's until the next navigation re-renders it.
  const date = () =>
    new Date().toLocaleDateString(locale(), { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  const edition = () => navData()?.subject?.name ?? navData()?.viewer?.name ?? "";

  return (
    <Show when={!hidesNavChrome()}>
      <div class="hz-masthead shrink-0 bg-surface" data-compact={showScrollTop() ? "" : undefined}>
        <div class="hz-masthead-dateline">
          <span>{date()}</span>
          <span class="truncate">{edition()}</span>
        </div>
        <a href="/" class="hz-masthead-title">
          <Show when={navData()?.banner} fallback="Hubzilla">
            {(banner) => (
              <span innerHTML={DOMPurify.sanitize(banner(), { FORBID_TAGS: ["style", "script", "img"] })} />
            )}
          </Show>
        </a>
      </div>
    </Show>
  );
}
