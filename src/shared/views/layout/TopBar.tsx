import { createMemo, For, Show, untrack } from "solid-js";
import { useLocation } from "@solidjs/router";
import { MdOutlineDrag_indicator, MdOutlineExpand_more } from "solid-icons/md";
import { useI18n } from "@utsukta/spa-core/i18n";
import { helpable } from "@utsukta/spa-core/lib/helpable";
import { navItemHelpTarget } from "@utsukta/spa-core/lib/useNav";
import type { LayoutChrome } from "@utsukta/spa-core/lib/useLayoutChrome";
import { createDragReorder } from "@utsukta/spa-core/lib/useDragReorder";
import { commitNavOrder } from "@utsukta/spa-core/store/nav-order";
import { editingWidgets } from "@utsukta/spa-core/store/widget-layout";
import type { NavItemDef } from "@utsukta/spa-core/types/module.types";
import { Menu, MenuItem, MenuSeparator } from "@ui/Menu";
import { Popover } from "@ui/Popover";
import { Avatar } from "@ui/Avatar";
import { CountBadge } from "@ui/Badge";
import { IconButton } from "@ui/Button";
import { getNavIcon } from "@/shared/views/NavItem";
import { MenuAccordion, menuHas } from "@/shared/views/MenuTree";
import { useNavLink } from "@/shared/views/nav-link";
import { NavUtilityIcons } from "@/shared/views/NavUtilities";
import { ChannelMenuItems } from "@/shared/views/ChannelSwitcher";
import BrandBlock from "@/shared/views/layout/BrandBlock";
import { anyUnread, groupLabel, groupNavItems } from "@/shared/views/layout/app-categories";
import { NavItemMenu } from "@/shared/views/layout/NavItemMenu";
import { useFavorites } from "@/shared/views/layout/favorites";

const str = (v: string | (() => string)) => (typeof v === "function" ? v() : v);

/**
 * The overlay themes' desktop nav (lg and up): one bar across the top in
 * place of solidified's left rail (DesktopMenu). Brutalist and terminal import
 * it from their Layout.tsx (solidified never does) and restyle it through the
 * hz-topbar-* hook classes in their own index.css. Brand | tabs | Apps menu | utilities |
 * account menu. Below lg the shared MobileMenu is unchanged.
 *
 * Same data and rules as DesktopMenu: in your own context the tabs are your
 * favorites and the rest of the apps sit grouped in the Apps menu; visiting a
 * channel the tabs are that channel's flat tab list, in which a webpage menu
 * is a tab with a dropdown. The account menu holds
 * DesktopMenu's ActionList items (settings, manage, logout…); with the
 * channel switcher on, /manage expands in place into the channel list (as
 * menu items — the rail's inline accordion would break menu semantics).
 * In edit-layout mode the tabs reorder by drag handle, exactly as the rail's
 * favorites (or, visiting a channel, its flat tab list) do.
 */
