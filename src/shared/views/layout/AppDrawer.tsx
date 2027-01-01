import { createEffect, createMemo, createSignal, For, Show, untrack } from "solid-js";
import type { JSX } from "@solidjs/web";
import { MdOutlineExpand_more } from "solid-icons/md";
import { useI18n } from "@utsukta/spa-core/i18n";
import { navItemHelpTarget } from "@utsukta/spa-core/lib/useNav";
import { helpable } from "@utsukta/spa-core/lib/helpable";
import type { LayoutChrome } from "@utsukta/spa-core/lib/useLayoutChrome";
import type { NavItemDef } from "@utsukta/spa-core/types/module.types";
import { moduleIdForPath } from "@utsukta/spa-core/module-registry";
import { CountBadge } from "@ui/Badge";
import { Collapsible } from "@ui/Collapsible";
import { SearchField } from "@ui/SearchField";
import { IconButton } from "@ui/Button";
import { Spinner } from "@ui/Spinner";
import { MdOutlineTune } from "solid-icons/md";
import ResultList from "../search/ResultList";
import SearchFilters from "../search/SearchFilters";
import { contentEntries, loadJumpLabels, prefixEntries, useJumpItems } from "../search/CommandPalette";
import { emptyFilters, parseTerm, useContentSearch, usePrefixSearch, useSearchScope } from "../search/search";
import { getNavIcon } from "../NavItem";
import { MenuAccordion, menuHas } from "../MenuTree";
import { useNavLink } from "../nav-link";
import { NavUtilityIcons } from "../NavUtilities";
import BrandBlock from "./BrandBlock";
import { FavoriteStar, type FavoriteTarget } from "../FavoriteStar";
import {
  favoriteTarget,
  groupLabel,
  groupNavItems,
} from "./app-categories";
import { useFavorites } from "./favorites";
import { NavItemMenu } from "./NavItemMenu";

function labelOf(item: NavItemDef): string {
  return typeof item.label === "function" ? item.label() : item.label;
}

function hrefOf(item: NavItemDef): string {
  return typeof item.href === "function" ? item.href() : item.href;
}

// A launcher tile: big icon, label underneath, four per row — more apps per
// screen than a list and every target is thumb-sized. Shared with the
// favorites quick menu and quick compose so all three look alike.
export const tileClass =
  // hz-tile / hz-tile-icon / hz-tile-label, hz-drawer-group(-head),
  // hz-drawer-heading: hook classes for the overlay themes.
  "hz-tile group flex flex-col items-center gap-1.5 rounded-2xl px-1 py-2.5 " +
  "text-txt hover:bg-elevated active:bg-elevated transition-colors";

export function TileFace(props: { icon: JSX.Element; label: string; badge?: number }) {
  return (
    <>
      <span
        aria-hidden="true"
        class="hz-tile-icon relative w-12 h-12 rounded-2xl bg-elevated border border-rim shrink-0
               flex items-center justify-center text-muted
               group-data-[active]:bg-accent-muted group-data-[active]:border-accent
               group-data-[active]:text-accent-txt"
      >
        {props.icon}
        {/* On the left: the drawer's favorite star takes the right corner. */}
        <CountBadge n={props.badge ?? 0} class="absolute -top-1.5 -left-1.5" />
      </span>
      <span class="hz-tile-label w-full text-center text-[0.6875rem] leading-tight line-clamp-2 break-words">
        {props.label}
      </span>
    </>
  );
}

// What a tile's star pins and whether it's a favorite; none on someone else's
// channel, whose tabs can't go in your nav.
type StarFor = (item: NavItemDef) => { target: FavoriteTarget; on: boolean } | undefined;

function AppTile(props: {
  item: NavItemDef;
  onNavigate: () => void;
  starFor: StarFor;
  /** The nav group it is listed in; none among search results, which get no menu. */
  group?: string;
}) {
  const navLink = useNavLink();
  const anchor = () => navLink(props.item);
  return (
    <NavItemMenu
      item={props.item}
      favorite={!!props.starFor(props.item)?.on}
      group={props.group}
      disabled={!props.group || !props.starFor(props.item)}
      onNavigate={props.onNavigate}
    >
    <div ref={helpable(() => navItemHelpTarget(props.item))} class="relative">
      <a
        href={hrefOf(props.item)}
        target={anchor().target}
        rel={anchor().rel}
        onClick={(e) => { anchor().open?.(e); props.onNavigate(); }}
        class={`${tileClass} data-active:!text-accent-txt`}
      >
        <TileFace icon={getNavIcon(props.item.icon, 24)} label={labelOf(props.item)} badge={props.item.badge?.()} />
      </a>
      {/* Touch has no hover, so the star is always there — filled marks a
          favorite. A sibling of the link, not inside it. */}
      <Show when={props.starFor(props.item)}>
        {(star) => (
          <FavoriteStar
            on={star().on}
            target={star().target}
            size={14}
            class={`absolute top-0.5 right-0.5 ${star().on ? "" : "text-muted/60"}`}
          />
        )}
      </Show>
    </div>
    </NavItemMenu>
  );
}

