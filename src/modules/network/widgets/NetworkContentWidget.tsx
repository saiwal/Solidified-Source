import { createEffect, onCleanup, Show, For, Switch, Match, untrack } from "solid-js";
import { useLocation, useSearchParams } from "@solidjs/router";
import { useAuth } from "@utsukta/spa-core/store/auth-store";
import { useI18n } from "@utsukta/spa-core/i18n";
import { useScrollStyle } from "@utsukta/spa-core/store/scroll-style";
import StreamList from "@/shared/stream/feedviews/StreamList";
import type { StreamHandlers } from "@/shared/stream/types";
import { ListPlaceholder } from "@/shared/stream/feedviews/ListView";
import { MasonryPlaceholder } from "@/shared/stream/feedviews/MasonryView";
import { FeedPlaceholder } from "@/shared/stream/feedviews/FeedView";
import { TimelinePlaceholder } from "@/shared/stream/feedviews/TimelineView";
import StreamFilters from "../views/StreamFilters";
import { parseNetworkParams } from "../api";
import {
  viewMode, posts, applyNetwork, loadedNetworkParams, resetPosts,
  loading, failed, retry, loadMore, loadingMore, hasMore, newPosts, flushNewPosts, sortPref,
  handleLike, handleDislike, handleRepeat,
  handleStar, handleDelete, handleEdit,
  handleComment, loadComments, loadMoreComments, handleRefresh,
} from "../store";
import LoadFailed from "@/shared/stream/components/LoadFailed";
import { Button } from "@ui/Button";
const handlers: StreamHandlers = {
  onLike:           handleLike,
  onDislike:        handleDislike,
  onRepeat:         handleRepeat,
  onComment:        handleComment,
  onLoadComments:   loadComments,
  onLoadMoreComments: loadMoreComments,
  onStar:           handleStar,
  onDelete:         handleDelete,
  onEdit:           handleEdit,
  onRefresh:        handleRefresh,
};

export default function NetworkContentWidget() {
  const auth = useAuth();
  const { t } = useI18n();
  const scrollStyle = useScrollStyle();
  const [searchParams, setSearchParams] = useSearchParams();
  let initialized = false;
  let sentinel!: HTMLDivElement;

  createEffect(() => auth.loading, (loading) => {
    if (loading) return;
    if (initialized) return;
    initialized = true;
    // A bare /network starts from the remembered sort. Merge it into the params
    // directly too — setSearchParams hasn't landed by the time we read them.
    // One-shot init from the URL and the remembered sort, not dependencies.
    untrack(() => {
      const pref = sortPref();
      const params = searchParams.order ? searchParams : { ...searchParams, ...pref };
      if (!searchParams.order && pref.order) setSearchParams(pref, { replace: true });
      applyNetwork(parseNetworkParams(params));
    });
  });

  // Links from outside the filter controls (a forum's "See all" in the
  // notifications panel, saved-search-style URLs) only change the URL.
  // `search` is left to the search box, which debounces its own apply.
  const location = useLocation();
  // The URL is the trigger; the params and loaded state are read, not tracked.
  createEffect(() => location.search, () => untrack(() => {
    const loaded = loadedNetworkParams();
    if (!loaded) return;
    const next = parseNetworkParams(searchParams);
    const { search: _a, ...a } = next;
    const { search: _b, ...b } = loaded;
    if (JSON.stringify(a) !== JSON.stringify(b)) applyNetwork(next);
  }), { defer: true });

  onCleanup(() => resetPosts());

  createEffect(() => scrollStyle() === "endless", (endless) => {
    if (!endless || !sentinel) return;
    const observer = new IntersectionObserver(
      (entries) => { if (entries[0].isIntersecting) loadMore(); },
      { rootMargin: "200px" },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  });

  return (
    <div class="relative">
      <StreamFilters />

      <Show when={newPosts().length > 0}>
        <div class="hz-new-posts sticky top-2 z-10 flex justify-center">
          <Button onClick={() => flushNewPosts()}>
            ↑ {newPosts().length} {newPosts().length === 1 ? t("network.new_post") : t("network.new_posts")}
          </Button>
        </div>
      </Show>

      <Show
        when={!loading()}
        fallback={
          <Switch>
            <Match when={viewMode() === "list"}>
              <ListPlaceholder count={8} />
            </Match>
            <Match when={viewMode() === "masonry"}>
              <MasonryPlaceholder count={12} />
            </Match>
            <Match when={viewMode() === "timeline"}>
              <TimelinePlaceholder />
            </Match>
            <Match when={true}>
              <For each={Array(5).fill(0)}>{() => <FeedPlaceholder />}</For>
            </Match>
          </Switch>
        }
      >
        <Show when={!failed() || posts().length > 0}>
          <StreamList
            posts={posts()}
            viewMode={viewMode()}
            handlers={handlers}
            appendingCount={
              loadingMore() && viewMode() === "masonry" ? 6 : undefined
            }
          />
        </Show>
        <Show when={failed()}><LoadFailed retry={retry} /></Show>

        <Show when={loadingMore() && viewMode() !== "masonry"}>
          <Switch>
            <Match when={viewMode() === "list"}>
              <ListPlaceholder count={4} />
            </Match>
            <Match when={viewMode() === "timeline"}>
              <div class="mt-8">
                <TimelinePlaceholder count={2} />
              </div>
            </Match>
            <Match when={true}>
              <For each={Array(3).fill(0)}>{() => <FeedPlaceholder />}</For>
            </Match>
          </Switch>
        </Show>

        <Show when={hasMore() && !failed() && !loadingMore() && scrollStyle() === "load_more"}>
          <div class="flex justify-center py-4">
            <Button variant="ghost" onClick={loadMore}>
              {t("network.load_more")}
            </Button>
          </div>
        </Show>

        <Show when={!hasMore() && posts().length > 0}>
          <p class="text-center py-4 text-sm text-muted">{t("network.all_caught_up")}</p>
        </Show>
      </Show>

      <div ref={sentinel} class="h-1" />
    </div>
  );
}
