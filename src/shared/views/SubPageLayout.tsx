import { Show, createMemo, createSignal, createEffect, onSettled, untrack } from "solid-js";
import type { JSX } from "@solidjs/web";
import { useLocation, useNavigate } from "@solidjs/router";
import { createMediaQuery } from "@solid-primitives/media";
import { useViewerRole } from "@utsukta/spa-core/store/site-config";
import { useInstalledApps, useNavData } from "@utsukta/spa-core/store/nav-store";
import { getModule, isAppInstalled, moduleIdForPath } from "@utsukta/spa-core/module-registry";
import { FavoriteStar } from "./FavoriteStar";
import { useI18n } from "@utsukta/spa-core/i18n";
import { CardHeader } from "@ui/Card";
import { helpable } from "@utsukta/spa-core/lib/helpable";

export type SubPageContext = "owner" | "local" | "remote" | "anonymous" | "all";

export interface SubPageItem {
  /** Below `base`. "" = the base page itself is this section. */
  path: string;
  label: string | (() => string);
  icon?: JSX.Element;
  dividerAfter?: boolean;
  /** Who can see this nav item. Omit or use "all" for everyone. */
  context?: SubPageContext | SubPageContext[];
  /** Stable url path fragment (e.g. "/group") of the Hubzilla app that must
   * be installed for this item to appear — see ModuleDef.appUrlSlug. */
  requiresApp?: string;
  /** Rendered right of the label — an unread count, a badge. */
  trailing?: JSX.Element;
  /** Outline the row as an available drop target (a drag is in flight). */
  dropTarget?: boolean;
  /** Fill the row as the drop target the pointer is currently over. */
  highlight?: boolean;
  /** The rendered row element. The inbox uses it to register the row as a
   *  drag-and-drop target for filing a message into that folder. */
  ref?: (el: HTMLElement) => void;
}

interface Props {
  base: string;
  items: SubPageItem[];
  activeKey: string;
  children: JSX.Element;
  /** Rendered above the nav list — the inbox's compose buttons. */
  sidebarHeader?: JSX.Element;
  sidebarFooter?: JSX.Element;
  /** Override the content area wrapper classes. Default: "flex-1 overflow-y-auto" */
  contentClass?: string;
  /** Help-mode target ("<doc>.<section>") for a section path — used on its
   *  nav row and on the whole page while it's open. Nested targets (a
   *  settings Group, a button) still win inside the page. */
  help?: (path: string) => string | undefined;
}

// Each section path (e.g. "/settings/integrations") is registered as its own
// <Route>, so navigating back to the bare base path unmounts SubPageLayout
// entirely — component-local state can't survive that. Track the last
// section per base outside the component lifecycle instead.
const lastKeyByBase = new Map<string, string>();

const sectionPath = (base: string, key: string) => (key ? `${base}/${key}` : base);

function isVisible(item: SubPageItem, role: string, installed: Set<string>): boolean {
  if (item.requiresApp && !isAppInstalled(installed, item.requiresApp)) return false;
  if (!item.context || item.context === "all") return true;
  // "admin" is a superset of "owner" for visibility purposes
  const effectiveRole = role === "admin" ? "owner" : role;
  if (Array.isArray(item.context)) return item.context.includes(effectiveRole as SubPageContext);
  return item.context === effectiveRole;
}

