// The app's keyboard shortcuts, in every theme. Mounted once from App.tsx
// (no overlay shadows App, so no theme's Layout copy has to remember it):
// installs the one listener and binds the global scope. Which key does what
// is packages/spa-core/src/keymap.json — shared with other clients — and
// views bind their own scopes with useShortcuts (calendar, messenger,
// Jellyfin's player). Terminal lists what's live in its KeyHints line;
// other themes don't advertise them.
//
// The global keys work in every module without its help, through what pages
// already declare: j/k/enter walk the list items in the page content
// (`hz-item` — CardShell, ListRow's `hz-row`, clickable DataTable rows, and
// the modules' own rows), c runs the page's primary PageAction, s focuses its
// search field, [ ] step through its tab bar.
import { onSettled } from "solid-js";
import { useI18n } from "@utsukta/spa-core/i18n";
import { useHelpMode } from "@utsukta/spa-core/store/help-mode";
import { useAuth } from "@utsukta/spa-core/store/auth-store";
import { installShortcuts, useShortcuts } from "@utsukta/spa-core/lib/shortcuts";
import { openComposer, openPost } from "@/shared/views/modal-host";
import { paletteOpen, setPaletteOpen } from "@/shared/views/search/search";
import { pagePrimary, pageSearch, setPageSearchOpen } from "./PageActions";

// The primary nav's links as the eye sees them: a rail group folded shut or
// a top bar scrolled off are skipped, so "3" is the third one on screen.
// Both the rail (DesktopMenu) and the overlays' TopBar mark theirs.
function navLink(n: number): HTMLElement | undefined {
  return [...document.querySelectorAll<HTMLElement>('nav[data-tour="nav.primary"] a[href]')]
    .filter((a) => a.getClientRects().length > 0)[n - 1];
}

const visible = (el: Element) => el.getClientRects().length > 0;
const main = () => document.getElementById("main-content");

// The page's list items, outermost only (a CardShell around a ListRow is one
// item), and for a stream card the post inside it, which is what carries
// data-uuid and the focus styling.
function listItems(): HTMLElement[] {
  const sel = ".hz-item, .hz-row, [role=row][tabindex]";
  return [...(main()?.querySelectorAll<HTMLElement>(sel) ?? [])]
    .filter((el) => visible(el) && !el.parentElement?.closest(sel))
    .map((el) => el.querySelector<HTMLElement>(".hz-post") ?? el);
}

// j/k: focus the next/previous item; with none focused, start from the first
// still on screen.
function step(dir: 1 | -1): boolean | void {
  const items = listItems();
  if (!items.length) return false;
  const cur = items.findIndex((el) => el.contains(document.activeElement));
  const i = cur === -1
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
function openItem(): boolean | void {
  const el = document.activeElement as HTMLElement | null;
  const item = el && listItems().find((x) => x === el);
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

export default function KeyShortcuts() {
  const { t } = useI18n();
  const help = useHelpMode();
  const auth = useAuth();

  onSettled(installShortcuts);

  useShortcuts("global", () => ({
    // Ctrl/⌘+K in a browser otherwise focuses the URL bar's search.
    // Block bodies: a handler returning false declines the key, and the
    // setter returns the new value — false when closing.
    "palette.toggle": () => { setPaletteOpen(!paletteOpen()); },
    "help.toggle": () => (help.helpMode() ? help.exit : help.enter)(),
    "list.next": () => step(1),
    "list.prev": () => step(-1),
    "list.open": openItem,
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
      } else if (pageSearch()) setPageSearchOpen(true);
      else return false;
    },
    "page.tab_prev": () => stepTab(-1),
    "page.tab_next": () => stepTab(1),
    "nav.tab": (digit) => {
      const link = navLink(Number(digit));
      if (!link) return false;
      link.click();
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

  return null;
}
