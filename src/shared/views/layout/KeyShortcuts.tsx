// The app's keyboard shortcuts, in every theme. Mounted once from App.tsx
// (no overlay shadows App, so no theme's Layout copy has to remember it):
// installs the one listener and binds the global, list, tabs and reader
// scopes. Which key does what is packages/spa-core/src/keymap.json — shared
// with the TUI — and views bind their own scopes with useShortcuts
// (calendar, messenger, the player) or mark controls with data-key (a
// post's like, an item's edit, "mark all read"…). Every theme gets the "?" sheet and, while a
// sequence waits for its second key, a small chip of what can follow.
//
// These keys work in every module without its help, through what pages
// already declare: j/k/enter, g g/G walk the list items in the page content
// (`hz-item` — CardShell, ListRow's `hz-row`, clickable DataTable rows, and
// the modules' own rows), n runs the page's primary PageAction, s focuses its
// search field, [ ] step through its tab bar, J/K scroll, g <letter> goes to
// a module and 1-9 to the nth nav link.
import { For, Show, createEffect, createSignal, lazy, onSettled } from "solid-js";
import { Portal } from "@solidjs/web";
import { ensureNamespaces } from "@utsukta/spa-core/i18n";
import { useTheme } from "@utsukta/spa-core/lib/useTheme";
import { THEMES } from "@utsukta/spa-core/types/theme.types";
import { useI18n } from "@utsukta/spa-core/i18n";
import { useHelpMode } from "@utsukta/spa-core/store/help-mode";
import { useAuth } from "@utsukta/spa-core/store/auth-store";
import { installShortcuts, keyLabel, nextKeys, pendingKey, useShortcuts } from "@utsukta/spa-core/lib/shortcuts";
import { openComposer, openPost } from "@/shared/views/modal-host";
import { openPageSearch, paletteOpen, setPaletteOpen } from "@/shared/views/search/search";
import { pagePrimary, pageSearch, setPageSearchOpen } from "./PageActions";

// The primary nav's links as the eye sees them: a rail group folded shut or
// a top bar scrolled off are skipped, so "3" is the third one on screen.
// Both the rail (DesktopMenu) and the overlays' TopBar mark theirs.
function navLink(n: number): HTMLElement | undefined {
  return [...document.querySelectorAll<HTMLElement>('nav[data-tour="nav.primary"] a[href]')]
    .filter((a) => a.getClientRects().length > 0)[n - 1];
}

// Drawn, and not in a list folded away behind the message it opened.
const visible = (el: Element) => el.checkVisibility({ visibilityProperty: true }) && el.getClientRects().length > 0;
const main = () => document.getElementById("main-content");

// The page's list items, outermost only (a CardShell around a ListRow is one
// item), and for a stream card the post inside it, which is what carries
// data-uuid and the focus styling.
function listItems(): HTMLElement[] {
  const sel = ".hz-item, .hz-row:not([aria-hidden] *), [role=row][tabindex]"; // not a skeleton's rows
  const items = [...(main()?.querySelectorAll<HTMLElement>(sel) ?? [])]
    .filter((el) => visible(el) && !el.parentElement?.closest(sel));
  // A column-reverse list (Matrix's timeline: newest first in the markup,
  // drawn at the bottom) walks in the order you see it.
  const out: HTMLElement[] = [];
  for (let i = 0; i < items.length; ) {
    const parent = items[i].parentElement;
    let j = i;
    while (j < items.length && items[j].parentElement === parent) j++;
    const run = items.slice(i, j);
    out.push(...(parent && getComputedStyle(parent).flexDirection === "column-reverse" ? run.reverse() : run));
    i = j;
  }
  return out.map((el) => el.querySelector<HTMLElement>(".hz-post") ?? el);
}

// j/k: focus the next/previous item; with none focused, start from the first
// still on screen. g g / G (`end`): the first / last item loaded.
function step(dir: 1 | -1, end = false): boolean | void {
  const items = listItems();
  if (!items.length) return false;
  const cur = items.findIndex((el) => el.contains(document.activeElement));
  const i = end
    ? (dir < 0 ? 0 : items.length - 1)
    : cur === -1
    ? Math.max(0, items.findIndex((el) => el.getBoundingClientRect().bottom > 0))
    : Math.min(items.length - 1, Math.max(0, cur + dir));
  const el = items[i];
  if (!el.matches("a[href], button, [tabindex]")) el.tabIndex = -1;
  el.focus({ preventScroll: true });
  const tall = el.getBoundingClientRect().height > innerHeight / 2;
  const smooth = !matchMedia("(prefers-reduced-motion: reduce)").matches;
  el.scrollIntoView({ block: tall ? "start" : "nearest", behavior: smooth ? "smooth" : "auto" });
}

