// Gazette's masthead, set like a paper's front page: a dateline (today left,
// the hub — the publisher — centred, the channel's founding year right),
// then the channel's name as the paper's title — the visited channel, else
// the viewer. With neither (anonymous, off-channel) the hub takes the title
// and the dateline keeps only the date. At lg+ it sits above the section nav (the shared TopBar, restyled in ./index.css); below lg it
// stands alone over the page, smaller. Overlay-only file, so Layout.tsx
// imports it relatively (srcShadow only swaps files that exist in src/).
// Scrolled past the fold it shrinks to the title alone (data-compact), so it
// doesn't hold a fifth of the screen.
import { Show } from "solid-js";
import DOMPurify from "dompurify";
import { useI18n } from "@utsukta/spa-core/i18n";
import type { LayoutChrome } from "@utsukta/spa-core/lib/useLayoutChrome";

export default function Masthead(props: { chrome: LayoutChrome }) {
  const { t, locale } = useI18n();
  const { navData, hidesNavChrome, showScrollTop } = props.chrome;
  // ponytail: the date is read on render, so a tab left open past midnight
  // keeps yesterday's until the next navigation re-renders it.
  // Long on desktop, short on phones (CSS picks one) so three cells fit 360px.
  const date = (o: Intl.DateTimeFormatOptions) => new Date().toLocaleDateString(locale(), o);
  const channel = () => {
    const nd = navData();
    if (nd?.subject) return nd.subject;
    const v = nd?.viewer;
    return v?.nick ? { nick: v.nick, name: v.name, created: v.created ?? null } : null;
  };
  const hub = () => (
    <Show when={navData()?.banner} fallback="Hubzilla">
      {(banner) => <span innerHTML={DOMPurify.sanitize(banner(), { FORBID_TAGS: ["style", "script", "img"] })} />}
    </Show>
  );

  return (
    <Show when={!hidesNavChrome()}>
      <div class="hz-masthead shrink-0 bg-surface" data-compact={showScrollTop() ? "" : undefined}>
        <div class="hz-masthead-dateline">
          <span class="hz-masthead-date">
            <span class="hz-masthead-date-long">
              {date({ weekday: "long", day: "numeric", month: "long", year: "numeric" })}
            </span>
            <span class="hz-masthead-date-short">{date({ day: "numeric", month: "short", year: "numeric" })}</span>
          </span>
          <Show when={channel()}>
            <a href="/" class="hz-masthead-publisher">{hub()}</a>
            <span class="hz-masthead-since">
              <Show when={channel()?.created}>
                {(c) => t("ui.channel_since", { year: c().slice(0, 4) })}
              </Show>
            </span>
          </Show>
        </div>
        <Show when={channel()} fallback={<a href="/" class="hz-masthead-title">{hub()}</a>}>
          {(c) => <a href={`/channel/${c().nick}`} class="hz-masthead-title">{c().name}</a>}
        </Show>
      </div>
    </Show>
  );
}
