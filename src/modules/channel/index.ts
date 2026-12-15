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
  i18n: ["directory"],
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
      id: "channel.details",
      helpTarget: "channel.profile_detail",
      label: () => useI18n().t("widgets.channel_details"),
      loader: () => import("./widgets/ChannelDetailsWidget"),
      slot: "contentTop",
      defaultModules: ["channel"],
      contexts: ["channel"],
    },
    {
      id: "channel.feed",
      label: () => useI18n().t("widgets.channel_feed"),
      loader: () => import("./widgets/ChannelFeedWidget"),
      slot: "contentTop",
      defaultModules: ["channel"],
      contexts: ["channel"],
      helpTarget: "widgets.chronological_feed",
    },
    {
      // Opt-in single-layout variants of channel.feed (no view switcher) —
      // picker only, no default placement
      id: "channel.feed_chronological",
      label: () => useI18n().t("widgets.channel_feed_chronological"),
      loader: () => import("./widgets/ChannelFixedFeedWidgets").then((m) => ({ default: m.FeedOnly })),
      slot: "contentTop",
      defaultModules: [],
      contexts: ["channel"],
      helpTarget: "widgets.chronological_feed",
    },
    {
      id: "channel.feed_masonry",
      label: () => useI18n().t("widgets.channel_feed_masonry"),
      loader: () => import("./widgets/ChannelFixedFeedWidgets").then((m) => ({ default: m.MasonryOnly })),
      slot: "contentTop",
      defaultModules: [],
      contexts: ["channel"],
      helpTarget: "widgets.chronological_feed",
    },
    {
      id: "channel.feed_list",
      label: () => useI18n().t("widgets.channel_feed_list"),
      loader: () => import("./widgets/ChannelFixedFeedWidgets").then((m) => ({ default: m.ListOnly })),
      slot: "contentTop",
      defaultModules: [],
      contexts: ["channel"],
      helpTarget: "widgets.chronological_feed",
    },
    {
      // Opt-in alternate layout for channel.feed — picker only, no default placement
      id: "channel.feed_newspaper",
      label: () => useI18n().t("widgets.channel_feed_newspaper"),
      loader: () => import("./widgets/ChannelNewspaperWidget"),
      configComponent: () => import("./widgets/ChannelNewspaperConfig"),
      slot: "contentTop",
      defaultModules: [],
      contexts: ["channel"],
      helpTarget: "widgets.newspaper_feed",
    },
    {
      // Opt-in alternate layout for channel.feed — picker only, no default placement
      id: "channel.feed_timeline",
      label: () => useI18n().t("widgets.channel_feed_timeline"),
      loader: () => import("./widgets/ChannelTimelineWidget"),
      slot: "contentTop",
      defaultModules: [],
      contexts: ["channel"],
      helpTarget: "widgets.timeline_feed",
    },
    {
      // Opt-in alternate layout for channel.feed — picker only, no default placement
      id: "channel.feed_scrapbook",
      label: () => useI18n().t("widgets.channel_feed_scrapbook"),
      loader: () => import("./widgets/ChannelScrapbookWidget"),
      slot: "contentTop",
      defaultModules: [],
      contexts: ["channel"],
      helpTarget: "widgets.scrapbook_feed",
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
      // Opt-in GitHub-style posting activity graph — picker only, no default
      // placement. Also placeable on /hq (see channel.contact_card above).
      id: "channel.activity_heatmap",
      label: () => useI18n().t("widgets.activity_heatmap"),
      loader: () => import("./widgets/ActivityHeatmapWidget"),
      slot: ["right", "contentTop"],
      defaultModules: [],
      contexts: ["channel", "profile", "viewconnections", "hq"],
      helpTarget: "widgets.activity_heatmap",
    },
    {
      // Zen take on the heatmap: an ASCII bonsai grown from the same data.
      id: "channel.bonsai",
      label: () => useI18n().t("widgets.bonsai"),
      loader: () => import("./widgets/BonsaiWidget"),
      slot: ["right", "contentTop"],
      defaultSlot: "right",
      defaultSpan: 3,
      defaultModules: ["hq"],
      contexts: ["channel", "profile", "viewconnections", "hq"],
      helpTarget: "widgets.bonsai",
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
  ],
  permissions: [],
});
