import { registerModule } from "@utsukta/spa-core/module-registry";
import { useI18n } from "@utsukta/spa-core/i18n";
import { usePageNick } from "@utsukta/spa-core/store/site-config";
import type { WidgetDef } from "@utsukta/spa-core/types/module.types";

// These widgets read the current page channel, so they also work on /profile
// and /viewconnections
const channelWidgetPlacement: Pick<WidgetDef, "slot" | "defaultModules" | "contexts"> = {
  slot: "right",
  defaultModules: ["channel", "profile", "viewconnections"],
  contexts: ["channel", "profile", "viewconnections"],
};

registerModule({
  id: "channel",
  search: { types: ["post"] },
  i18n: ["directory", "network", "graph"],
  routes: [
    { path: "/channel", component: () => import("./views/ChannelView") },
    { path: "/channel/:nick", component: () => import("./views/ChannelView") },
  ],
  navItem: {
    label: () => useI18n().t("nav.channel"),
    icon: "home",
    path: "/channel",
    href: () => `/channel/${usePageNick()()}`,
    context: "all",
  },
  widgets: [
    {
      // Registered first so it tops the default right sidebar on /channel.
      id: "channel.activity_heatmap",
      label: () => useI18n().t("widgets.activity_heatmap"),
      loader: () => import("./widgets/ActivityHeatmapWidget"),
      // Two views of the same data: the heatmap, or an ASCII bonsai
      // (config.view). Placed by default (channel, HQ) as the bonsai.
      configComponent: () => import("./widgets/ActivityConfig"),
      slot: ["right", "contentTop"],
      defaultSlot: "right",
      defaultSpan: 3,
      defaultModules: ["channel", "hq"],
      defaultConfig: { view: "bonsai" },
      contexts: ["channel", "profile", "viewconnections", "hq"],
      helpTarget: "widgets.activity_heatmap",
    },
    {
      id: "channel.details",
      helpTarget: "channel.profile_detail",
      label: () => useI18n().t("widgets.channel_details"),
      loader: () => import("./widgets/ChannelDetailsWidget"),
      slot: "contentTop",
      defaultModules: ["channel"],
      contexts: ["channel"],
    },
    {
      // Which layouts it includes comes from the widget config. Retired
      // channel.feed_<layout> ids map here (RETIRED_WIDGETS, widget-layout.ts).
      id: "channel.feed",
      label: () => useI18n().t("widgets.channel_feed"),
      loader: () => import("./widgets/ChannelFeedWidget"),
      configComponent: () => import("./widgets/ChannelFeedConfig"),
      slot: "contentTop",
      defaultModules: ["channel"],
      contexts: ["channel"],
      helpTarget: "widgets.channel_feed",
    },
    {
      id: "channel.connections",
      label: () => useI18n().t("widgets.connections"),
      loader: () => import("./widgets/ChannelConnectionsWidget"),
      ...channelWidgetPlacement,
      // Redundant beside the full list; still placeable there via the picker.
      defaultModules: ["channel", "profile"],
      helpTarget: "widgets.connections",
    },
    {
      id: "channel.popular",
      label: () => useI18n().t("widgets.popular_posts"),
      loader: () => import("./widgets/ChannelPopularWidget"),
      ...channelWidgetPlacement,
      defaultModules: [],
      helpTarget: "widgets.popular_posts",
    },
    {
      // Style (list | cloud) and rainbow mode come from the widget config.
      id: "channel.categories",
      label: () => useI18n().t("widgets.categories"),
      loader: () => import("./widgets/ChannelCategoryWidget"),
      ...channelWidgetPlacement,
      slot: ["right", "footer"],
      defaultSlot: "right",
      configComponent: () => import("@/shared/stream/components/CategoryStyleConfig"),
      helpTarget: "widgets.categories",
    },
    {
      // Style (cloud | list) and rainbow mode come from the widget config.
      id: "channel.tags",
      label: () => useI18n().t("widgets.tags"),
      loader: () => import("./widgets/ChannelTagWidget"),
      ...channelWidgetPlacement,
      slot: ["right", "footer"],
      defaultSlot: "right",
      configComponent: () => import("@/shared/stream/components/TagStyleConfig"),
      helpTarget: "widgets.tags",
    },
    {
      // Style (list | calendar) comes from the widget config.
      id: "channel.archive",
      label: () => useI18n().t("widgets.archive"),
      loader: () => import("./widgets/ChannelArchiveWidget"),
      ...channelWidgetPlacement,
      slot: ["right", "footer"],
      defaultSlot: "right",
      configComponent: () => import("@/shared/stream/components/ArchiveStyleConfig"),
      helpTarget: "widgets.archive",
    },
    {
      // Opt-in map of geotagged wall posts — picker only, no default placement.
      id: "channel.places",
      helpTarget: "widgets.places",
      label: () => useI18n().t("widgets.channel_places"),
      loader: () => import("./widgets/ChannelPlacesWidget"),
      slot: ["right", "contentTop"],
      defaultModules: [],
      contexts: ["channel", "profile"],
    },
    {
      // Opt-in: your own content by type, topic and order; place several.
      id: "channel.content_list",
      helpTarget: "widgets.content_list",
      label: () => useI18n().t("widgets.content_list"),
      loader: () => import("./widgets/ContentListWidget"),
      slot: ["right", "leftBottom", "header", "contentTop", "footer"],
      defaultSlot: "right",
      defaultModules: [],
      contexts: "any",
      multiInstance: true,
      configComponent: () => import("./widgets/ContentListConfig"),
    },
  ],
  permissions: [],
});
