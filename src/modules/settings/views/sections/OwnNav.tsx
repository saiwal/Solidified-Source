import { For, Show, createMemo, createSignal, untrack } from "solid-js";
import { MdFillAdd } from "solid-icons/md";
import { useI18n } from "@utsukta/spa-core/i18n";
import { useQuery } from "@utsukta/spa-core/lib/query";
import { normaliseApp, type NavLink } from "@utsukta/spa-core/lib/nav-api";
import { appNavigable, appToNavItem, linkToNavItem, spaNavItems, useNav } from "@utsukta/spa-core/lib/useNav";
import { createDragReorder } from "@utsukta/spa-core/lib/useDragReorder";
import { useNavData } from "@utsukta/spa-core/store/nav-store";
import { useSubjectNick } from "@utsukta/spa-core/store/site-config";
import { toast } from "@utsukta/spa-core/store/toast";
import type { NavItemDef } from "@utsukta/spa-core/types/module.types";
import { getNavIcon } from "@/shared/views/NavItem";
import { ListRowSkeletons } from "@/shared/views/ui";
import type { FavoriteTarget } from "@/shared/views/FavoriteStar";
import { useFavorites } from "@/shared/views/layout/favorites";
import { favoriteTarget, groupLabel, groupNavItems, navGroups, type NavGroup } from "@/shared/views/layout/app-categories";
import { FAVORITES, HIDDEN, moveNavItem, refreshNav, resetNav, saveNavGroups, saveNavLinks, saveNavOrder } from "@/shared/views/layout/nav-arrange";
import { NavMoveItems } from "@/shared/views/layout/NavItemMenu";
import { Button } from "@ui/Button";
import { Input } from "@ui/Field";
import { Menu, MenuItem, MenuSeparator } from "@ui/Menu";
import { fetchIntegrations } from "./AppConfigModal";
import ArrangeRow from "./ArrangeRow";
import LinkDialog, { type LinkFields } from "./LinkDialog";

// The page is one flat list, so a row can be dragged past a heading: each
// heading (key "#<place>") is followed by what is in it (key = nav path).
interface Line {
  key: string;
  label: string;
  /** Headings only: a group you can rename and move; Favorites and Hidden are fixed. */
  group?: NavGroup;
  empty?: boolean;
  item?: NavItemDef;
  target?: FavoriteTarget;
  /** A section of a module (/directory/hubs): a favorite or nothing. */
  section?: boolean;
}

const str = (v: string | (() => string)) => (typeof v === "function" ? v() : v);
const isHead = (key: string) => key[0] === "#";

/** Which place each row is in, for a list of line keys. */
function placesOf(keys: string[]): Map<string, string> {
  const places = new Map<string, string>();
  let place = "";
  for (const key of keys) {
    if (isHead(key)) place = key.slice(1);
    else places.set(key, place);
  }
  return places;
}

