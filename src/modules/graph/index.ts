import { registerModule } from "@utsukta/spa-core/module-registry";
import { useI18n } from "@utsukta/spa-core/i18n";
import { usePageNick } from "@utsukta/spa-core/store/site-config";

registerModule({
  id: "graph",
  routes: [
    { path: "/graph", component: () => import("./views/GraphView") },
    { path: "/graph/:nick", component: () => import("./views/GraphView") },
    { path: "/topic/:nick", component: () => import("./topics/TopicView") },
    { path: "/topic/:nick/*", component: () => import("./topics/TopicView") },
  ],
  navItem: {
    label: () => useI18n().t("nav.graph"),
    icon: "graph",
    path: "/graph",
    href: () => `/graph/${usePageNick()()}`,
    hidden: false,
    context: "local",
  },
  // Off until switched on in Settings → Integrations, like Jellyfin. On a
  // channel's pages the *owner's* switch decides (channelScoped): it is what
  // puts the Graph tab on their channel and lets visitors open /graph/<nick>.
  frontendFeature: {
    label: () => useI18n().t("nav.graph"),
    description: () => useI18n().t("nav.graph_desc"),
    defaultEnabled: false,
    channelScoped: true,
  },
  widgets: [
    {
      // The map's filters (types, hashtags, categories, drafts). Locked: the
      // map has no other place to change them.
      id: "graph.filters",
      label: () => useI18n().t("widgets.graph_filters"),
      loader: () => import("./widgets/GraphFiltersWidget"),
      slot: "right",
      defaultModules: ["graph"],
      locked: true,
    },
    {
      // Opt-in: links to the topic pages, wherever the user puts it.
      id: "graph.topics",
      helpTarget: "widgets.topics",
      label: () => useI18n().t("widgets.topics"),
      loader: () => import("./topics/TopicsWidget"),
      slot: ["right", "leftBottom", "contentTop", "footer"],
      defaultSlot: "right",
      defaultModules: [],
      contexts: "any",
      multiInstance: true,
      configComponent: () => import("./topics/TopicsConfig"),
    },
    {
      // Renders only on a topic page.
      id: "graph.related_topics",
      helpTarget: "widgets.topics",
      label: () => useI18n().t("widgets.related_topics"),
      loader: () => import("./topics/RelatedTopicsWidget"),
      slot: "right",
      defaultModules: ["graph"],
      contexts: ["graph"],
    },
    {
      // "Linked from" — renders nothing off a single-item page or with no backlinks.
      id: "graph.backlinks",
      helpTarget: "widgets.backlinks",
      label: () => useI18n().t("widgets.backlinks"),
      loader: () => import("./widgets/BacklinksWidget"),
      slot: ["right", "footer"],
      defaultSlot: "right",
      defaultModules: ["wiki", "articles", "cards", "post", "notepad", "webpages"],
      contexts: "any",
    },
  ],
  permissions: [],
});