export default function SubPageLayout(props: Props) {
  const { t } = useI18n();
  const location = useLocation();
  const navigate = useNavigate();
  const role = useViewerRole();
  const installedApps = useInstalledApps();
  const isDesktop = createMediaQuery("(min-width: 768px)"); // the `md:` classes below

  const visibleItems = createMemo(() =>
    props.items.filter((item) => isVisible(item, role(), installedApps())),
  );

  // Where the phone's section menu lives: the base path, unless a section has
  // that one (Connections opens on the list).
  const menuPath = () => (props.items.some((i) => !i.path) ? `${props.base}/sections` : props.base);
  const atMenu = () => location.pathname.replace(/\/$/, "") === menuPath();

  // Remember the last section visited so the overview list (mobile) keeps it
  // highlighted after "< Back" navigates to the menu path, which has no
  // section segment for props.activeKey to derive from — and so returning to
  // the module from elsewhere reopens that section on desktop.
  // Only record while the URL really is under this base: ProfilesView renders
  // with base="/settings" from /profiles and would otherwise poison the map.
  const [lastKey, setLastKey] = createSignal(untrack(() => lastKeyByBase.get(props.base) ?? props.activeKey));
  createEffect(() => (!atMenu() && `${location.pathname}/`.startsWith(props.base + "/") ? [props.base, props.activeKey] as const : null), (at) => {
    if (!at) return;
    setLastKey(at[1]);
    lastKeyByBase.set(at[0], at[1]);
  });

  // Desktop never renders the menu path: with no section segment the
  // rendered section falls back to a role default while the nav highlights the
  // remembered one, and the section component gets re-created out from under
  // whatever module-level paging state it shares. Redirect to the real URL.
  // Mobile keeps it — there it *is* the section menu.
  createEffect(() => {
    if (!atMenu() || !isDesktop()) return null;
    const key = lastKey();
    return visibleItems().some((item) => item.path === key) ? sectionPath(props.base, key) : null;
  }, (to) => {
    if (to) navigate(to, { replace: true });
  });

  // Desktop: the section nav sticks to the top of #main-content (the app's
  // scroll box) and scrolls on its own, capped at that box's visible height.
  const [paneH, setPaneH] = createSignal(0);
  onSettled(() => {
    const main = document.getElementById("main-content");
    if (!main) return;
    const ro = new ResizeObserver(() => setPaneH(main.clientHeight));
    ro.observe(main);
    return () => ro.disconnect();
  });

  const highlightKey = () => (atMenu() ? lastKey() : props.activeKey);

  const activeItem = () =>
    visibleItems().find((item) => item.path === props.activeKey);

  return (
    <div class="flex">

      {/* ── Left nav ─────────────────────────────────────── */}
      <aside
        class={[
          // Surface like the app's left nav (and frosted with it under
          // "Surfaces" — .hz-nav-sidebar), not bare page background.
          "hz-nav-sidebar hz-subnav-aside bg-surface shrink-0 flex flex-col border-rim",
          "w-full md:w-[224px] lg:w-[240px]",
          "border-b md:border-b-0",
          "md:sticky md:top-0 md:self-start md:overflow-y-auto overscroll-contain",
          atMenu() ? "flex" : "hidden md:flex",
        ].join(" ")}
        style={isDesktop() && paneH() ? { "max-height": `${paneH()}px` } : undefined}
      >
        <Show when={props.sidebarHeader}>
          <div class="px-3 pt-3">{props.sidebarHeader}</div>
        </Show>
        <SubPageNav
          base={props.base}
          items={visibleItems()}
          activeKey={highlightKey()}
          help={props.help}
        />
        <Show when={props.sidebarFooter}>
          <div class="px-4 pb-3 mt-auto">{props.sidebarFooter}</div>
        </Show>
      </aside>

      {/* ── Right detail ─────────────────────────────────── */}
      <main
        class={[
          // The divider lives here, not on the sticky (content-height) aside,
          // so it still runs the full page height.
          "flex-1 min-w-0 flex flex-col border-rim md:border-l",
          atMenu() ? "hidden md:flex" : "flex",
        ].join(" ")}
      >
        {/* Mobile back bar */}
        <Show when={!atMenu()}>
          <CardHeader class="flex items-center gap-2 md:hidden shrink-0">
            <button
              type="button"
              onClick={() => navigate(menuPath())}
              class="flex items-center gap-1.5 text-sm text-muted hover:text-txt transition-colors"
              aria-label={t("layout.back")}
            >
              <svg xmlns="http://www.w3.org/2000/svg" class="w-4 h-4" viewBox="0 0 24 24"
                fill="none" stroke="currentColor" stroke-width="2"
                stroke-linecap="round" stroke-linejoin="round">
                <polyline points="15 18 9 12 15 6" />
              </svg>
              {t("layout.back")}
            </button>
            <span class="text-sm font-medium text-txt ml-1 min-w-0 truncate">
              {(() => { const l = activeItem()?.label; return l ? (typeof l === "function" ? l() : l) : ""; })()}
            </span>
          </CardHeader>
        </Show>

        {/* At the menu path the redirect effect above is about to navigate to
            base/<key>, which remounts this whole layout. Mounting children here
            too would leave two overlapping instances of the same lazy() section
            component, and solid's lazy nulls its shared resource in the first
            instance's onCleanup — the survivor then renders blank forever.
            Mobile hides <main> at the menu path anyway. */}
        <Show when={!atMenu()}>
          <div class={`hz-subpage ${props.contentClass ?? "flex-1 min-w-0"}`} ref={helpable(() => props.help?.(props.activeKey))}>
            {props.children}
          </div>
        </Show>
      </main>
    </div>
  );
}

