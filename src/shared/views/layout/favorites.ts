import { createEffect, createMemo, createSignal, type Accessor } from "solid-js";
import { getModule, moduleIdForPath } from "@utsukta/spa-core/module-registry";
import { applyNavItemOrder } from "@utsukta/spa-core/store/nav-order";
import { useNavData } from "@utsukta/spa-core/store/nav-store";
import type { NavItemDef } from "@utsukta/spa-core/types/module.types";
import { loadJumpLabels, useJumpItems } from "../search/CommandPalette";
import { pinnedNavItems } from "./app-categories";

/**
 * Your favorites, in your order: pinned nav items, then whatever else is
 * pinned by path — a section of a module (/directory/hubs) or a page with no
 * nav entry (/moderate). Those are looked up in the Ctrl+K jump list, so one
 * that is switched off or uninstalled drops out here as it does there.
 */
export function useFavorites(navItems: Accessor<NavItemDef[]>): Accessor<NavItemDef[]> {
  const navData = useNavData();
  const jumpItems = useJumpItems(navItems);
  const pinned = createMemo(() => pinnedNavItems(navItems(), navData()?.pinned ?? [], navData()?.pinned_paths));
  const others = createMemo(() => {
    const have = new Set(pinned().map((i) => i.path));
    return (navData()?.pinned_paths ?? []).filter((p) => !have.has(p));
  });

  // A section's name is in its module's own strings, which load with that
  // module: fetch them first, or the raw key shows for a moment.
  const [named, setNamed] = createSignal(false);
  createEffect(() => others().map((p) => getModule(moduleIdForPath(p))).filter((m) => m !== null), (mods) => {
    if (mods.length) void loadJumpLabels(mods).then(() => setNamed(true));
  });

  return createMemo(() => {
    const sections = named() ? others().flatMap((p) => {
      const item = jumpItems().find((i) => i.path === p);
      return item ? [{ ...item, label: item.sectionLabel ?? item.label }] : [];
    }) : [];
    return applyNavItemOrder([...pinned(), ...sections]);
  });
}