/** Your own nav: favorites, your groups, and what you left out. */
export default function OwnNav() {
  const { t } = useI18n();
  const navData = useNavData();
  const navItems = useNav(useSubjectNick());
  const favorites = useFavorites(navItems);
  // Hidden apps are in no nav list; the hub's app list has them.
  const query = useQuery(() => ({ queryKey: ["settings", "integrations"] as const, queryFn: fetchIntegrations }));

  const saved = createMemo<Line[]>(() => {
    const nav = navData();
    const apps = [...(nav?.pinned ?? []), ...(nav?.featured ?? [])];
    const inNav = new Set(navItems().map((i) => i.path));
    const row = (item: NavItemDef, target: FavoriteTarget = favoriteTarget(item, apps)): Line =>
      ({ key: item.path, label: str(item.label), item, target });

    const favs = favorites().map((i) => ({ ...row(i), section: !inNav.has(i.path) }));
    const favKeys = new Set(favs.map((f) => f.key));
    const groups = groupNavItems(navItems().filter((i) => !favKeys.has(i.path)), nav, true);
    const hidden = [
      ...(query.data?.apps ?? [])
        .filter((a) => a.installed && !a.pinned && !a.featured && appNavigable(a.url))
        .map((a) => row(appToNavItem(normaliseApp({ ...a, label: a.name }), t as (key: string) => string), { name: a.name })),
      ...[...spaNavItems(), ...(nav?.nav_links ?? []).map(linkToNavItem)]
        .filter((i) => nav?.hidden_paths.includes(i.path)).map((i) => row(i)),
    ].filter((l) => !inNav.has(l.key)).sort((a, b) => a.label.localeCompare(b.label));

    return [
      { key: `#${FAVORITES}`, label: t("layout.favorites"), empty: !favs.length },
      ...favs,
      ...groups.flatMap((g): Line[] => [
        { key: `#${g.id}`, label: groupLabel(g, t), group: g, empty: !g.items.length },
        ...g.items.map((i) => row(i)),
      ]),
      { key: `#${HIDDEN}`, label: t("settings.nav_hidden"), empty: !hidden.length },
      ...hidden,
    ];
  });

  // While a move is being saved the list stays as you left it, by line key.
  const [pending, setPending] = createSignal<string[] | null>(null);
  const lines = createMemo(() => {
    const now = saved(), keys = pending();
    if (!keys) return now;
    const by = new Map(now.map((l) => [l.key, l]));
    const out = keys.flatMap((k) => by.get(k) ?? []);
    return out.length === now.length ? out : now;
  });

  // One change after the other: two at once could reach the hub in either order.
  let queue = Promise.resolve(), waiting = 0, lastUsed: HTMLElement | undefined;
  const save = (change: () => Promise<unknown>) => {
    waiting++;
    queue = queue.then(change)
      .catch((e) => { toast.error(e instanceof Error ? e.message : t("ui.error_title")); })
      .then(async () => {
        if (waiting === 1) await refreshNav().catch(() => {}); // offline: the list stays as it was
        if (--waiting) return;
        setPending(null);
        // A row that moved in the page lost the focus.
        requestAnimationFrame(() => { if (document.activeElement === document.body && lastUsed?.isConnected) lastUsed.focus({ preventScroll: true }); });
      });
  };

  const [said, setSaid] = createSignal("");
  const headLabel = (place: string) => lines().find((l) => l.key === `#${place}`)?.label ?? "";

  /** The list as just arranged; at most one row has changed place. */
  const commit = (keys: string[]): boolean => {
    const was = placesOf(lines().map((l) => l.key)), now = placesOf(keys);
    const movedKey = [...now.keys()].find((k) => now.get(k) !== was.get(k));
    const moved = lines().find((l) => l.key === movedKey);
    // A module's section can only be a favorite; its menu takes it out.
    if (moved?.section) return false;
    setPending(keys);
    const order = [...now].filter(([, place]) => place !== HIDDEN).map(([key]) => key);
    save(async () => {
      if (moved) {
        const from = was.get(moved.key);
        await moveNavItem(moved.item!, moved.target!, { favorite: from === FAVORITES, hidden: from === HIDDEN }, now.get(moved.key)!, navData());
      }
      await saveNavOrder(order);
    });
    return true;
  };
  const drag = createDragReorder(lines, (l) => l.key, (keys) => void commit(keys));

  const step = (line: Line, by: -1 | 1): boolean => {
    const keys = lines().map((l) => l.key);
    const from = keys.indexOf(line.key), hiddenAt = keys.indexOf(`#${HIDDEN}`);
    // Hidden has no order of its own: up leaves it, from any row.
    const to = from > hiddenAt ? (by < 0 ? hiddenAt : from) : from + by;
    if (to < 1 || to === from || to >= keys.length) return false;
    keys.splice(to, 0, ...keys.splice(from, 1));
    if (!commit(keys)) return false;
    const place = placesOf(keys).get(line.key)!;
    const mates = [...placesOf(keys)].filter(([, p]) => p === place).map(([k]) => k);
    setSaid(t("settings.nav_moved", { name: line.label, group: headLabel(place), n: mates.indexOf(line.key) + 1, total: mates.length }));
    return true;
  };

  const moveTo = (line: Line, from: string, to: string) =>
    save(() => moveNavItem(line.item!, line.target!, { favorite: from === FAVORITES, hidden: from === HIDDEN }, to, navData()));

  // ── Groups ──
  const [editing, setEditing] = createSignal<string | null>(null);
  const saveGroups = (change: (groups: NavGroup[]) => NavGroup[]) =>
    save(() => saveNavGroups({
      groups: change(navGroups(navData())).map(({ id, name }) => ({ id, name })),
      apps: navData()?.nav_groups?.apps ?? {},
    }));
  const rename = (group: NavGroup, name: string) => {
    setEditing(null);
    name = name.trim();
    // A built-in group without a name goes back to its own; yours needs one.
    if (name === group.name || (!name && !group.labelKey) || (!group.name && name === groupLabel(group, t))) return;
    saveGroups((all) => all.map((g) => (g.id === group.id ? { ...g, name } : g)));
  };
  const shift = (group: NavGroup, by: -1 | 1) =>
    saveGroups((all) => {
      const from = all.findIndex((g) => g.id === group.id), out = [...all];
      out.splice(from + by, 0, ...out.splice(from, 1));
      return out;
    });
  const add = () => {
    const id = `g${Date.now().toString(36)}`;
    saveGroups((all) => [...all, { id, name: t("settings.nav_new_group") }]);
    setEditing(id);
  };
  // The hub drops the places of the group's apps, which puts them back in their own.
  const remove = (group: NavGroup) => saveGroups((all) => all.filter((g) => g.id !== group.id));
  const reset = () => {
    if (confirm(t(navData()?.nav_default ? "settings.nav_reset_hub_confirm" : "settings.nav_reset_confirm"))) save(resetNav);
  };

  // ── Links ──
  const links = () => navData()?.nav_links ?? [];
  const linkOf = (line: Line) => links().find((l) => linkToNavItem(l).path === line.key);
  const [linkForm, setLinkForm] = createSignal<{ link?: NavLink } | null>(null);
  const saveLink = async (old: NavLink | undefined, fields: LinkFields, place: string) => {
    await queue;
    const link = { id: old?.id ?? `l${Date.now().toString(36)}`, ...fields }, item = linkToNavItem(link);
    await saveNavLinks(old ? links().map((l) => (l.id === link.id ? link : l)) : [...links(), link]);
    save(async () => { if (!old) await moveNavItem(item, { path: item.path }, {}, place, navData()); });
  };
  const deleteLink = (link: NavLink) => {
    if (confirm(t("settings.link_delete_confirm", { name: link.name }))) save(() => saveNavLinks(links().filter((l) => l.id !== link.id)));
  };

  const GroupMenu = (p: { group: NavGroup }) => {
    const at = () => navGroups(navData()).findIndex((g) => g.id === p.group.id);
    return (
      <Menu label={t("settings.nav_group_options", { name: groupLabel(p.group, t) })} class="w-52">
        <MenuItem onClick={() => setEditing(p.group.id)}>{t("settings.nav_rename")}</MenuItem>
        <Show when={at() > 0}>
          <MenuItem onClick={() => shift(p.group, -1)}>{t("settings.integ_move_up")}</MenuItem>
        </Show>
        <Show when={at() < navGroups(navData()).length - 1}>
          <MenuItem onClick={() => shift(p.group, 1)}>{t("settings.integ_move_down")}</MenuItem>
        </Show>
        <Show when={!p.group.labelKey}>
          <MenuItem danger onClick={() => remove(p.group)}>{t("settings.nav_delete_group")}</MenuItem>
        </Show>
      </Menu>
    );
  };

  const NameField = (p: { group: NavGroup }) => {
    // Read once: closing the field blurs it, when its group's row is already gone.
    const group = untrack(() => p.group), initial = untrack(() => groupLabel(group, t));
    return (
      <Input
        ref={(el: HTMLInputElement) => { requestAnimationFrame(() => el.select()); }}
        size="sm"
        class="max-w-60"
        aria-label={t("settings.nav_group_name")}
        maxlength={40}
        value={initial}
        onBlur={(e) => { if (editing() === group.id) rename(group, e.currentTarget.value); }}
        onKeyDown={(e) => {
          if (e.key === "Enter") rename(group, e.currentTarget.value);
          else if (e.key === "Escape") setEditing(null);
        }}
      />
    );
  };

  const Heading = (p: { line: Line }) => (
    <li
      // One-time read: the row is keyed by it. Nothing goes above Favorites.
      ref={untrack(() => (p.line.key === `#${FAVORITES}` ? undefined : drag.registerRef(p.line.key)))}
      class="flex min-h-9 items-center gap-2 px-1.5 pt-2"
    >
      <Show
        when={p.line.group && editing() === p.line.group.id && p.line.group}
        fallback={
          // Not an <h3>: brutalist sets those as big panel titles.
          <p role="heading" aria-level="3" class="min-w-0 truncate text-[0.6875rem] font-semibold uppercase tracking-widest text-muted">{p.line.label}</p>
        }
      >
        {(group) => <NameField group={group()} />}
      </Show>
      <Show when={p.line.empty}>
        <span class="min-w-0 truncate text-xs text-muted/80">
          {p.line.key === `#${HIDDEN}` ? t("settings.nav_hidden_empty") : t("settings.nav_empty")}
        </span>
      </Show>
      <span class="ml-auto">
        <Show when={p.line.group}>{(group) => <GroupMenu group={group()} />}</Show>
      </span>
    </li>
  );

  const places = createMemo(() => placesOf(drag.displayItems().map((l) => l.key)));

  return (
    <Show when={navData() && !query.isPending} fallback={<ListRowSkeletons count={10} />}>
      <p class="mb-1 px-1.5 text-xs leading-relaxed text-muted">{t("settings.nav_own_note")}</p>
      <ul class="space-y-0.5" onFocusIn={(e) => { lastUsed = e.target as HTMLElement; }}>
        <For each={drag.displayItems()} keyed={(l) => l.key}>
          {(line) => (
            <Show when={line().item} fallback={<Heading line={line()} />}>
              <ArrangeRow
                // One-time read: the row is keyed by it.
                ref={untrack(() => drag.registerRef(line().key))}
                name={line().label}
                icon={getNavIcon(line().item!.icon, 18)}
                off={places().get(line().key) === HIDDEN}
                dragging={drag.draggingKey() === line().key}
                onGrab={() => drag.beginDrag(line())}
                onStep={(by) => step(line(), by)}
              >
                <Menu label={t("layout.nav_item_options", { name: line().label })} class="w-60">
                  <NavMoveItems
                    from={{ favorite: places().get(line().key) === FAVORITES, hidden: places().get(line().key) === HIDDEN }}
                    group={places().get(line().key)}
                    section={line().section}
                    onMove={(to) => moveTo(line(), places().get(line().key)!, to)}
                  />
                  <Show when={linkOf(line())}>
                    {(link) => (
                      <>
                        <MenuSeparator />
                        <MenuItem onClick={() => setLinkForm({ link: link() })}>{t("settings.link_edit")}</MenuItem>
                        <MenuItem danger onClick={() => deleteLink(link())}>{t("settings.link_delete")}</MenuItem>
                      </>
                    )}
                  </Show>
                </Menu>
              </ArrangeRow>
            </Show>
          )}
        </For>
      </ul>
      <p class="sr-only" aria-live="polite">{said()}</p>
      <div class="mt-3 flex flex-wrap items-center gap-2 px-1.5">
        <Button size="sm" variant="ghost" onClick={add}><MdFillAdd size={16} /> {t("settings.nav_add_group")}</Button>
        <Button size="sm" variant="ghost" onClick={() => setLinkForm({})}><MdFillAdd size={16} /> {t("settings.link_add")}</Button>
        <Button size="sm" variant="ghost" onClick={reset}>
          {navData()?.nav_default ? t("settings.nav_reset_hub") : t("settings.nav_reset")}
        </Button>
      </div>
      <Show when={linkForm()}>
        {(form) => (
          <LinkDialog
            link={form().link}
            places={[
              { value: FAVORITES, label: t("layout.favorites") },
              ...navGroups(navData()).map((g) => ({ value: g.id, label: groupLabel(g, t) })),
            ]}
            note={t("settings.link_own_note")}
            onSave={(fields, place) => saveLink(untrack(() => form().link), fields, place)}
            onClose={() => setLinkForm(null)}
          />
        )}
      </Show>
    </Show>
  );
}
