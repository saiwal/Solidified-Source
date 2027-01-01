// Ctrl/Cmd+K: jump to any app or app section, or search wiki, articles, cards, notes, posts,
// files and bookmarks at once — your own, or on another channel's page what
// you may see of theirs (useSearchScope). `@name` finds people, `#tag` a tag,
// `?topic` help (parseTerm). Opens scoped to the current module's
// `ModuleDef.search`. Mounted once in Layout. The mobile app drawer reuses the
// same search pieces in its own sheet.
import { createMemo, createSignal, onCleanup, onSettled, Show, untrack, type Accessor } from "solid-js";
import { useLocation, useNavigate } from "@solidjs/router";
import { useI18n } from "@utsukta/spa-core/i18n";
import type { ModuleDef, NavContext, NavItemDef } from "@utsukta/spa-core/types/module.types";
import { getModules, isAppInstalled, isModuleActive, moduleIdForPath } from "@utsukta/spa-core/module-registry";
import { opensElsewhere, visibleForOwner } from "@utsukta/spa-core/lib/useNav";
import { ensureNamespaces } from "@utsukta/spa-core/i18n";
import { isLocalUser } from "@utsukta/spa-core/store/auth-store";
import { useViewerRole } from "@utsukta/spa-core/store/site-config";
import { useInstalledApps } from "@utsukta/spa-core/store/nav-store";
import { disabledFrontendModules } from "@utsukta/spa-core/store/disabled-frontend-modules";
import { Modal, modalPanelClass } from "@ui/Modal";
import { SearchField } from "@ui/SearchField";
import { Spinner } from "@ui/Spinner";
import { MdFillSearch, MdOutlineClose, MdOutlineTune } from "solid-icons/md";
import { IconButton } from "@ui/Button";
import { Avatar } from "@ui/Avatar";
import { RemovableChip } from "@ui/Chip";
import type { HelpSearchResult } from "@/modules/help/api";
import { getNavIcon } from "../NavItem";
import { menuPages } from "../MenuTree";
import ResultList, { entryId, type Entry } from "./ResultList";
import SearchFilters from "./SearchFilters";
import {
  emptyFilters, FIND_ICON, openPageSearch, pageMode, paletteOpen, parseTerm, setPageMode, setPaletteOpen, useContentSearch, usePrefixSearch,
  useSearchScope, type FindResult, type FindType, type Person,
} from "./search";
import { pageSearch } from "../layout/PageActions";

const label = (i: { label: NavItemDef["label"] }) => (typeof i.label === "function" ? i.label() : i.label);
const href = (i: NavItemDef) => (typeof i.href === "function" ? i.href() : i.href);

/**
 * Everything the palette can jump to: the nav, plus — for a local user — every
 * other module they may open (the nav holds only pinned/featured apps), plus
 * each reachable module's sub-sections (ModuleDef.searchItems), labelled
 * "Module › Section" so typing the module's name lists them all.
 */
export function useJumpItems(navItems: Accessor<NavItemDef[]>): Accessor<NavItemDef[]> {
  const installed = useInstalledApps();
  const role = useViewerRole();
  const mods = getModules();
  return createMemo(() => {
    const local = isLocalUser();
    const r = role();
    const ok = (ctx?: NavContext | NavContext[]) =>
      local ? visibleForOwner(ctx) : !ctx || [ctx].flat().some((c) => c === "all" || c === r);
    const active = (id: string) => isModuleActive(id, installed(), disabledFrontendModules());
    const out = navItems().flatMap((i) => (i.items ? menuPages(i) : [i]));
    const reachable = new Set(out.map((i) => moduleIdForPath(i.path)));
    for (const m of mods) {
      const nav = m.navItem;
      if (!nav || !active(m.id)) continue;
      if (!reachable.has(m.id)) {
        if (!local || !ok(nav.context)) continue;
        out.push(nav);
      }
      for (const s of m.searchItems ?? []) {
        if (!ok(s.context) || (s.module && !active(s.module))) continue;
        if (s.requiresApp && !isAppInstalled(installed(), s.requiresApp)) continue;
        const path = typeof s.path === "function" ? s.path() : s.path;
        out.push({ label: () => `${label(nav)} › ${label(s)}`, sectionLabel: s.label, icon: nav.icon, path, href: path });
      }
    }
    const seen = new Set<string>();
    return out.filter((i) => !seen.has(href(i)) && !!seen.add(href(i)));
  });
}

