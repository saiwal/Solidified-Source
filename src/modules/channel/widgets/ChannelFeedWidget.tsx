// src/modules/channel/widgets/ChannelFeedWidget.tsx
import { createMemo, For, lazy, Loading, Show, Switch, Match } from "solid-js";
import { useI18n } from "@utsukta/spa-core/i18n";
import { useSearchParams } from "@solidjs/router";
import {
  posts,
  loading,
  loadingMore,
  pinnedPosts,
  viewMode,
  changeView,
  streamHandlers,
} from "../store";
import type { ViewMode } from "@/shared/stream/types";
import StreamList from "@/shared/stream/feedviews/StreamList";
import { ListPlaceholder } from "@/shared/stream/feedviews/ListView";
import { MasonryPlaceholder } from "@/shared/stream/feedviews/MasonryView";
import { FeedPlaceholder } from "@/shared/stream/feedviews/FeedView";
import { TimelinePlaceholder } from "@/shared/stream/feedviews/TimelineView";
import { ViewSwitcher } from "@/shared/stream/filters";
import { activeView, includedViews } from "../feed-views";
import ChannelFeedShell from "./ChannelFeedShell";

// Only fetched on channels that include these layouts.
const NewspaperMasthead = lazy(() => import("./NewspaperFeed").then((m) => ({ default: m.NewspaperMasthead })));
const NewspaperBody = lazy(() => import("./NewspaperFeed").then((m) => ({ default: m.NewspaperBody })));
const ScrapbookBody = lazy(() => import("./ScrapbookFeed"));

function ChannelFeedBody(props: { mode: ViewMode }) {
  const { t } = useI18n();
  const [searchParams] = useSearchParams();

  const hasFilters = () =>
    !!(searchParams.search || searchParams.tag || searchParams.cat || searchParams.mid);
  // Pinned posts render in their own section above the stream, and are
  // filtered out of the main list to avoid showing twice — but only when no
  // filter is active, so a pinned post that matches a search still shows up
  // in the results like any other post.
  // Masonry folds pinned posts into the head of the main grid instead — a
  // separate grid of one pinned card would leave the rest of its row empty.
  const mergePinned = () => !hasFilters() && props.mode === "masonry";
  const mainPosts = () => {
    if (hasFilters()) return posts();
    const rest = posts().filter((p) => !p.pinned);
    return mergePinned() ? [...pinnedPosts(), ...rest] : rest;
  };
  const showPinnedSection = () => !hasFilters() && !mergePinned() && pinnedPosts().length > 0;

  return (
    <Show
      when={!loading()}
      fallback={
        <Switch>
          <Match when={props.mode === "list"}>
            <ListPlaceholder count={8} />
          </Match>
          <Match when={props.mode === "masonry"}>
            <MasonryPlaceholder count={12} />
          </Match>
          <Match when={props.mode === "timeline"}>
            <TimelinePlaceholder />
          </Match>
          <Match when={true}>
            <For each={Array(5).fill(0)}>{() => <FeedPlaceholder />}</For>
          </Match>
        </Switch>
      }
    >
      <Show when={mainPosts().length === 0 && !showPinnedSection()}>
        <p class="text-sm text-muted py-4 text-center">{t("channel.no_posts")}</p>
      </Show>

      <Show when={showPinnedSection()}>
        <div class="mb-4">
          <StreamList posts={pinnedPosts()} viewMode={props.mode} handlers={streamHandlers} />
        </div>
      </Show>

      <StreamList
        posts={mainPosts()}
        viewMode={props.mode}
        handlers={streamHandlers}
        appendingCount={
          loadingMore() && props.mode === "masonry" ? 6 : undefined
        }
      />

      <Show when={loadingMore() && props.mode !== "masonry"}>
        <Switch>
          <Match when={props.mode === "list"}>
            <ListPlaceholder count={4} />
          </Match>
          <Match when={props.mode === "timeline"}>
            <div class="mt-8">
              <TimelinePlaceholder count={2} />
            </div>
          </Match>
          <Match when={true}>
            <For each={Array(3).fill(0)}>{() => <FeedPlaceholder />}</For>
          </Match>
        </Switch>
      </Show>
    </Show>
  );
}

// config.views: the layouts the page owner included. One = no switcher.
export default function ChannelFeedWidget(props: { config?: Record<string, unknown> }) {
  const views = createMemo(() => includedViews(props.config));
  const view = createMemo(() => activeView(viewMode(), views()));
  const categories = createMemo(() =>
    Array.isArray(props.config?.categories) ? props.config.categories.map(String) : [],
  );

  return (
    // The newspaper is one page-width column: masthead, toolbar and paper alike.
    <div class={view() === "newspaper" ? "max-w-6xl mx-auto" : ""}>
      <ChannelFeedShell
        header={
          <Show when={view() === "newspaper"}>
            <Loading><NewspaperMasthead /></Loading>
          </Show>
        }
        viewSwitcher={
          <Show when={views().length > 1}>
            <ViewSwitcher viewMode={view()} onChange={changeView} available={views()} />
          </Show>
        }
        body={() => (
          <Switch fallback={<ChannelFeedBody mode={view()} />}>
            <Match when={view() === "newspaper"}>
              <Loading fallback={<FeedPlaceholder />}><NewspaperBody categories={categories()} /></Loading>
            </Match>
            <Match when={view() === "scrapbook"}>
              <Loading fallback={<FeedPlaceholder />}><ScrapbookBody /></Loading>
            </Match>
          </Switch>
        )}
      />
    </div>
  );
}
