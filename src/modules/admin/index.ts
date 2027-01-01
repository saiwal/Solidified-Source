import { registerModule } from "@utsukta/spa-core/module-registry";
import { useI18n } from "@utsukta/spa-core/i18n";
import type { SubPageItem } from "@/shared/views/SubPageLayout";

export const ADMIN_ITEMS: SubPageItem[] = [
  { path: "summary", label: () => useI18n().t("admin.summary_title") },
  { path: "site", label: () => useI18n().t("admin.site_title") },
  { path: "accounts", label: () => useI18n().t("admin.accounts_title") },
  { path: "service-classes", label: () => useI18n().t("admin.service_classes_title") },
  { path: "channels", label: () => useI18n().t("admin.channels_title") },
  { path: "security", label: () => useI18n().t("admin.security_title") },
  { path: "features", label: () => useI18n().t("admin.features_title") },
  { path: "addons", label: () => useI18n().t("admin.addons_title") },
  { path: "themes", label: () => useI18n().t("admin.themes_title") },
  { path: "inspect-queue", label: () => useI18n().t("admin.queue_title") },
  { path: "queueworker", label: () => useI18n().t("admin.queueworker_title") },
  { path: "profile-fields", label: () => useI18n().t("admin.profile_fields_title") },
  { path: "dbsync", label: () => useI18n().t("admin.db_title") },
  { path: "logs", label: () => useI18n().t("admin.logs_title") },
  { path: "live", label: () => useI18n().t("admin.live_title") },
  { path: "navigation", label: () => useI18n().t("admin.nav_title") },
];
// Derive all sub-routes from ADMIN_ITEMS so the list is always in sync.
// Every path points to the same SettingsView — it does the section switching.
const adminRoutes = ADMIN_ITEMS.map((item) => ({
  path: `/admin/${item.path}`,
  component: () => import("./views/AdminView"),
}));

registerModule({
  id: "admin",
  i18n: ["hub"], // feature names
  routes: [
    { path: "/admin", component: () => import("./views/AdminView") },
    ...adminRoutes,
  ],
  requiresAuth: true,
  searchItems: ADMIN_ITEMS.map((i) => ({ ...i, path: `/admin/${i.path}` })),

  navItem: {
    label: () => useI18n().t("nav.admin"),
    icon: "admin",
    path: "/admin",
    href: "/admin",
    context: ["admin"],
    hidden: true,
  },
  slots: {},
});