// Enter on a focused item that isn't itself a link or button (those activate
// natively): a post opens in the post view; an item's [data-open] control is
// clicked (when its opener is a button among others: cloud, photos, manage);
// then the item or its root if clickable (cards carry cursor-pointer); else
// its first same-tab link.
const focusedItem = () => listItems().find((x) => x === document.activeElement);
function openItem(): boolean | void {
  const item = focusedItem();
  if (!item) return false;
  if (item.dataset.uuid && item.classList.contains("hz-post")) return void openPost(item.dataset.uuid);
  const clickable = [item, item.firstElementChild].find((x) => x?.matches(".cursor-pointer, [role=button], button, a[href]"));
  const target = (item.querySelector("[data-open]") ?? clickable ?? item.querySelector("a[href]:not([target=_blank])")) as HTMLElement | null;
  if (!target) return false;
  target.click();
}

// A primary action that is a link: a detached anchor click is ignored by the
// router (outside the Router here), so put it in the page for the click.
function follow(href: string) {
  const a = Object.assign(document.createElement("a"), { href });
  document.body.append(a);
  a.click();
  a.remove();
}

// [ ]: the page's first horizontal tab bar, wrapping around.
function stepTab(dir: 1 | -1): boolean | void {
  const list = [...(main()?.querySelectorAll('[role=tablist]:not([aria-orientation="vertical"])') ?? [])].find(visible);
  const tabs = [...(list?.querySelectorAll<HTMLElement>("[role=tab]:not([disabled])") ?? [])];
  if (!tabs.length) return false;
  const cur = tabs.findIndex((t) => t.getAttribute("aria-selected") === "true");
  const next = tabs[(cur + dir + tabs.length) % tabs.length];
  next.click();
  next.focus();
}

// J/K: scroll the page by most of a screen (the reading pane is the page).
function scrollPage(dir: 1 | -1) {
  const smooth = !matchMedia("(prefers-reduced-motion: reduce)").matches;
  const box = main()?.closest<HTMLElement>(".overflow-y-auto") ?? document.scrollingElement;
  box?.scrollBy({ top: dir * innerHeight * 0.8, behavior: smooth ? "smooth" : "auto" });
}

// g <letter>: where each module lives. Your own channel's pages for the
// per-channel ones; a route the hub doesn't offer lands on ModuleGuard's
// "not installed", like following its link would.
const GO: Record<string, (nick: string) => string> = {
  network: () => "/network",
  messenger: (n) => `/messenger/${n}`,
  matrix: (n) => `/messenger/${n}/matrix`,
  notifications: () => "/notifications",
  chat: (n) => `/chat/${n}`,
  calendar: (n) => `/cal/${n}`,
  channel: (n) => `/channel/${n}`,
  connections: () => "/connections",
  directory: () => "/directory",
  pubstream: () => "/pubstream",
  files: (n) => `/cloud/${n}`,
  hq: () => "/hq",
  notepad: () => "/notepad",
  articles: (n) => `/articles/${n}`,
  cards: (n) => `/cards/${n}`,
  webpages: (n) => `/webpages/${n}`,
  wiki: (n) => `/wiki/${n}`,
  photos: (n) => `/photos/${n}`,
  bookmarks: () => "/bookmarks",
  manage: () => "/manage",
  siteinfo: () => "/siteinfo",
  moderate: () => "/moderate",
  profile: () => "/profile",
  help: () => "/help/user/",
  addressbook: () => "/cdav/addressbook",
  jellyfin: () => "/jellyfin",
};
// Visitors can still go to the public ones.
const PUBLIC = new Set(["directory", "pubstream", "siteinfo", "help"]);

// The sheet uses Settings → Keyboard's labels: load them with it.
const ShortcutsSheet = lazy(() =>
  Promise.all([import("./ShortcutsSheet"), ensureNamespaces(["settings"])]).then(([m]) => m),
);

const [sheet, setSheet] = createSignal(false);
/** The "?" sheet by mouse, for a theme's own bar (terminal's key line). */
export const openKeysSheet = () => setSheet(true);

