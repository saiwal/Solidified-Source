// Finding people and hubs. Those you already know are the connections module.
import { registerModule } from "@utsukta/spa-core/module-registry";
import { useI18n } from "@utsukta/spa-core/i18n";
import type { SubPageItem } from "@/shared/views/SubPageLayout";

export const DIRECTORY_ITEMS: SubPageItem[] = [
  {
    path: "people",
    label: () => useI18n().t("directory.people_groups"),
    context: "all",
  },
  {
    path: "suggest",
    label: () => useI18n().t("directory.suggestions"),
    context: ["local", "owner"],
    requiresApp: "/suggest",
  },
  // Inviting is a people-facing action rather than a per-connection tool, so it
  // sits with the directory/suggestions group.
  {
    path: "invite",
    label: () => useI18n().t("invite.title"),
    context: ["local", "owner"],
    requiresApp: "/invite",
  },
  { path: "hubs", label: () => useI18n().t("directory.hubs"), context: "all" },
];

const subRoutes = DIRECTORY_ITEMS.map((item) => ({
  path: `/directory/${item.path}`,
  component: () => import("./views/ConnectionsShellView"),
}));

registerModule({
  id: "directory",
  search: { prefix: "@" },
  i18n: ["invite"],
  routes: [
    {
      path: "/directory",
      component: () => import("./views/ConnectionsShellView"),
    },
    {
      path: "/directory/*",
      component: () => import("./views/ConnectionsShellView"),
    },
    ...subRoutes,
    // Classic-Hubzilla entry point people paste into webpages / menus.
    { path: "/follow", component: () => import("./views/FollowView") },
  ],
  searchItems: DIRECTORY_ITEMS.map((i) => ({ ...i, path: `/directory/${i.path}` })),
  navItem: {
    label: () => useI18n().t("nav.directory"),
    icon: "directory",
    path: "/directory",
    href: "/directory",
    context: "all",
  },
  slots: {},
  permissions: [],
});