/** Sub-section labels live in module namespaces that load with the module's
 *  chunk; fetch them when a search opens so they match before the module was
 *  ever visited. */
export function loadJumpLabels(mods: ModuleDef[] = getModules().filter((m) => m.searchItems)): Promise<void> {
  return ensureNamespaces([...new Set(mods.flatMap((m) => [m.id.replace(/-/g, "_"), ...(m.i18n ?? [])]))]);
}

/** Nav items as palette entries: all matches, or the first few when idle. */
export function navEntries(items: NavItemDef[], term: string, group: string): Entry[] {
  const q = term.trim().toLowerCase();
  const hits = q ? items.filter((i) => label(i).toLowerCase().includes(q)) : items.slice(0, 8);
  return hits.map((i) => ({ key: `nav:${i.path}`, group, title: label(i), href: href(i), external: opensElsewhere(i), icon: getNavIcon(i.icon, 18) }));
}

export function contentEntries(results: FindResult[], groupOf: (r: FindResult) => string): Entry[] {
  return results.map((r) => ({
    key: `${r.type}:${r.id}`,
    group: groupOf(r),
    title: r.title,
    subtitle: r.snippet || undefined,
    href: r.url,
    external: r.external,
    icon: getNavIcon(FIND_ICON[r.type], 18),
  }));
}

const MODE_KEY = { "@": "people", "#": "tags", "?": "help" } as const;

type T = ReturnType<typeof useI18n>["t"];

/** Rows for an `@`/`#`/`?` term. `can(path)`: whether a jump target is open
 *  to this viewer (the jump list holds it). */
export function prefixEntries(
  term: string, people: Person[], help: HelpSearchResult[], t: T, can: (path: string) => boolean,
): Entry[] {
  const { mode, q } = parseTerm(term);
  if (!q) return [];
  if (mode === "@") {
    const group = t("layout.palette_people");
    const own = `${location.origin}/`;
    return [
      ...people.map((p) => {
        // A channel on this hub opens in the SPA; anyone else on their own site.
        const local = p.url.startsWith(own);
        return {
          key: `person:${p.id}`, group, title: p.name, subtitle: p.address,
          href: local ? p.url.slice(own.length - 1) : p.url, external: !local,
          icon: <Avatar src={p.photo} name={p.name} size={5} />,
        };
      }),
      ...(can("/directory") ? [{
        key: "person:dir", group, title: t("layout.palette_search_directory", { q }),
        href: `/directory/people?search=${encodeURIComponent(q)}`, icon: getNavIcon("directory", 18),
      }] : []),
    ];
  }
  if (mode === "#") {
    const tag = q.split(/\s+/)[0];
    const group = t("layout.palette_tags");
    return (["network", "pubstream"] as const).filter((m) => can(`/${m}`)).map((m) => ({
      key: `tag:${m}`, group, title: t(`layout.palette_tag_${m}`, { tag }),
      href: `/${m}?tag=${encodeURIComponent(tag)}`, icon: getNavIcon(m, 18),
    }));
  }
  if (mode === "?") {
    const group = t("layout.palette_help");
    return help.map((r) => ({
      key: `help:${r.path}`, group, title: r.title, subtitle: r.snippet || undefined,
      href: `/help/user/${r.path}`, icon: getNavIcon("help", 18),
    }));
  }
  return [];
}

export default function CommandPalette(props: { navItems: Accessor<NavItemDef[]> }) {
  // Opened by Ctrl/⌘+K: the "palette.toggle" binding (keymap.json), bound
  // in shared/views/layout/KeyShortcuts.tsx; or by a module header's
  // PageSearchButton (openPageSearch).
  return (
    <Show when={paletteOpen()}>
      <Palette navItems={props.navItems} onClose={() => setPaletteOpen(false)} />
    </Show>
  );
}