export default function KeyShortcuts() {
  const { t } = useI18n();
  const help = useHelpMode();
  const auth = useAuth();
  const { theme, switchTheme } = useTheme();

  onSettled(installShortcuts);
  // The sequence chip labels its options with Settings → Keyboard's names.
  createEffect(pendingKey, (p) => { if (p) void ensureNamespaces(["settings"]); });

  const go = (id: string) => {
    const nick = auth()?.isLocal ? auth()!.nick : "";
    if (!nick && !PUBLIC.has(id)) return false;
    follow(GO[id](encodeURIComponent(nick)));
  };

  useShortcuts("global", () => ({
    // Ctrl/⌘+K in a browser otherwise focuses the URL bar's search.
    // Block bodies: a handler returning false declines the key, and the
    // setter returns the new value — false when closing.
    "palette.toggle": () => { setPaletteOpen(!paletteOpen()); },
    "keys.sheet": () => { setSheet(!sheet()); },
    "help.toggle": () => (help.helpMode() ? help.exit : help.enter)(),
    "page.primary": () => {
      const a = pagePrimary();
      if (!a) return false;
      if (a.onClick) a.onClick();
      else if (a.href) follow(a.href);
    },
    // A search field already on screen, else the page's declared search
    // (usePageSearch) in the docked bar — most pages keep theirs behind a toggle.
    "page.search": () => {
      const field = [...(main()?.querySelectorAll<HTMLInputElement>("input[type=search]") ?? [])].find(visible);
      if (field) {
        field.focus();
        field.select();
      } else if (pageSearch()) {
        // Desktop: the palette, with the page's filter on top; mobile keeps
        // the docked bar the floating search button opens.
        if (matchMedia("(min-width: 1024px)").matches) openPageSearch();
        else setPageSearchOpen(true);
      }
      else return false;
    },
    "nav.tab": (digit) => {
      const link = navLink(Number(digit));
      if (!link) return false;
      link.click();
    },
    ...Object.fromEntries(Object.keys(GO).map((id) => [`go.${id}`, () => go(id)])),
    // The presets in order, wrapping; a custom scheme moves on to the first.
    "theme.next": () => {
      const ids = THEMES.map((x) => x.id);
      switchTheme(ids[(ids.indexOf(theme()) + 1) % ids.length]);
    },
    // Only a local channel can post; without one the key (and hint) is unbound.
    ...(auth()?.uid
      ? {
          "post.new": () => {
            openComposer({
              kind: "post",
              scope: "post:new", fresh: true,
              title: t("editor.new_post"),
              props: { profileUid: auth()!.uid },
            });
          },
        }
      : {}),
  }));

  useShortcuts("list", () => ({
    "list.next": () => step(1),
    "list.prev": () => step(-1),
    // Bound (and hinted) only while there is an item to open.
    ...(focusedItem() && { "list.open": openItem }),
    "list.top": () => step(-1, true),
    "list.bottom": () => step(1, true),
  }));
  useShortcuts("tabs", () => ({
    "page.tab_prev": () => stepTab(-1),
    "page.tab_next": () => stepTab(1),
  }));
  useShortcuts("reader", () => ({
    "reader.down": () => scrollPage(1),
    "reader.up": () => scrollPage(-1),
  }));

  return (
    <>
      <Show when={sheet()}>
        <ShortcutsSheet onClose={() => setSheet(false)} />
      </Show>
      {/* What can follow the first key of a sequence ("g" → n network, m messenger…). */}
      <Show when={pendingKey()}>
        <Portal>
          <div role="status" class="hz-key-pending fixed bottom-20 left-1/2 z-[9999] max-w-[90vw] -translate-x-1/2 rounded-lg border border-rim bg-elevated text-txt px-3 py-2 text-xs shadow-lg md:bottom-6">
            <p class="mb-1 font-mono text-muted">{keyLabel(pendingKey())} …</p>
            <div class="grid grid-cols-[repeat(auto-fill,minmax(9.5rem,1fr))] gap-x-4 gap-y-0.5 w-[min(40rem,85vw)]">
              <For each={nextKeys()}>
                {(n) => <span class="truncate"><kbd class="font-mono text-accent-txt">{keyLabel(n.key)}</kbd> {t(`settings.key_${n.action.replace(/\./g, "_")}` as Parameters<typeof t>[0])}</span>}
              </For>
            </div>
          </div>
        </Portal>
      </Show>
    </>
  );
}