function AppGrid(props: {
  items: NavItemDef[];
  onNavigate: () => void;
  starFor: StarFor;
  group?: string;
}) {
  return (
    <div class="grid grid-cols-4 gap-1">
      <For each={props.items}>
        {(item) => (
          <AppTile
            item={item}
            onNavigate={props.onNavigate}
            starFor={props.starFor}
            group={props.group}
          />
        )}
      </For>
    </div>
  );
}

function GroupHeading(props: { label: string }) {
  return (
    <p class="hz-drawer-heading px-1 pb-2 text-[0.625rem] font-semibold uppercase tracking-widest text-muted">
      {props.label}
    </p>
  );
}

/**
 * The mobile app drawer: centred brand, utility icons, then every app as a
 * launcher grid grouped into social / productivity / system, with the search
 * pinned to the bottom of the sheet (thumb reach). The categories form an
 * accordion that opens on the current app's category. A search term replaces
 * the groups with one flat grid. Favorites live in the bar's quick menu only,
 * so they aren't repeated here — but still appear in their category.
 */
export default function AppDrawer(props: { chrome: LayoutChrome }) {
  const { t, locale } = useI18n();
  const {
    moreOpen,
    setMorePanelRef,
    navData,
    navItems,
    closeAll,
    activeModuleId,
    viewerRole,
  } = props.chrome;

  const [openGroup, setOpenGroup] = createSignal<string | null>(null);
  const toggleGroup = (id: string) =>
    setOpenGroup((prev) => (prev === id ? null : id));

  const [query, setQuery] = createSignal("");
  const searchTerm = () => query().trim().toLowerCase();
  const searching = () => searchTerm().length > 0;
  // Same jump list as the Ctrl+K palette: every module + its sub-sections.
  const jumpItems = useJumpItems(navItems);
  const matches = createMemo(() => {
    const term = searchTerm();
    // "@"/"#"/"?" terms search people, tags or help, not app names.
    if (!term || parseTerm(term).mode) return [];
    return jumpItems().filter((item) =>
      labelOf(item).toLowerCase().includes(term),
    );
  });

  // Content search (whoever useSearchScope allows): the same /spa/find results as the desktop
  // Ctrl+K palette, listed under the matching apps.
  const [filters, setFilters] = createSignal(emptyFilters());
  const [showFilters, setShowFilters] = createSignal(false);
  const scope = useSearchScope();
  const canSearch = scope.canSearch;
  const { results } = useContentSearch(query, filters, () => moreOpen() && canSearch(), scope.channel);
  const prefix = usePrefixSearch(() => (moreOpen() ? query() : ""), locale);
  const content = createMemo(() => [
    ...prefixEntries(query(), prefix.people() ?? [], prefix.help() ?? [], t,
      (path) => jumpItems().some((i) => i.path === path)),
    ...contentEntries(results() ?? [], (r) => t(`layout.palette_type_${r.type}`)),
  ]);

  // A visited channel's menus are groups of their own, before its apps.
  const groups = createMemo(() => [
    ...navItems().filter((i) => i.items).map((i) => ({ id: i.path, name: labelOf(i), items: [], menu: i.items })),
    ...groupNavItems(navItems().filter((i) => !i.items), navData()).map((g) => ({ ...g, menu: undefined })),
  ]);

  const favorites = useFavorites(navItems);
  const pinnedPaths = createMemo(() => new Set(favorites().map((i) => i.path)));
  const starFor: StarFor = (item) => {
    if (viewerRole() !== "owner") return undefined;
    const target = favoriteTarget(item, [
      ...(navData()?.pinned ?? []),
      ...(navData()?.featured ?? []),
    ]);
    return { target, on: pinnedPaths().has(item.path) };
  };

  // Each open starts on the current app's category, with search cleared.
  createEffect(
    moreOpen, (open) => {
      if (!open) {
        setFilters(emptyFilters());
        setQuery("");
        return;
      }
      void loadJumpLabels();
      // Read once per opening, on purpose.
      const current = untrack(() => groups().find((g) =>
        g.menu ? menuHas(g.menu, window.location.pathname) : g.items.some((item) => moduleIdForPath(item.path) === activeModuleId()),
      ));
      setOpenGroup(current?.id ?? null);
    },
  );

  return (
    <nav
      id="app-drawer"
      ref={setMorePanelRef}
      aria-label={t("layout.apps")}
      class={`
        fixed left-0 right-0 z-40 lg:hidden
        bg-surface border-t border-rim
        rounded-t-2xl shadow-2xl
        transform transition-transform duration-300 ease-in-out
        h-auto max-h-[85vh] flex flex-col overflow-hidden
        ${moreOpen() ? "translate-y-0 bottom-16" : "translate-y-full bottom-16"}
      `}
    >
      <div class="hz-sheet-handle mx-auto mt-3 mb-3 w-9 h-1 rounded-full bg-rim shrink-0" />

      <div class="flex-1 min-h-0 overflow-y-auto overscroll-contain px-3 pb-4">
        {/* Brand */}
        <div class="flex justify-center px-1 pb-3">
          <BrandBlock
            banner={navData()?.banner}
            logoUrl={navData()?.sitelogo}
          />
        </div>

        <Show
          when={!searching()}
          fallback={
            <>
              <Show
                when={matches().length > 0}
                fallback={
                  <Show when={!canSearch() && !parseTerm(query()).mode}>
                    <p class="px-1 py-6 text-center text-sm text-muted">
                      {t("layout.no_app_matches")}
                    </p>
                  </Show>
                }
              >
                <section class="mb-4">
                  <GroupHeading label={t("layout.search_results")} />
                  <AppGrid
                    items={matches()}
                    onNavigate={closeAll}
                    starFor={starFor}
                  />
                </section>
              </Show>
              <Show when={canSearch() || !!parseTerm(query()).mode}>
                <section class="-mx-3">
                  <ResultList
                    entries={content()}
                    idPrefix="hz-drawer"
                    onPick={(e) => !e.external && closeAll()}
                  />
                  <Show when={results.loading || prefix.loading()}>
                    <div class="flex items-center gap-2 px-4 py-3 text-sm text-muted">
                      <Spinner size="sm" /> {t("layout.palette_searching")}
                    </div>
                  </Show>
                  <Show when={!results.loading && !prefix.loading() && !content().length && !matches().length}>
                    <p class="px-1 py-6 text-center text-sm text-muted">
                      {t("layout.palette_no_results")}
                    </p>
                  </Show>
                </section>
              </Show>
            </>
          }
        >
          <div class="space-y-2">
            <For each={groups()}>
              {(group) => (
                <Collapsible
                  open={openGroup() === group.id}
                  onOpenChange={() => toggleGroup(group.id)}
                  class="hz-drawer-group rounded-2xl border border-rim bg-elevated/40 overflow-hidden"
                  panelClass="px-2 pb-2"
                  header={(trigger) => (
                    <button
                      type="button"
                      {...trigger}
                      class="hz-drawer-group-head w-full min-h-12 flex items-center gap-2 px-4 text-left text-sm font-semibold text-txt hover:bg-elevated transition-colors"
                    >
                      <span class="flex-1 min-w-0 truncate">
                        {groupLabel(group, t)}
                      </span>
                      <span class="text-xs font-normal tabular-nums text-muted">
                        {(group.menu ?? group.items).length}
                      </span>
                      <span aria-hidden="true" class="flex text-muted">
                        <MdOutlineExpand_more
                          size={20}
                          class={`transition-transform duration-200 ease-out
                                  ${openGroup() === group.id ? "rotate-180" : "rotate-0"}`}
                        />
                      </span>
                    </button>
                  )}
                >
                  <Show
                    when={group.menu}
                    fallback={
                      <AppGrid
                        items={group.items}
                        onNavigate={closeAll}
                        starFor={starFor}
                        group={group.id}
                      />
                    }
                  >
                    {(menu) => <MenuAccordion items={menu()} onNavigate={closeAll} />}
                  </Show>
                </Collapsible>
              )}
            </For>
          </div>
        </Show>
      </div>

      {/* Search filters the app list; pinned to the bottom of the sheet so it
          stays reachable while the content scrolls. */}
      <div class="shrink-0 border-t border-rim bg-surface px-3 py-3 space-y-2">
        <Show when={showFilters()}>
          <SearchFilters value={filters()} types={scope.types()} onChange={setFilters} />
        </Show>
        <div class="flex items-center gap-2">
          <SearchField
            class="flex-1"
            value={query()}
            onInput={setQuery}
            label={canSearch() ? t("layout.palette_title") : t("layout.search_apps")}
            clearLabel={t("layout.clear_search")}
            placeholder={scope.channel() ? t("layout.palette_placeholder_channel", { nick: scope.channel() }) : canSearch() ? t("layout.palette_placeholder") : t("layout.search_apps")}
          />
          <Show when={canSearch()}>
            <IconButton
              label={t("layout.palette_filters")}
              pressed={showFilters()}
              onClick={() => setShowFilters(!showFilters())}
            >
              <MdOutlineTune size={18} />
            </IconButton>
          </Show>
        </div>
      </div>
      {/* Utility icons live directly under the brand row */}
      <NavUtilityIcons
        moduleId={activeModuleId()}
        class="flex justify-evenly gap-1 px-1 pb-3 mb-3 border-b border-rim"
      />
    </nav>
  );
}
