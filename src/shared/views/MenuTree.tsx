// Shared UI pieces for Hubzilla menus, in the nav (a channel's menu tab) and in
// the widgets (MenuBarWidget / MenuTreeWidget): safe href resolution and the
// recursive accordion list used wherever a menu renders vertically.
// API types and fetchers live in @utsukta/spa-core/lib/menus.

import { createSignal, For, Show } from "solid-js";
import type { JSX } from "@solidjs/web";
import { useLocation } from "@solidjs/router";
import { MdFillExpand_more, MdFillOpen_in_new } from "solid-icons/md";
import type { MenuTreeItem } from "@utsukta/spa-core/lib/menus";
import type { NavItemDef } from "@utsukta/spa-core/types/module.types";
import { useNavLink } from "./nav-link";

export type ResolvedHref =
  | { kind: "internal"; path: string }
  | { kind: "external"; url: string; newwin: boolean };

/**
 * Menu links are owner data but could be written by a hostile client —
 * javascript: and friends must never become anchors. Same-origin http(s)
 * links become router paths so navigation stays inside the SPA.
 */
export function resolveHref(item: MenuTreeItem): ResolvedHref | null {
  if (!item.url) return null;
  let u: URL;
  try {
    u = new URL(item.url, window.location.origin);
  } catch {
    return null;
  }
  if (u.protocol !== "http:" && u.protocol !== "https:") return null;
  if (u.origin === window.location.origin && !item.newwin)
    return { kind: "internal", path: u.pathname + u.search + u.hash };
  return { kind: "external", url: u.href, newwin: !!item.newwin };
}

/** Whether a menu leads to this page, at any level. */
export function menuHas(items: MenuTreeItem[], pathname: string): boolean {
  return items.some((item) => {
    if (item.items) return menuHas(item.items, pathname);
    const href = resolveHref(item);
    return href?.kind === "internal" && href.path.split(/[?#]/)[0] === pathname;
  });
}

/** Every page of a menu in the nav, at any level, as a nav item of its own, "Menu › Page": what search goes through. */
export function menuPages(menu: NavItemDef): NavItemDef[] {
  const name = typeof menu.label === "function" ? menu.label() : menu.label;
  const walk = (items: MenuTreeItem[], path: string): NavItemDef[] =>
    items.flatMap((item, i) => {
      const at = `${path}/${i}`;
      if (item.items) return walk(item.items, at);
      const href = resolveHref(item);
      return href
        ? [{ label: `${name} › ${item.label}`, icon: menu.icon, path: at, link: true, href: href.kind === "internal" ? href.path : href.url }]
        : [];
    });
  return walk(menu.items ?? [], menu.path);
}

export function MenuLink(props: {
  item: MenuTreeItem;
  class?: string;
  onNavigate?: () => void;
  children?: JSX.Element;
}) {
  const href = () => resolveHref(props.item);
  const navLink = useNavLink();
  const anchor = () => navLink({ href: (href() as { path: string }).path, link: true });
  return (
    <Show when={href()}>
      {(h) => (
        <Show
          when={h().kind === "internal"}
          fallback={
            <a
              href={(h() as { url: string }).url}
              target={(h() as { newwin: boolean }).newwin ? "_blank" : undefined}
              rel="noopener noreferrer"
              class={props.class}
              onClick={() => props.onNavigate?.()}
            >
              <span class="truncate">{props.item.label}</span>
              <MdFillOpen_in_new size={11} class="shrink-0 text-muted" />
              {props.children}
            </a>
          }
        >
          <a
            href={(h() as { path: string }).path}
            target={anchor().target}
            rel={anchor().rel}
            class={props.class}
            onClick={(e) => { anchor().open?.(e); props.onNavigate?.(); }}
          >
            <span class="truncate">{props.item.label}</span>
            {props.children}
          </a>
        </Show>
      )}
    </Show>
  );
}

/**
 * Vertical multilevel accordion. Renders leaf links and, for submenu items,
 * a toggle row with an indented child list. The submenu holding the current
 * page is open until somebody closes it. Takes the text colour around it.
 */
export function MenuAccordion(props: {
  items: MenuTreeItem[];
  depth?: number;
  onNavigate?: () => void;
}) {
  const depth = () => props.depth ?? 0;
  const location = useLocation();
  const [toggled, setToggled] = createSignal<Record<number, boolean>>({});
  const isOpen = (i: number) => toggled()[i] ?? menuHas(props.items[i]?.items ?? [], location.pathname);
  const toggle = (i: number) => {
    const open = !isOpen(i);
    setToggled((prev) => ({ ...prev, [i]: open }));
  };

  const rowClass =
    "flex items-center gap-2 w-full px-3 py-2 text-sm rounded-lg hover:bg-elevated hover:text-accent " +
    "transition-colors data-active:bg-elevated data-active:text-txt data-active:font-medium";

  return (
    <ul class={depth() > 0 ? "ml-3 border-l border-rim pl-1 space-y-0.5" : "hz-menu-tree space-y-0.5"}>
      <For each={props.items}>
        {(item, i) => (
          <li>
            <Show
              when={item.items?.length}
              fallback={<MenuLink item={item} class={rowClass} onNavigate={props.onNavigate} />}
            >
              <button type="button" onClick={() => toggle(i())} class={rowClass} aria-expanded={isOpen(i()) ? "true" : "false"}>
                <span class="flex-1 truncate text-left">{item.label}</span>
                <MdFillExpand_more
                  size={16}
                  class={`shrink-0 text-muted transition-transform ${isOpen(i()) ? "rotate-180" : ""}`}
                />
              </button>
              <Show when={isOpen(i())}>
                <MenuAccordion items={item.items!} depth={depth() + 1} onNavigate={props.onNavigate} />
              </Show>
            </Show>
          </li>
        )}
      </For>
    </ul>
  );
}
