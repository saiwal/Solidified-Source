// shared/lib/useNav.ts

import { createMemo } from "solid-js";
import {
  useNavData,
  useChannelNav,
  usePinnedApps,
  useFeaturedApps,
  useSystemApps,
  useInstalledApps,
} from "../store/nav-store";

import { isAdmin } from "../store/auth-store";
import type { NavItemDef } from "../types/module.types";
import type { NavActions, NavChannelTab, NavApp, NavLink } from "../lib/nav-api";
import { biToNavIcon } from "../lib/nav-api";
import { appLabel } from "./app-labels";
import { getRoutes, getSpaExclusiveNavItems, getModule, moduleIdForPath } from "../module-registry";
import { useI18n } from "../i18n";
import { useViewerRole } from "../store/site-config";
import { applyNavItemOrder } from "../store/nav-order";
import { disabledFrontendModules } from "../store/disabled-frontend-modules";
import type { ViewerRole } from "../store/site-config";

type ActionMeta = {
  label: string;
  icon: string;
  context: NavItemDef["context"];
};

// ── Role matching (used by useNavActionItems) ─────────────────────────────────

function matchesRole(
  context: NavItemDef["context"],
  role: ViewerRole,
): boolean {
  if (context === "all") return true;
  if (Array.isArray(context)) return (context as string[]).includes(role);
  return context === role;
}

// ── URL helpers ───────────────────────────────────────────────────────────────

function urlToPath(url: string): string {
  try {
    return new URL(url).pathname;
  } catch {
    return url.startsWith("/") ? url : "/" + url;
  }
}

function toSpaHref(url: string): string {
  if (!url) return url;
  try {
    const u = new URL(url);
    if (u.origin === window.location.origin) return u.pathname + u.search;
  } catch {
    // relative or malformed — use as-is
  }
  return url;
}

// Channel tab id (Nav.php) → `nav` locale key.
const TAB_LABEL_KEYS: Record<string, string> = {
  stream: "nav.channel",
  profile: "nav.about",
  "articles-tab": "nav.articles",
  "cards-tab": "nav.cards",
  photos: "nav.photos",
  files: "nav.files",
  calendar: "nav.calendar",
  chat: "nav.chat",
  messenger: "nav.messenger",
  bookmarks: "nav.bookmarks",
  webpages: "nav.webpages",
  wiki: "nav.wiki",
  graph: "nav.graph",
  shop: "nav.shop",
};

/** What a channel tab is called; Settings → Navigation lists them by it. */
export function channelTabLabel(id: string, t: (key: string) => string): string {
  return TAB_LABEL_KEYS[id] ? t(TAB_LABEL_KEYS[id]) : id;
}

/** + id = a link's nav path (NavLinks::PATH): what favorites, groups, hiding and order know it by. */
const LINK_PATH = "/nav-link/";

export function linkToNavItem(link: NavLink): NavItemDef {
  const item = { label: link.name, href: link.url, path: LINK_PATH + link.id, helpTarget: "nav.links", link: true };
  return { ...item, icon: opensElsewhere(item) ? "external" : "link" };
}

