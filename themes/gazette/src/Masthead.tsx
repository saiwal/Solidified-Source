// Gazette's heads. The front pages (HQ, Network and the sign-in pages) carry
// the full nameplate: a dateline (today left, the hub, which is the publisher,
// centred, the channel's founding year right) over the channel's name as the
// paper's title: the visited channel, else the viewer. With neither
// (anonymous, off-channel) the hub takes the title and the dateline keeps only
// the date. Scrolled past the fold it shrinks to the title alone
// (data-compact), so it doesn't hold a fifth of the screen.
// Every other page carries a running head, one line: page number and section
// left, the paper's name in the middle, the date right (below lg the name
// moves right and the date goes). The page number is the key that turns to it:
// 1-9 open the nth tab of the section nav (KeyShortcuts), so it is this page's
// place in that nav by the TopBar's own rule, and index.css prints the same
// numbers on the tabs. A page that isn't in the nav has none.
// At lg+ either sits above the section nav (the shared TopBar, restyled in
// ./index.css); below lg it stands alone over the page. Overlay-only file, so
// Layout.tsx imports it relatively (srcShadow only swaps files that exist in src/).
import { Show } from "solid-js";
import DOMPurify from "dompurify";
import { useI18n } from "@utsukta/spa-core/i18n";
import { moduleIdForPath } from "@utsukta/spa-core/module-registry";
import type { LayoutChrome } from "@utsukta/spa-core/lib/useLayoutChrome";
import { pinnedNavItems } from "@/shared/views/layout/app-categories";

const FRONT = new Set(["hq", "network", "login", "register", "password-reset", "logout"]);

export default function Masthead(props: { chrome: LayoutChrome }) {
  const { t, locale } = useI18n();
  const { navData, navItems, viewerRole, activeModuleId, routeTitle, hidesNavChrome, showScrollTop } = props.chrome;
  const front = () => FRONT.has(activeModuleId());
  // ponytail: the date is read on render, so a tab left open past midnight
  // keeps yesterday's until the next navigation re-renders it.
  // Long on desktop, short on phones (CSS picks one) so three cells fit 360px.
  const date = (o: Intl.DateTimeFormatOptions) => new Date().toLocaleDateString(locale(), o);
  const longDate = () => date({ weekday: "long", day: "numeric", month: "long", year: "numeric" });
  const channel = () => {
    const nd = navData();
    if (nd?.subject) return nd.subject;
    const v = nd?.viewer;
    return v?.nick ? { nick: v.nick, name: v.name, created: v.created ?? null } : null;
  };
  const folio = () => {
    const nd = navData();
    const tabs = viewerRole() === "owner"
      ? pinnedNavItems(navItems(), nd?.pinned ?? [], nd?.pinned_paths)
      : navItems();
    const n = tabs.findIndex((tab) => moduleIdForPath(tab.path) === activeModuleId()) + 1;
    return n < 10 ? n : 0;
  };
  const hub = () => (
    <Show when={navData()?.banner} fallback="Hubzilla">
      {(banner) => <span innerHTML={DOMPurify.sanitize(banner(), { FORBID_TAGS: ["style", "script", "img"] })} />}
    </Show>
  );
  const Title = () => (
    <Show when={channel()} fallback={<a href="/" class="hz-masthead-title">{hub()}</a>}>
      {(c) => <a href={`/channel/${c().nick}`} class="hz-masthead-title">{c().name}</a>}
    </Show>
  );

  return (
    <Show when={!hidesNavChrome()}>
      <div
        class="hz-masthead shrink-0 bg-surface"
        data-front={front() ? "" : undefined}
        data-compact={front() && showScrollTop() ? "" : undefined}
      >
        <Show
          when={front()}
          fallback={
            <>
              <span class="hz-masthead-section">
                <Show when={folio()}>{(n) => <span class="hz-masthead-folio" aria-hidden="true">{n()}</span>}</Show>
                {routeTitle()}
              </span>
              <Title />
              <span class="hz-masthead-date">{longDate()}</span>
            </>
          }
        >
          <div class="hz-masthead-dateline">
            <span class="hz-masthead-date">
              <span class="hz-masthead-date-long">{longDate()}</span>
              <span class="hz-masthead-date-short">{date({ day: "numeric", month: "short", year: "numeric" })}</span>
            </span>
            <Show when={channel()}>
              <a href="/" class="hz-masthead-publisher">{hub()}</a>
              <span class="hz-masthead-since">
                <Show when={channel()?.created}>
                  {(c) => <>{t("ui.channel_since", { year: c().slice(0, 4) })}</>}
                </Show>
              </span>
            </Show>
          </div>
          <Title />
        </Show>
      </div>
    </Show>
  );
}
