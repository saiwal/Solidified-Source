import { useSearchParams } from "@solidjs/router";
import { Show, onSettled, createSignal, Switch, Match, For, createEffect, untrack } from "solid-js";
import { useI18n } from "@utsukta/spa-core/i18n";
import {
  threads,
  posts,
  loading,
  hasMore,
  disabled,
  meta,
  loadPubstream,
  loadMore,
  optimistic,
  removePost,
  viewMode,
  changeView,
  newThreadCount,
  flushNewPosts,
  watchPubstream,
  order,
  range,
  changeOrder,
} from "../store";
import { isFeatureEnabled } from "@utsukta/spa-core/store/auth-store";
import { apiDeleteItem } from "@utsukta/spa-core/lib/item-api";
import { MasonryPlaceholder } from "@/shared/stream/feedviews/MasonryView";
import { ListPlaceholder } from "@/shared/stream/feedviews/ListView";
import { FeedPlaceholder } from "@/shared/stream/feedviews/FeedView";
import { TimelinePlaceholder } from "@/shared/stream/feedviews/TimelineView";
import { exitCard } from "@/shared/stream/reveal";
import StreamList from "@/shared/stream/feedviews/StreamList";
import { ViewSwitcher, SortSelect, type SortOrder } from "@/shared/stream/filters";
import type { StreamHandlers } from "@/shared/stream/types";
import { toggleVerb, repeatItem } from "@/shared/stream/store/actions-store";
import { MdFillPublic, MdFillSearch, MdFillClose } from "solid-icons/md";
import { useScrollStyle } from "@utsukta/spa-core/store/scroll-style";
import { Button, IconButton } from "@ui/Button";
import { Input } from "@ui/Field";
import { useMobileActions, usePageSearch } from "@/shared/views/layout/PageActions";
import { setReaction } from "@/shared/stream/store/createStreamStore";

// ── iid lookup from the pubstream flat posts signal ────────────────────────
function iidForMid(mid: string): number {
  const found = posts().find((p) => p.mid === mid || p.uuid === mid);
  return found?.iid ?? 0;
}

// ── Handlers ───────────────────────────────────────────────────────────────
function usePubstreamHandlers(tag: () => string): StreamHandlers {
  return {
    onLike(mid: string) {
      const node = posts().find((p) => p.mid === mid || p.uuid === mid);
      if (!node) return;
      const on = !node.viewerLiked;
      void optimistic(mid, (n) => setReaction(n, "like", on), () => toggleVerb(iidForMid(mid), "like"));
    },
    onDislike(_mid: string) {},
    onRepeat(mid: string) {
      const iid = iidForMid(mid);
      const node = posts().find((p) => p.mid === mid || p.uuid === mid);
      if (!node || node.viewerRepeated) return;
      void optimistic(mid, (n) => setReaction(n, "announce", true), () => repeatItem(iid));
    },
    onComment(_parentMid, _body, _name, _avatar) {
      loadPubstream(tag() || undefined);
    },
    onLoadComments: (_mid, _uuid) => Promise.resolve(),
    onDelete(mid: string) {
      const node = posts().find((p) => p.mid === mid || p.uuid === mid);
      // Comments aren't in posts(); delete them by mid.
      return apiDeleteItem(node?.uuid ?? mid).then(() => {
        if (node) exitCard(node.uuid, () => removePost(mid));
      });
    },
  };
}