// ── Nav list ─────────────────────────────────────────────────────────────────

function SubPageNav(props: {
  base: string;
  items: SubPageItem[];
  activeKey: string;
  help?: (path: string) => string | undefined;
}) {
  const { t } = useI18n();
  const role = useViewerRole();
  const navData = useNavData();
  // A section the jump list knows can be a favorite of its own (useFavorites
  // finds it there); an inbox folder or an address book can't.
  const canStar = (path: string) =>
    role() === "owner" &&
    !!getModule(moduleIdForPath(path))?.searchItems?.some((s) => s.path === path);
  return (
    // hz-subnav and hz-subpage hooks: for overlay themes (gazette's style manual).
    <nav class="hz-subnav py-2 flex-1" aria-label={t("layout.section_navigation")}>
      {props.items.map((item) => {
        const active = () => item.path === props.activeKey;
        const path = () => sectionPath(props.base, item.path);
        const starred = () => navData()?.pinned_paths.includes(path()) ?? false;
        return (
          <>
            <div class="group/fav relative">
            {/* aria-current "true", never "page", on any routed <a> (here, wiki,
                help, messenger): the router owns "page" (exact URL match) and
                removes one it wrote first as soon as a query is added. */}
            <a
              ref={[item.ref, helpable(() => props.help?.(item.path))]}
              href={path()}
              aria-current={active() ? "true" : undefined}
              class={[
                "hz-subnav-item flex items-center gap-3 mx-2 px-3 py-2 rounded-xl text-sm",
                "transition-colors select-none",
                active()
                  ? "bg-elevated text-txt font-medium"
                  : "text-muted hover:bg-elevated/60 hover:text-txt",
                // Room for the star; on a phone it sits before the chevron.
                canStar(path()) ? "md:pr-10" : "",
                item.dropTarget ? "ring-1 ring-dashed ring-accent/40" : "",
                item.highlight ? "!ring-2 !ring-accent !bg-accent/15 !text-txt" : "",
              ].join(" ")}
            >
              {item.icon && (
                <span class="w-4 h-4 shrink-0 flex items-center justify-center opacity-80">
                  {item.icon}
                </span>
              )}
              <span class="flex-1 min-w-0 truncate">{typeof item.label === "function" ? item.label() : item.label}</span>
              {item.trailing}
              <svg xmlns="http://www.w3.org/2000/svg"
                class={`w-3.5 h-3.5 text-muted opacity-40 md:hidden shrink-0 ${canStar(path()) ? "ml-5" : ""}`}
                viewBox="0 0 24 24" fill="none" stroke="currentColor"
                stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <polyline points="9 18 15 12 9 6" />
              </svg>
            </a>
            {/* A sibling of the link, not inside it. Hidden until hover only
                where there is hover; a phone's row keeps its chevron. */}
            <Show when={canStar(path())}>
              <FavoriteStar
                on={starred()}
                target={{ path: path() }}
                size={14}
                class={`absolute right-9 md:right-3 top-1/2 -translate-y-1/2 ${starred() ? "" : "text-muted/60 [@media(hover:hover)]:opacity-0 group-hover/fav:opacity-100 focus-visible:opacity-100"}`}
              />
            </Show>
            </div>
            {item.dividerAfter && <hr class="my-2 mx-3 border-rim" />}
          </>
        );
      })}
    </nav>
  );
}
