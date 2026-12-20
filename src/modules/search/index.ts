import { registerModule } from "@utsukta/spa-core/module-registry";
import { useI18n } from "@utsukta/spa-core/i18n";

// Full-page search (the Ctrl+K palette as a page). Core also renders hashtags
// as links to /search?tag=… (bbcode at save time, federated bodies).
registerModule({
  id: "search",
  routes: [{ path: "/search", component: () => import("./SearchView") }],
  // SPA-only, so it opts into the owner's nav; grouped under System
  // (shared/views/layout/app-categories.ts).
  navItem: {
    label: () => useI18n().t("nav.search"),
    icon: "search",
    path: "/search",
    href: "/search",
    hidden: false,
  },
  permissions: [],
});
