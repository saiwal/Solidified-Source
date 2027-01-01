import { For, Loading, Show, createSignal, lazy } from "solid-js";
import type { JSX } from "@solidjs/web";
import {
  MdFillStar, MdOutlineDrive_file_move, MdOutlineReorder, MdOutlineSettings,
  MdOutlineStar_border, MdOutlineVisibility, MdOutlineVisibility_off,
} from "solid-icons/md";
import { ensureNamespaces, useI18n } from "@utsukta/spa-core/i18n";
import { moduleIdForPath } from "@utsukta/spa-core/module-registry";
import { useNavData } from "@utsukta/spa-core/store/nav-store";
import { toast } from "@utsukta/spa-core/store/toast";
import type { NavItemDef } from "@utsukta/spa-core/types/module.types";
import { ContextMenu, MenuItem, MenuSeparator } from "@ui/Menu";
import { favoriteTarget, groupLabel, navGroups } from "./app-categories";
import { FAVORITES, HIDDEN, SHOWN, moveNavItem, refreshNav, type NavPlace } from "./nav-arrange";

// Its texts are the settings module's own, which another page hasn't loaded.
const AppConfigModal = lazy(async () => {
  await ensureNamespaces(["settings"]);
  return import("@/modules/settings/views/sections/AppConfigModal");
});

const str = (v: string | (() => string)) => (typeof v === "function" ? v() : v);

/** Where a nav item can go, as menu items. Shared by the right-click menu and Settings → Navigation. */
export function NavMoveItems(props: {
  from: NavPlace;
  /** The group it sits in, left out of the choices. */
  group?: string;
  /** A section of a module (/directory/hubs): a favorite or nothing. */
  section?: boolean;
  onMove: (to: string) => void;
}) {
  const { t } = useI18n();
  const navData = useNavData();
  return (
    <>
      <Show
        when={props.from.favorite}
        fallback={
          <MenuItem icon={<MdOutlineStar_border size={16} />} onClick={() => props.onMove(FAVORITES)}>
            {t("layout.add_favorite")}
          </MenuItem>
        }
      >
        <MenuItem icon={<MdFillStar size={16} />} onClick={() => props.onMove(SHOWN)}>
          {t("layout.remove_favorite")}
        </MenuItem>
      </Show>
      <Show when={!props.section}>
        <MenuSeparator />
        <For each={navGroups(navData()).filter((g) => g.id !== props.group)}>
          {(group) => (
            <MenuItem icon={<MdOutlineDrive_file_move size={16} />} onClick={() => props.onMove(group.id)}>
              {t("layout.move_to_group", { group: groupLabel(group, t) })}
            </MenuItem>
          )}
        </For>
        <MenuSeparator />
        <Show
          when={props.from.hidden}
          fallback={
            <MenuItem icon={<MdOutlineVisibility_off size={16} />} onClick={() => props.onMove(HIDDEN)}>
              {t("layout.hide_from_nav")}
            </MenuItem>
          }
        >
          <MenuItem icon={<MdOutlineVisibility size={16} />} onClick={() => props.onMove(SHOWN)}>
            {t("layout.show_in_nav")}
          </MenuItem>
        </Show>
      </Show>
    </>
  );
}

/**
 * Right-click / long-press on one item of your own nav. A shortcut: the star
 * and Settings → Navigation do the same.
 */
export function NavItemMenu(props: {
  item: NavItemDef;
  /** The group it is shown in; unset for the rail's favorites, which leave them when moved. */
  group?: string;
  favorite: boolean;
  /** A section of a module, which only the favorites list. */
  section?: boolean;
  disabled?: boolean;
  onNavigate?: () => void;
  children: JSX.Element;
}) {
  const { t } = useI18n();
  const navData = useNavData();
  const [config, setConfig] = createSignal(false);
  const configApp = () => {
    const id = moduleIdForPath(props.item.path);
    return id === "cards" || id === "articles" ? id : undefined;
  };
  const move = async (to: string) => {
    const { item, group, favorite } = props, nav = navData();
    try {
      await moveNavItem(
        item,
        favoriteTarget(item, [...(nav?.pinned ?? []), ...(nav?.featured ?? [])]),
        // In the drawer a favorite stays one when it changes groups.
        { favorite: favorite && (to === SHOWN || !group) },
        to, nav,
      );
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("ui.error_title"));
    }
    await refreshNav();
  };
  return (
    <>
      <ContextMenu
        label={t("layout.nav_item_options", { name: str(props.item.label) })}
        class="w-60"
        disabled={props.disabled}
        menu={
          <>
            <NavMoveItems from={{ favorite: props.favorite }} group={props.group} section={props.section} onMove={(to) => void move(to)} />
            <MenuSeparator />
            <Show when={configApp()}>
              <MenuItem icon={<MdOutlineSettings size={16} />} onClick={() => setConfig(true)}>{t("layout.app_settings")}</MenuItem>
            </Show>
            <MenuItem icon={<MdOutlineReorder size={16} />} href="/settings/navigation" onClick={() => props.onNavigate?.()}>
              {t("layout.arrange_nav")}
            </MenuItem>
          </>
        }
      >
        {props.children}
      </ContextMenu>
      <Show when={config() && configApp()}>
        {(app) => <Loading><AppConfigModal app={app()} onClose={() => setConfig(false)} /></Loading>}
      </Show>
    </>
  );
}