/** A module header's search icon: the palette, scoped to the module, with
 *  the page's own filter (usePageSearch) on top. */
export function PageSearchButton(props: { label: string; active?: boolean }) {
  return (
    <IconButton label={props.label} variant="outline" pressed={!!props.active} onClick={() => openPageSearch()}>
      <MdFillSearch size={15} />
    </IconButton>
  );
}

function Palette(props: { navItems: Accessor<NavItemDef[]>; onClose: () => void }) {
  const { t, locale } = useI18n();
  const navigate = useNavigate();
  const location = useLocation();
  const scope = useSearchScope();
  // Opened on a module's page: start in its mode / on its content kinds
  // (ModuleDef.search). One-time seed, read once at open.
  const ctx = untrack(() => getModules().find((m) => m.id === moduleIdForPath(location.pathname))?.search);
  // From a header icon, the active page filter is the starting term (selected,
  // so typing replaces it). Read once; the flag resets for the next Ctrl+K.
  const fromPage = untrack(pageMode);
  const seed = fromPage ? untrack(() => fromPage.term ?? pageSearch()?.value ?? "") : "";
  const [term, setTerm] = createSignal((ctx?.prefix ?? "") + seed);
  onCleanup(() => setPageMode(null));
  const [filters, setFilters] = createSignal({
    ...emptyFilters(),
    types: untrack(() => (ctx?.types ?? []).filter((ty): ty is FindType => scope.types().includes(ty as FindType))),
  });
  const [showFilters, setShowFilters] = createSignal(false);
  const [active, setActive] = createSignal(0);
  const jumpItems = useJumpItems(props.navItems);
  void loadJumpLabels();
  const { results } = useContentSearch(term, filters, scope.canSearch, scope.channel);
  const prefix = usePrefixSearch(term, locale);
  const mode = () => parseTerm(term()).mode;
  let panel: HTMLDivElement | undefined;
  // A seeded "@" would leave the caret before it.
  onSettled(() => {
    const id = requestAnimationFrame(() => {
      const input = panel?.querySelector<HTMLInputElement>("input[type=search]");
      input?.setSelectionRange(seed ? (ctx?.prefix ?? "").length : input.value.length, input.value.length);
    });
    return () => cancelAnimationFrame(id);
  });

  // The page's own filter, for a plain term or the module's own prefix
  // (pubstream's tag filter under "#").
  const pageEntries = (): Entry[] => {
    const ps = pageSearch();
    if (!ps) return [];
    const { mode: m, q } = parseTerm(term());
    const group = t("layout.palette_this_page");
    const out: Entry[] = [];
    if (q && (!m || m === ctx?.prefix) && q !== ps.value) {
      out.push({ key: "page:filter", group, title: t("layout.palette_filter_page", { q }),
        action: () => ps.onSearch(q), icon: <MdFillSearch size={18} /> });
    }
    if (ps.value && ps.onClear) {
      out.push({ key: "page:clear", group, title: t("layout.palette_clear_filter", { q: ps.value }),
        action: ps.onClear, icon: <MdOutlineClose size={18} /> });
    }
    return out;
  };
  const entries = createMemo(() => {
    // Not the page you're on: "This page" covers that.
    const can = (path: string) => path !== location.pathname && jumpItems().some((i) => i.path === path);
    const nav = mode() ? [] : navEntries(jumpItems(), term(), t("layout.palette_jump"));
    const pre = prefixEntries(term(), prefix.people() ?? [], prefix.help() ?? [], t, can);
    const content = contentEntries(results() ?? [], (r) => t(`layout.palette_type_${r.type}`));
    const page = pageEntries();
    return fromPage ? [...page, ...nav, ...pre, ...content] : [...nav, ...pre, ...page, ...content];
  });
  const loading = () => results.loading || prefix.loading();
  const typeLabel = () => filters().types.map((ty) => t(`layout.palette_type_${ty}`)).join(", ");
  // Keep the highlight in range as results stream in.
  const activeIdx = () => Math.min(active(), Math.max(0, entries().length - 1));

  const open = (e: Entry) => {
    props.onClose();
    if (e.action) e.action();
    else if (e.external) window.open(e.href, "_blank", "noopener");
    else if (e.href) navigate(e.href);
  };

  const onKeyDown = (ev: KeyboardEvent) => {
    const n = entries().length;
    if (ev.key === "ArrowDown" || ev.key === "ArrowUp") {
      ev.preventDefault();
      if (!n) return;
      const next = (activeIdx() + (ev.key === "ArrowDown" ? 1 : -1) + n) % n;
      setActive(next);
      document.getElementById(entryId("hz-palette", next))?.scrollIntoView({ block: "nearest" });
    } else if (ev.key === "Backspace" && term() === "" && filters().types.length) {
      // Backspace past the start drops the module scope, as in a chip input.
      setFilters({ ...filters(), types: [] });
    } else if (ev.key === "Enter" && n && (ev.target as HTMLElement).tagName === "INPUT"
      && (ev.target as HTMLInputElement).type === "search") {
      ev.preventDefault();
      open(entries()[activeIdx()]);
    }
  };

  return (
    <Modal onClose={props.onClose} label={t("layout.palette_title")}
      class="!items-start pt-[12vh]">
      <div ref={panel} class={`${modalPanelClass("xl")} flex flex-col max-h-[70vh] overflow-clip`} onKeyDown={onKeyDown}>
        <div class="flex flex-wrap items-center gap-2 p-3 border-b border-rim">
          <Show when={filters().types.length && !mode()}>
            <RemovableChip size="sm" removeLabel={t("layout.palette_unscope")}
              onRemove={() => setFilters({ ...filters(), types: [] })}>
              {t("layout.palette_in", { what: typeLabel() })}
            </RemovableChip>
          </Show>
          <SearchField
            class="flex-1"
            value={term()}
            onInput={(v) => { setTerm(v); setActive(0); }}
            label={t("layout.palette_title")}
            clearLabel={t("layout.clear_search")}
            placeholder={scope.channel() ? t("layout.palette_placeholder_channel", { nick: scope.channel() }) : t("layout.palette_placeholder")}
            autofocus
            role="combobox"
            aria-expanded="true"
            aria-controls="hz-palette-list"
            aria-autocomplete="list"
            aria-activedescendant={entries().length ? entryId("hz-palette", activeIdx()) : undefined}
          />
          <Show when={scope.canSearch()}>
            <IconButton label={t("layout.palette_filters")} pressed={showFilters()} onClick={() => setShowFilters(!showFilters())}>
              <MdOutlineTune size={18} />
            </IconButton>
          </Show>
        </div>
        <Show when={showFilters()}>
          <div class="px-3 py-2 border-b border-rim">
            <SearchFilters value={filters()} types={scope.types()} onChange={(f) => { setFilters(f); setActive(0); }} />
          </div>
        </Show>
        <div class="flex-1 min-h-0 overflow-y-auto overscroll-contain">
          <ResultList entries={entries()} idPrefix="hz-palette" active={activeIdx()} onHover={setActive}
            onPick={(e, ev) => {
              if (ev.ctrlKey || ev.metaKey || ev.shiftKey || ev.button !== 0) return;
              ev.preventDefault();
              open(e);
            }} />
          <Show when={loading()}>
            <div class="flex items-center gap-2 px-4 py-3 text-sm text-muted"><Spinner size="sm" /> {t("layout.palette_searching")}</div>
          </Show>
          <Show when={!loading() && entries().length === 0}>
            <p class="px-4 py-6 text-center text-sm text-muted">
              {mode() && !parseTerm(term()).q ? t(`layout.palette_prompt_${MODE_KEY[mode() as keyof typeof MODE_KEY]}`) : t("layout.palette_no_results")}
            </p>
          </Show>
        </div>
        <p class="hidden sm:block px-4 py-2 border-t border-rim text-[0.6875rem] text-muted">{t("layout.palette_hint")}</p>
      </div>
    </Modal>
  );
}

