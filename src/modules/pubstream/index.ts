// src/modules/pubstream/index.ts
import { registerModule } from "@utsukta/spa-core/module-registry";
import { useI18n } from "@utsukta/spa-core/i18n";


registerModule({
  id: "pubstream",
  search: { prefix: "#" },
  routes: [
    {
      path: "/pubstream",
      component: () => import("./views/PubstreamView"),
    },
  ],
  navItem: {
    path: "/pubstream",
    label: () => useI18n().t("nav.pubstream"),
    icon: "pubstream",
		href: "/pubstream",
		context: "all",
  },
  widgets: [
    {
      id: "pubstream.content",
      helpTarget: "nav.pubstream",
      label: () => useI18n().t("widgets.pubstream_content"),
      loader: () => import("./widgets/PubstreamContentWidget"),
      slot: "contentTop",
      defaultModules: ["pubstream"],
      contexts: ["pubstream"],
      locked: true,
    },
    {
      // Style (cloud | list) and rainbow mode come from the widget config.
      id: "pubstream.tags",
      label: () => useI18n().t("widgets.tags"),
      loader: () => import("./widgets/PubstreamTagWidget"),
      slot: ["right", "footer"],
      defaultSlot: "right",
      defaultModules: ["pubstream"],
      contexts: ["pubstream"],
      configComponent: () => import("@/shared/stream/components/TagStyleConfig"),
      helpTarget: "widgets.tags",
    },
  ],
  appUrlSlug: "/pubstream",
});
