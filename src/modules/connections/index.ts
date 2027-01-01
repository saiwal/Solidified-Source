// src/modules/connections/index.ts
//
// The people you know: your connections and the tools that act on them. Finding
// new ones is the directory module, which owns the shared shell view and every
// section's code. /connections itself is the list (path ""), since that is
// what the page is opened for.
import { registerModule } from "@utsukta/spa-core/module-registry";
import { useI18n } from "@utsukta/spa-core/i18n";
import type { SubPageItem } from "@/shared/views/SubPageLayout";

export const CONNECTIONS_ITEMS: SubPageItem[] = [
  {
    path: "",
    label: () => useI18n().t("directory.connections"),
    context: "owner",
    requiresApp: "/connections",
  },
  {
    path: "contact-roles",
    label: () => useI18n().t("directory.contact_roles"),
    context: "owner",
    requiresApp: "/permcats",
  },
  {
    path: "privacy-groups",
    label: () => useI18n().t("directory.privacy_groups"),
    context: "owner",
    requiresApp: "/group",
  },
  // Guest tokens are pseudo-contacts (they carry a real xchan + abook row and
  // are granted access like any connection), so they belong with connections
  // rather than in their own top-level nav entry.
  {
    path: "guest-access",
    label: () => useI18n().t("guest_access.title"),
    context: "owner",
    requiresApp: "/tokens",
  },
  // A source is a connection whose posts you republish, so it belongs with the
  // other per-connection tools rather than in its own top-level nav entry.
  {
    path: "sources",
    label: () => useI18n().t("sources.title"),
    context: "owner",
    requiresApp: "/sources",
  },
];

const shell = () => import("@/modules/directory/views/ConnectionsShellView");
const moved = () => import("./views/MovedRedirect");

registerModule({
  id: "connections",
  search: { prefix: "@" },
  i18n: ["chat", "directory", "guest_access", "sources"],
  requiresAuth: true,
  routes: [
    { path: "/connections", component: shell },
    { path: "/connections/*rest", component: shell },
    // Classic Hubzilla's own path for guest access: the same shell, not a redirect.
    { path: "/tokens", component: shell },
    // Where these sections lived until they got a nav entry of their own.
    ...["connections", ...CONNECTIONS_ITEMS.map((i) => i.path).filter(Boolean)]
      .map((p) => ({ path: `/directory/${p}/*rest`, component: moved })),
  ],
  // Not the list: that is the nav item itself.
  searchItems: CONNECTIONS_ITEMS.filter((i) => i.path).map((i) => ({ ...i, path: `/connections/${i.path}` })),
  navItem: {
    label: () => useI18n().t("nav.connections"),
    icon: "connections",
    path: "/connections",
    href: "/connections",
    context: "owner",
  },
  permissions: [],
});
