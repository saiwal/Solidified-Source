import { translate } from "@utsukta/spa-core/i18n";
import { apiFetch } from "@utsukta/spa-core/lib/fetch";
import type { NavApiResponse, NavGroupsSetting, NavLink } from "@utsukta/spa-core/lib/nav-api";
import { queryClient } from "@utsukta/spa-core/lib/query-client";
import { navOrder, showNavOrder } from "@utsukta/spa-core/store/nav-order";
import { refetchNavData } from "@utsukta/spa-core/store/nav-store";
import type { NavItemDef } from "@utsukta/spa-core/types/module.types";
import type { FavoriteTarget } from "../FavoriteStar";
import { withGroup } from "./app-categories";

/** One change to the user's apps or nav; throws the hub's message. */
export async function integrationAction(body: object): Promise<{ nav_order?: string[] }> {
  const res = await apiFetch("/spa/settings/integrations", { method: "POST", body: JSON.stringify(body) });
  if (!res.ok) {
    const err = await res.json().catch(() => null);
    throw new Error(err?.error?.message ?? `${translate("ui.error_title")} (${res.status})`);
  }
  return (await res.json()).data;
}

/** The app list first: it holds what a switch in Integrations shows, and a row
 *  redrawn by the nav data before it lands would flip the switch back for a moment. */
export async function refreshNav(): Promise<void> {
  await queryClient.invalidateQueries({ queryKey: ["settings", "integrations"] });
  await refetchNavData();
}

/** Shown at once; refreshNav() afterwards puts it right if the hub refused. */
export async function saveNavGroups(next: NavGroupsSetting): Promise<void> {
  queryClient.setQueriesData<NavApiResponse>({ queryKey: ["nav"] }, (d) => d && { ...d, nav_groups: next });
  await integrationAction({ action: "groups", ...next });
}

/** The order of the whole nav, by path ([] = alphabetical): shown at once, put back if the hub refuses. */
export async function saveNavOrder(order: string[]): Promise<void> {
  const before = navOrder();
  showNavOrder(order);
  try {
    await integrationAction({ action: "reorder", order });
  } catch (e) {
    showNavOrder(before);
    throw e;
  }
}

/** The links you added to your nav, all of them. */
export const saveNavLinks = (links: NavLink[]) => integrationAction({ action: "links", links });

/** Back to this hub's own nav if its admin set one up, else to the built-in groups in alphabetical order. */
export async function resetNav(): Promise<void> {
  showNavOrder((await integrationAction({ action: "reset" })).nav_order ?? []);
}

/** Where an item can go besides a group (by its id). */
export const FAVORITES = "favorites", HIDDEN = "hidden", SHOWN = "shown";

/** Where it is now. In the phone's drawer a favorite also stays in its group. */
export interface NavPlace {
  favorite?: boolean;
  hidden?: boolean;
}

/**
 * Moves a nav item: to FAVORITES, to HIDDEN, to a group, or SHOWN — out of the
 * favorites or the hidden ones, back to the group it has. Follow with refreshNav().
 */
export async function moveNavItem(item: NavItemDef, target: FavoriteTarget, from: NavPlace, to: string, nav?: NavApiResponse): Promise<void> {
  if (to === FAVORITES) return void await integrationAction({ ...target, action: "pin", enabled: true });
  if (to === HIDDEN) return void await integrationAction({ ...target, action: "nav", enabled: false });
  if (to !== SHOWN) await saveNavGroups(withGroup(item, to, nav));
  // Un-favoriting keeps an app in the nav.
  if (from.favorite) await integrationAction({ ...target, action: "pin", enabled: false });
  if (from.hidden) await integrationAction({ ...target, action: "nav", enabled: true });
}