export default function PubstreamContentWidget() {
  const { t } = useI18n();
  // The tag filter lives in ?tag= so the tags widget can drive it.
  const [searchParams, setSearchParams] = useSearchParams();
  const tag = () => String(searchParams.tag ?? "");
  const setTag = (v: string) => setSearchParams({ tag: v || undefined }, { replace: true });
  const [searchOpen, setSearchOpen] = createSignal(false);
  const handlers = usePubstreamHandlers(tag);
  // Ranked orders behind Settings → Features → Advanced Sorting, as on /network.
  // No `unthreaded`: the public stream only carries thread tops.
  const pubOrders = (): SortOrder[] =>
    isFeatureEnabled("spa_advanced_sort")
      ? ["created", "commented", "top", "hot", "discussed", "controversial"]
      : ["created", "commented"];
  const scrollStyle = useScrollStyle();
  let sentinel!: HTMLDivElement;
  let searchInputRef: HTMLInputElement | undefined;

  onSettled(() => {
    if (threads().length === 0) loadPubstream(untrack(tag) || undefined); // one-shot seed
  });

  let tagInitialized = false;
  createEffect(tag, (currentTag) => {
    if (!tagInitialized) { tagInitialized = true; return; }
    loadPubstream(currentTag || undefined);
  });

  // New public posts: right away where the hub runs the live layer, else polled.
  createEffect(tag, (currentTag) => watchPubstream(currentTag || undefined));

  createEffect(() => scrollStyle() === "endless", (endless) => {
    if (!endless || !sentinel) return;
    const observer = new IntersectionObserver(
      (entries) => { if (entries[0].isIntersecting) loadMore(untrack(tag) || undefined); },
      { rootMargin: "200px" },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  });

  function openSearch() {
    setSearchOpen(true);
    setTimeout(() => searchInputRef?.focus(), 0);
  }

  function clearTag() {
    setTag("");
    setSearchOpen(false);
  }

  function onSearchBlur() {
    if (!tag()) setTimeout(() => setSearchOpen(false), 150);
  }

  // On mobile the tag filter is the floating search button instead.
  const mobileActions = useMobileActions();
  usePageSearch(() => ({
    value: tag(),
    placeholder: t("pubstream.filter_by_tag"),
    onSearch: (q) => setTag(q.replace(/^#/, "").trim()),
    onClear: clearTag,
  }));

  return (
    <Show
      when={!disabled()}
      fallback={
        <div class="flex flex-col items-center justify-center py-20 gap-4 text-center">
          <MdFillPublic size={40} class="text-muted" />
          <p class="text-txt font-semibold">{t("pubstream.unavailable")}</p>
          <p class="text-sm text-muted max-w-xs">{t("pubstream.unavailable_desc")}</p>
        </div>
      }
    >
      <div class="hz-wire">
        {/* Single toolbar row */}
        <div class="hz-wire-bar grid grid-cols-2 items-center gap-1 mb-4 max-w-5xl mx-auto">

          {/* Left: title + firehose badge */}
          <div class="flex items-center gap-2 flex-wrap">
            <p class="hz-wire-kicker hidden" aria-hidden="true">{t("pubstream.wire_kicker")}</p>
            <h1 class="hz-module-title hz-wire-title text-xl font-bold shrink-0">{t("pubstream.title")}</h1>
            <Show when={meta()?.firehose}>
              <span class="hz-wire-live text-xs text-muted border border-rim rounded-full px-2 py-0.5">
                {t("pubstream.firehose")}
              </span>
            </Show>
          </div>

          {/* Center: sort + view switcher */}
          <div class="order-3 col-span-2 flex flex-wrap items-center justify-between md:justify-center gap-1">
            <SortSelect
              order={order() ?? (meta()?.ordering as SortOrder) ?? "created"}
              range={range()}
              onChange={(o, r) => changeOrder(o, r, tag() || undefined)}
              available={pubOrders()}
            />
            <ViewSwitcher viewMode={viewMode()} onChange={changeView} />
          </div>

          {/* Right: collapsible tag search */}
          <div class="flex items-center justify-end gap-1">
            <Show when={tag()}>
              <span class="text-xs text-accent font-medium">#{tag()}</span>
            </Show>
            <Show when={!mobileActions()}>
              <Show
                when={searchOpen() || !!tag()}
                fallback={
                  <IconButton label={t("pubstream.filter_by_tag")} variant="outline" onClick={openSearch}>
                    <MdFillSearch size={15} />
                  </IconButton>
                }
              >
                <div class="flex items-center gap-1">
                  <span class="text-muted text-sm shrink-0">#</span>
                  <Input
                    class="w-28"
                    ref={searchInputRef}
                    type="search"
                    value={tag()}
                    onInput={(e) => setTag(e.currentTarget.value.trim())}
                    onKeyDown={(e) => e.key === "Enter" && setSearchOpen(false)}
                    onBlur={onSearchBlur}
                    placeholder={t("pubstream.filter_by_tag")}
                  />
                  <Show when={tag()}>
                    <IconButton label={t("pubstream.clear")} variant="outline" onClick={clearTag}>
                      <MdFillClose size={13} />
                    </IconButton>
                  </Show>
                </div>
              </Show>
            </Show>
          </div>
        </div>

        <Show when={newThreadCount() > 0}>
          <div class="sticky top-2 z-10 flex justify-center">
            <Button onClick={() => flushNewPosts()}>
              ↑ {newThreadCount()} {t("pubstream.new_posts")}
            </Button>
          </div>
        </Show>

        {/* Initial skeleton */}
        <Show
          when={!loading() || threads().length > 0}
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
          <StreamList
            posts={threads()}
            viewMode={viewMode()}
            handlers={handlers}
            appendingCount={
              loading() && threads().length > 0 && viewMode() === "masonry"
                ? 3
                : undefined
            }
          />
        </Show>

        {/* Append skeleton while loading more */}
        <Show
          when={
            loading() && threads().length > 0 && viewMode() !== "masonry"
          }
        >
          <Switch>
            <Match when={viewMode() === "list"}>
              <ListPlaceholder count={3} />
            </Match>
            <Match when={viewMode() === "timeline"}>
              <div class="mt-8">
                <TimelinePlaceholder count={2} />
              </div>
            </Match>
            <Match when={true}>
              <For each={Array(2).fill(0)}>{() => <FeedPlaceholder />}</For>
            </Match>
          </Switch>
        </Show>

        <div ref={sentinel} class="h-1" />

        <Show when={!loading() && hasMore() && threads().length > 0 && scrollStyle() === "load_more"}>
          <div class="flex justify-center mt-6 mb-2">
            <Button variant="ghost" onClick={() => loadMore(tag() || undefined)}>
              {t("pubstream.load_more")}
            </Button>
          </div>
        </Show>

        <Show when={!loading() && !hasMore() && threads().length > 0}>
          <p class="text-center text-xs text-muted mt-6 mb-2">
            {t("pubstream.end_of_stream")}
          </p>
        </Show>
      </div>
    </Show>
  );
}