/** A link that isn't a page of this app: another site, or something the hub serves itself (a file). */
export function opensElsewhere(item: Pick<NavItemDef, "href" | "link">): boolean {
  if (!item.link) return false;
  const path = (typeof item.href === "function" ? item.href() : item.href).split(/[?#]/)[0];
  return path !== "/" && !(path.startsWith("/") && getModule(moduleIdForPath(path)));
}

function tabToNavItem(tab: NavChannelTab, t: (key: string) => string): NavItemDef {
  if (tab.items) {
    const key = LINK_PATH + tab.id;
    return { label: tab.label ?? "", icon: tab.icon, href: key, path: key, helpTarget: "nav.links", items: tab.items };
  }
  if (tab.label) return linkToNavItem({ id: tab.id, name: tab.label, url: tab.url });
  const href = toSpaHref(tab.url);
  return {
    label: channelTabLabel(tab.id, t),
    icon: tab.icon,
    href,
    path: urlToPath(href),
  };
}

// Server-provided app URLs don't necessarily match the owning module's own
// registered path (e.g. the Calendar app URL is "/cdav/calendar" while the
// module's SPA route/navItem use "/cal"). Route matching via
// `moduleIdForPath` resolves either URL back to the owning module, so we
// prefer that module's own i18n-aware label over the server's raw one.
// (The server's label is translated in the *account's* Hubzilla language, which
// need not be the SPA locale, so this is what keeps the nav in one language.)
//
// Only for the module's own entry point, though — its navItem path (alone or
// with a channel's nick after it), or the app its appUrlSlug names. A module
// may also own alias routes for *other* apps — the directory module answers
// /connections so pasted classic links work — and relabelling those made the
// Connections app render as a second "Directory".
export function appToNavItem(app: NavApp, t: (key: string) => string): NavItemDef {
  const href = toSpaHref(app.url);
  const path = urlToPath(href);
  const mod = getModule(moduleIdForPath(path));
  const isEntryPoint =
    (!!mod?.navItem && `${path}/`.startsWith(`${mod.navItem.path}/`)) ||
    (!!mod?.appUrlSlug && app.url_raw?.includes(mod.appUrlSlug));
  // An app URL outside the module's own path (/cdav/calendar vs /cal/<nick>)
  // would never be the current link there: use the module's.
  const nav = isEntryPoint ? mod?.navItem : undefined;
  // The Apps page's own translation of the app's name; a personal app has none.
  const appName = () => {
    const name = appLabel(app.name, t);
    return name === app.name ? app.label : name;
  };
  return {
    label: nav?.label ?? appName,
    icon: biToNavIcon(app.bi_icon),
    href: nav && !path.startsWith(nav.path) ? nav.href : href,
    path,
  };
}

// Build a set of first-segment path roots from registered SPA routes
// e.g. "/photos/:nick" → "photos", "/page/:nick/*path" → "page"
function buildSpaRoots(): Set<string> {
  return new Set(
    getRoutes()().map((r) => r.path.split("/").filter(Boolean)[0] ?? ""),
  );
}

function isSpaApp(app: NavApp, spaRoots: Set<string>): boolean {
  const href = toSpaHref(app.url);
  if (!href.startsWith("/")) return false;
  const root = href.split("/").filter(Boolean)[0] ?? "";
  // Chatrooms: Messenger serves /chat and has its own nav item / channel tab.
  return root !== "chat" && spaRoots.has(root);
}

/**
 * Would a pinned/featured app with this URL actually render a nav item?
 *
 * Two conditions, matching how the nav above is built: the URL's first segment
 * must be a registered SPA route root (`isSpaApp`'s rule — apps like NSFW at
 * /nsfw or an external Report Bug link have no SPA page at all), and the owning
 * module must declare a navItem (the Invite module deliberately declares none,
 * since its UI is a section of the directory and Nav.php drops it from every
 * app list). Settings → Navigation lists a hidden app only if so.
 */
export function appNavigable(url: string): boolean {
  const href = toSpaHref(url);
  if (!href.startsWith("/")) return false;
  const path = urlToPath(href);
  const root = path.split("/").filter(Boolean)[0] ?? "";
  // Chatrooms: Nav.php drops /chat from pinned/featured (Messenger serves it).
  if (root === "chat" || !buildSpaRoots().has(root)) return false;
  return !!getModule(moduleIdForPath(path))?.navItem;
}

// Owner sees "owner" and "local" context items (they are a local user too).
// "admin" items are also included when the viewer is a site admin.
export function visibleForOwner(context: NavItemDef["context"]): boolean {
  if (!context || context === "all" || context === "owner" || context === "local") return true;
  if (context === "admin") return isAdmin();
  if (Array.isArray(context))
    return (context as string[]).some(
      (c) => c === "owner" || c === "local" || c === "all" || (c === "admin" && isAdmin()),
    );
  return false;
}

// ── Help-mode targets ─────────────────────────────────────────────────────────

// Path roots whose doc topic name doesn't match the path segment itself.
const NAV_HELP_SLUGS: Record<string, string> = {
  cloud: "files",
  cal: "calendar",
  rmagic: "remote_login",
};

/**
 * Help-mode target for a nav item, in "nav.<topic>" form (see
 * src/docs/user/en/nav.md).
 *
 * Items for `appUrlSlug`-gated modules (Calendar, Photos, Wiki, ...) are built
 * from the *server's* app URL (see `appToNavItem` below), which doesn't
 * necessarily match the module's own registered path (e.g. the Calendar app
 * URL is "/cdav/calendar" while the module's SPA route/navItem use "/cal").
 * Route matching via `moduleIdForPath` resolves either URL back to the
 * owning module, so we derive the topic from that module's own registered
 * `navItem` rather than trusting the item's runtime `path` directly.
 */
export function navItemHelpTarget(item: NavItemDef): string {
  if (item.helpTarget) return item.helpTarget;
  const registered = getModule(moduleIdForPath(item.path))?.navItem;
  if (registered?.helpTarget) return registered.helpTarget;
  const seg = (registered?.path ?? item.path).replace(/^\//, "").split(/[/?#]/)[0] || "hq";
  return `nav.${NAV_HELP_SLUGS[seg] ?? seg}`;
}

function dedupByHref(items: NavItemDef[]): NavItemDef[] {
  const seen = new Set<string>();
  return items.filter((item) => {
    const key = typeof item.href === "function" ? item.href() : item.href;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** SPA-only modules (no Hubzilla app) an owner's nav can show: they opt in with hidden: false. */
export function spaNavItems(): NavItemDef[] {
  return getSpaExclusiveNavItems(disabledFrontendModules())
    .filter((item) => item.hidden === false && visibleForOwner(item.context));
}

// ── useNav ────────────────────────────────────────────────────────────────────
export function useNav(subjectNick: () => string): () => NavItemDef[] {
  const channelNav = useChannelNav(subjectNick);
  const pinnedApps = usePinnedApps();
  const featuredApps = useFeaturedApps();
  const systemApps = useSystemApps();
  const installedApps = useInstalledApps();
  const navData = useNavData();
  const viewerRole = useViewerRole();
  const { t } = useI18n();
  const anyT = t as (key: string) => string;

  // With a front page set, /channel/:nick leads there (ChannelView), so the
  // Channel tab asks for the posts outright.
  const channelTabs = () => (channelNav()?.channel_tabs ?? []).map((tab) => {
    const item = tabToNavItem(tab, anyT);
    return tab.id === "stream" && channelNav()?.front_page ? { ...item, href: `${item.href}?stream=1` } : item;
  });

  return createMemo((): NavItemDef[] => {
    const role = viewerRole();
    const nick = subjectNick();
    const spaRoots = buildSpaRoots();

    // Logged-in local user visiting someone else's channel → channel tabs only.
    // System apps are excluded because they carry the viewer's own nick in
    // their URLs and are visually indistinguishable from personal pinned apps.
    if (nick && role === "local") {
      if (channelNav.loading) return [];
      return channelTabs();
    }

    // Anonymous or remote visitor on a channel → channel tabs + system apps.
    if (nick && (role === "anonymous" || role === "remote")) {
      if (channelNav.loading) return [];
      const tabs = channelTabs();
      const tabHrefs = new Set(tabs.map((i) => i.href));
      const sysApps = systemApps()
        .filter((a) => isSpaApp(a, spaRoots))
        .map((a) => appToNavItem(a, anyT))
        .filter((i) => !tabHrefs.has(i.href));
      // Divider between the channel's own tabs and the site-wide apps.
      if (tabs.length && sysApps.length) sysApps[0] = { ...sysApps[0], separatorBefore: true };
      return dedupByHref([...tabs, ...sysApps]);
    }

    // Owner in their own context → pinned + installed featured + SPA-exclusive + admin
    if (role === "owner") {
      const installed = installedApps();
      const filteredPinned = pinnedApps().filter((a) => isSpaApp(a, spaRoots));
      const pinnedUrls = new Set(filteredPinned.map((a) => toSpaHref(a.url)));
      const filteredFeatured = featuredApps().filter(
        (a) =>
          isSpaApp(a, spaRoots) &&
          !pinnedUrls.has(toSpaHref(a.url)) &&
          (installed.size === 0 || installed.has(a.url_raw)),
      );
      const items: NavItemDef[] = [...filteredPinned, ...filteredFeatured].map((a) =>
        appToNavItem(a, anyT),
      );

      // SPA-only modules slot into the featured apps (alphabetical from Nav.php) by label rather
      // than trailing after them; a drag order from applyNavItemOrder still wins.
      const label = (i: NavItemDef) => (typeof i.label === "function" ? i.label() : i.label);
      for (const item of spaNavItems()) {
        if (navData()?.hidden_paths.includes(item.path)) continue;
        const name = label(item);
        const at = items.findIndex(
          (other, i) => i >= filteredPinned.length && label(other).localeCompare(name) > 0,
        );
        items.splice(at === -1 ? items.length : at, 0, item);
      }

      const links = (navData()?.nav_links ?? []).map(linkToNavItem)
        .filter((i) => !navData()!.hidden_paths.includes(i.path));

      // Apps, SPA-exclusive modules and links are one reorderable list — the
      // user can drag any of them into any position in the live nav.
      return applyNavItemOrder([...dedupByHref(items), ...links]);
    }

    // Visitor (anon/remote) not on a channel → system apps only
    return systemApps()
      .filter((a) => isSpaApp(a, spaRoots))
      .map((a) => appToNavItem(a, anyT));
  });
}

// ── useNavActionItems ─────────────────────────────────────────────────────────

const ACTION_ORDER = [
  "admin",
  "settings",
  "moderate",
  "manage",
  "navhome",
  "logout",
  "login",
  "register",
] as const;

type ActionKey = (typeof ACTION_ORDER)[number];

export function useNavActionItems(): () => NavItemDef[] {
  const navData = useNavData();
  const { t } = useI18n();
  const viewerRole = useViewerRole();
  return createMemo((): NavItemDef[] => {
    const actions = navData()?.actions as NavActions | undefined;
    if (!actions) return [];

    const role = viewerRole();
    const ACTION_META: Record<ActionKey, ActionMeta> = {
      admin: {
        label: t("nav.admin"),
        icon: "admin",
        context: "admin",
      },
      settings: {
        label: t("nav.settings"),
        icon: "settings",
        context: ["owner"],
      },
      moderate: {
        label: t("nav.moderate"),
        icon: "moderate",
        context: ["owner"],
      },
      manage: {
        label: t("nav.channels"),
        icon: "manage",
        context: ["owner"],
      },
      navhome: {
        label: t("nav.navhome"),
        icon: "home",
        context: ["local", "remote"],
      },
      logout: {
        label: t("nav.logout"),
        icon: "logout",
        context: ["owner", "local", "remote"],
      },
      login: { label: t("nav.login"), icon: "login", context: "anonymous" },
      register: {
        label: t("nav.register"),
        icon: "register",
        context: "anonymous",
      },
    };
    // These actions have SPA routes — use direct paths to avoid a hard reload.
    const SPA_PATHS: Partial<Record<ActionKey, string>> = {
      admin: "/admin",
      settings: "/settings",
      moderate: "/moderate",
      manage: "/manage",
      login: "/login",
      // Core's own page signs out as well, but leaves everything saved on this
      // device; ours (LogoutView) clears it.
      logout: "/logout",
    };

    return ACTION_ORDER.filter((key) => {
      // Not on someone else's channel — "Take me home" is the way out there.
      if (key === "admin") return isAdmin() && role === "owner";
      if (!actions[key]) return false;
      return matchesRole(ACTION_META[key].context, role);
    }).map((key): NavItemDef => {
      const meta = ACTION_META[key];
      const href = SPA_PATHS[key] ?? (actions[key] as string);
      return {
        label: meta.label,
        icon: meta.icon,
        href,
        path: urlToPath(href),
        context: meta.context,
      };
    });
  });
}