export default function TopBar(props: { chrome: LayoutChrome }) {
  const { t } = useI18n();
  const {
    navData, navItems, actionItems, navViewer, viewerRole, isLocalUser, activeModuleId, hidesNavChrome,
    desktopNavDrag, channelSwitcherActive, navChannels,
  } = props.chrome;

  const grouped = () => viewerRole() === "owner";
  const favorites = useFavorites(navItems);
  // DesktopMenu's two drags: favorites commit to the server's nav_order; a
  // visited channel's flat list uses the chrome's own (the rail isn't mounted
  // in this theme, so nothing else holds it).
  const favDrag = createDragReorder(favorites, (i) => i.path, (order) => commitNavOrder(navItems(), order));
  const drag = () => (grouped() ? favDrag : desktopNavDrag);
  const groups = createMemo(() => {
    const fav = new Set(favorites().map((i) => i.path));
    return groupNavItems(navItems().filter((i) => !fav.has(i.path)), navData());
  });

  const navLink = useNavLink();
  const location = useLocation();
  const MenuTab = (p: { item: NavItemDef }) => (
    <Popover
      placement="bottom-start"
      class="w-64 max-h-[70vh] overflow-y-auto"
      trigger={(trigger, open) => (
        <button
          type="button"
          {...trigger}
          ref={[trigger.ref, helpable(() => navItemHelpTarget(p.item))]}
          data-active={menuHas(p.item.items!, location.pathname) ? "" : undefined}
          class="hz-topbar-tab flex shrink-0 items-center gap-1 px-4"
        >
          {str(p.item.label)}
          <MdOutlineExpand_more size={16} class={open() ? "rotate-180" : ""} />
        </button>
      )}
    >
      {(close) => (
        <nav aria-label={str(p.item.label)}>
          <MenuAccordion items={p.item.items!} onNavigate={close} />
        </nav>
      )}
    </Popover>
  );
  // The current tab is the router's `data-active` (path or path prefix,
  // query ignored) — see NavItem on why we don't write aria-current here.
  const Tab = (p: { item: NavItemDef }) => {
    const anchor = () => navLink(p.item);
    return (
      <NavItemMenu item={p.item} favorite section={!navItems().some((i) => i.path === p.item.path)} disabled={!grouped()}>
      <div
        // One-time read: a ref binds once at mount (drag() reads viewerRole).
        ref={untrack(() => drag().registerRef(p.item.path))}
        class={["flex shrink-0 items-stretch", {
          "hz-topbar-editing": editingWidgets(),
          "opacity-50": drag().draggingKey() === p.item.path,
        }]}
      >
        <Show when={editingWidgets()}>
          <IconButton
            label={t("nav.drag_reorder")}
            size="sm"
            class="touch-none self-center"
            onPointerDown={(e: PointerEvent) => {
              e.preventDefault();
              drag().beginDrag(p.item);
            }}
          >
            <MdOutlineDrag_indicator size={16} />
          </IconButton>
        </Show>
      <Show when={!p.item.items} fallback={<MenuTab item={p.item} />}>
        <a
          ref={helpable(() => navItemHelpTarget(p.item))}
          href={str(p.item.href)}
          target={anchor().target}
          rel={anchor().rel}
          onClick={(e) => anchor().open?.(e)}
          class="hz-topbar-tab flex shrink-0 items-center gap-2 px-4"
        >
          <span aria-hidden="true" class="flex">{getNavIcon(p.item.icon, 18)}</span>
          <span>{str(p.item.label)}</span>
          <CountBadge n={Number(p.item.badge?.() ?? 0)} />
        </a>
      </Show>
      </div>
      </NavItemMenu>
    );
  };

  return (
    <Show when={!hidesNavChrome()}>
      <div class="hz-topbar hidden lg:flex items-stretch shrink-0 relative z-30 bg-surface">
        <div class="hz-topbar-brand flex items-center px-4 shrink-0">
          <BrandBlock banner={navData()?.banner} logoUrl={navData()?.sitelogo} />
        </div>

        {/* Visiting a channel: whose tabs these are. A label, not a link —
            the channel's own first tab already links home, and the router
            would mark both current. */}
        <Show when={navData()?.subject}>
          {(subject) => (
            <div class="hz-topbar-tab flex shrink-0 items-center gap-2 px-4">
              <Avatar src={subject().avatar} name={subject().name} size={6} />
              <span class="max-w-40 truncate">{subject().name}</span>
            </div>
          )}
        </Show>

        <nav aria-label={t("layout.main_navigation")} data-tour="nav.primary" class="flex min-w-0 flex-1 items-stretch overflow-x-auto">
          <For each={drag().displayItems()}>{(item) => <Tab item={item} />}</For>

          <Show when={grouped() && groups().length > 0}>
            <Menu
              label={t("layout.apps")}
              placement="bottom-start"
              class="w-max max-w-[min(52rem,calc(100vw-2rem))] max-h-[70vh] overflow-y-auto"
              trigger={(trigger, open) => (
                <button type="button" {...trigger} class="hz-topbar-tab flex shrink-0 items-center gap-1 px-4">
                  {t("layout.apps")}
                  <Show when={!open() && groups().some((g) => anyUnread(g.items))}>
                    <span class="w-1.5 h-1.5 rounded-full bg-accent" />
                  </Show>
                  <MdOutlineExpand_more size={16} class={open() ? "rotate-180" : ""} />
                </button>
              )}
            >
              {/* One column per category; the panel shrinks to fit them and wraps past its max width. */}
              <div class="flex flex-wrap items-start gap-x-2 gap-y-1">
                <For each={groups()}>
                  {(group) => (
                    <div class="w-44">
                      <div aria-hidden="true" class="px-3 pt-2 pb-1 text-[0.625rem] font-bold uppercase tracking-widest text-muted">
                        {groupLabel(group, t)}
                      </div>
                      <For each={group.items}>
                        {(item) => (
                          <NavItemMenu item={item} favorite={false} group={group.id}>
                            <MenuItem
                              href={str(item.href)}
                              target={navLink(item).target}
                              rel={navLink(item).rel}
                              onClick={(e) => navLink(item).open?.(e)}
                              icon={getNavIcon(item.icon, 18)}
                            >
                              {str(item.label)}
                              <CountBadge n={Number(item.badge?.() ?? 0)} class="ml-auto" />
                            </MenuItem>
                          </NavItemMenu>
                        )}
                      </For>
                    </div>
                  )}
                </For>
              </div>
            </Menu>
          </Show>
        </nav>

        <NavUtilityIcons moduleId={activeModuleId()} class="hz-topbar-utils flex shrink-0 items-center gap-0.5 px-2" />

        {/* Account / visitor actions (Settings, Manage, Logout — or Sign in). */}
        <Show when={actionItems().length > 0}>
          <Menu
            label={t("layout.account")}
            placement="bottom-end"
            class="w-60"
            trigger={(trigger) => (
              <button
                type="button"
                {...trigger}
                ref={[trigger.ref, helpable(() => "nav.account_menu")]}
                class="hz-topbar-account flex shrink-0 items-center gap-2 px-4"
              >
                <Show when={isLocalUser()} fallback={<span>{t("layout.account")}</span>}>
                  <Avatar src={navViewer()?.avatar} name={navViewer()?.name} size={7} />
                  <span class="max-w-32 truncate normal-case">{navViewer()?.name}</span>
                </Show>
                <MdOutlineExpand_more size={16} />
              </button>
            )}
          >
            <For each={actionItems()}>
              {(item) => (
                <Show
                  when={channelSwitcherActive() && item.path === "/manage"}
                  fallback={
                    <MenuItem href={str(item.href)} icon={getNavIcon(item.icon, 18)}>
                      {str(item.label)}
                    </MenuItem>
                  }
                >
                  {/* ChannelSwitcher's list, flattened into the menu. */}
                  <MenuSeparator />
                  <div aria-hidden="true" class="px-3 pt-2 pb-1 text-[0.625rem] font-bold uppercase tracking-widest text-muted">
                    {str(item.label)}
                  </div>
                  <ChannelMenuItems channels={navChannels()} currentNick={navViewer()?.nick} iconSize={18} />
                  <MenuSeparator />
                </Show>
              )}
            </For>
          </Menu>
        </Show>
      </div>
    </Show>
  );
}
