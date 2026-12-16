// src/modules/channel/widgets/ChannelFeedShell.tsx
import { createSignal, onCleanup, Show, type Component, createEffect, untrack } from "solid-js";
import type { JSX } from "@solidjs/web";
import { useSearchParams, useNavigate } from "@solidjs/router";
import { useI18n } from "@utsukta/spa-core/i18n";
import { useScrollStyle } from "@utsukta/spa-core/store/scroll-style";
import { usePageNick, useViewerRole } from "@utsukta/spa-core/store/site-config";
import {
  loading,
  hasMore,
  loadingMore,
  newPosts,
  posts,
  profileUid,
  canPostWall,
  wallCompose,
  loadChannel,
  loadMore,
  flushNewPosts,
  resetPosts,
} from "../store";
import type { ChannelParams } from "../api";
import {
  SortSelect,
  DEFAULT_RANGE,
  resolveRange,
  rangeToDbegin,
  type SortOrder,
  type SortRange,
} from "@/shared/stream/filters";
import { MdFillSearch, MdFillClose, MdFillCreate } from "solid-icons/md";
import { useAuth, isFeatureEnabled } from "@utsukta/spa-core/store/auth-store";
import { openComposer } from "@/shared/views/modal-host";
import { toast } from "@utsukta/spa-core/store/toast";
import { Button, IconButton } from "@ui/Button";
import { Input } from "@ui/Field";
import { useMobileActions, usePageSearch } from "@/shared/views/layout/PageActions";
import { EmptyState } from "@ui/EmptyState";

// Toolbar/search/pagination/composer chrome shared by `channel.feed` and its
// alternate-layout widgets (newspaper/timeline/scrapbook) — only the post
// list rendering (`body`) differs between them.
export default function ChannelFeedShell(props: {
  body: Component;
  viewSwitcher?: JSX.Element;
  /** Rendered above the toolbar (the newspaper masthead). */
  header?: JSX.Element;
}) {
  const nick = usePageNick();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const { t } = useI18n();
  const scrollStyle = useScrollStyle();

  const str = (key: string): string | undefined => {
    const v = searchParams[key];
    return v ? String(Array.isArray(v) ? v[0] : v) : undefined;
  };

  const currentSearch = () => str("search") ?? "";

  const [searchOpen, setSearchOpen] = createSignal(untrack(() => !!searchParams.search));
  const [searchInput, setSearchInput] = createSignal(untrack(currentSearch));
  const auth = useAuth();
  const viewerRole = useViewerRole();
  // profileUid() (from the loaded-posts stream) is 0 until a post loads, so an
  // empty wall would wrongly read as "visiting someone else" — use the
  // post-independent viewer role instead. Remote and guest-token visitors
  // count too: core lets any observer holding post_wall write here.
  const isVisitor = () => !!auth()?.isLoggedIn && viewerRole() !== "owner";

  // Mounted by ModalHost, not here, so it can be minimized and carried to
  // another page. Its scope doubles as the dedupe key (see openComposer).
  // A visitor posts to the *owner's* wall, as with core's jot — per-wall
  // scope so that draft never leaks into the viewer's own composer.
  const openCompose = () => {
    const wall = isVisitor() ? wallCompose() : null;
    const title = wall
      ? t(wall.isGroup ? "editor.post_to_forum" : "editor.post_to_wall", { name: wall.name })
      : t("editor.new_post");
    openComposer({
      kind: "post",
      scope: wall ? `post:wall:${nick()}` : "post:new",
      fresh: true,
      title,
      props: {
        // wall.uid: an empty wall has no post to read profileUid() from, and a
        // remote visitor has no uid of their own to fall back on server-side.
        profileUid: wall?.uid ?? profileUid(),
        hideAcl: isVisitor(),
        wallOwner: wall ? { ...wall, nick: nick() } : undefined,
        onPosted: () => {
          // A wall-to-wall post to a forum is stored as a DM to the group, so
          // it only reaches the wall once the forum reshares it.
          if (wall?.isGroup) toast.success(t("channel.forum_posted"));
          loadChannel(nick());
        },
      },
    });
  };

  // `query` is passed by callers that just set searchInput: Solid 2 batches
  // the write, so reading the signal back here would still see the old text.
  const submitSearch = (e?: Event, query = searchInput()) => {
    e?.preventDefault();
    const q = query.trim();
    setSearchParams({ search: q || undefined });
    if (!q) setSearchOpen(false);
  };

  const clearSearch = () => {
    setSearchInput("");
    setSearchParams({ search: undefined });
    setSearchOpen(false);
  };
  // On mobile the search is the floating search button instead.
  const mobileActions = useMobileActions();
  usePageSearch(() => ({
    value: currentSearch(),
    placeholder: t("channel.search_placeholder"),
    onSearch: (q) => { setSearchInput(q); submitSearch(undefined, q); },
    onClear: clearSearch,
  }));

  const mid = () => {
    const v = searchParams.mid;
    return v ? (Array.isArray(v) ? v[0] : v) : null;
  };

  // A wall is one person's posts, so the network's discovery-oriented orders
  // don't all carry over: `hot` degenerates to `created` without a firehose to
  // rank against, and `controversial` needs a dislike volume a personal wall
  // rarely sees.
  // The ranked two are behind the viewer's Settings → Features → Network →
  // Advanced Sorting, same as on /network.
  const channelOrders = (): SortOrder[] =>
    isFeatureEnabled("spa_advanced_sort")
      ? ["created", "commented", "top", "discussed", "unthreaded"]
      : ["created", "commented", "unthreaded"];

  const order = () => (str("order") as SortOrder) ?? "created";
  const range = () => str("range") as SortRange | undefined;
  const setOrder = (o: SortOrder, r?: SortRange) =>
    setSearchParams({
      order: o === "created" ? undefined : o,
      // Absent means DEFAULT_RANGE, so only that one is omitted — "all" has
      // to be written out or it can't be selected.
      range: !r || r === DEFAULT_RANGE ? undefined : r,
    });

  createEffect(mid, (uuid) => {
    if (uuid) navigate(`/display/${uuid}`, { replace: true });
  });

  createEffect(() => {
    // `range` is a UI-only param — map it to the window the API understands,
    // but never override a dbegin that's already in the URL.
    const dbegin = str("dbegin") ?? rangeToDbegin(resolveRange(order(), range()));
    const p: ChannelParams = {
      ...(str("order") && { order: order() }),
      ...(str("search") && { search: str("search") }),
      ...(str("tag") && { tag: str("tag") }),
      ...(str("cat") && { cat: str("cat") }),
      ...(str("mid") && { mid: str("mid") }),
      ...(str("dend") && { dend: str("dend") }),
      ...(dbegin && { dbegin }),
    };
    return { nick: nick(), p };
  }, ({ nick, p }) => {
    loadChannel(nick, p);
  });

  onCleanup(() => resetPosts());

  let sentinel!: HTMLDivElement;
  createEffect(() => scrollStyle() === "endless", (endless) => {
    if (!endless || !sentinel) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting) loadMore();
      },
      { rootMargin: "200px" },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  });

  return (
    <>
      {props.header}
      <div class="flex items-center gap-1.5 mb-4">
        <div class="flex-1 min-w-0">
          <SortSelect
            order={order()}
            range={range()}
            onChange={setOrder}
            available={channelOrders()}
            help="channel.sort_order"
          />
        </div>

        <div class="flex items-center justify-end gap-1.5 shrink-0">
          {props.viewSwitcher}
          <Show when={canPostWall() && auth()?.isLoggedIn}>
            <IconButton label={t("channel.compose")} variant="outline" onClick={openCompose}>
              <MdFillCreate size={15} />
            </IconButton>
          </Show>
          <Show when={!mobileActions()}>
            <Show
              when={searchOpen()}
              fallback={
                <IconButton
                  label={t("channel.search")}
                  variant="outline"
                  pressed={!!currentSearch()}
                  onClick={() => { setSearchInput(currentSearch()); setSearchOpen(true); }}
                >
                  <MdFillSearch size={15} />
                </IconButton>
              }
            >
              <form onSubmit={submitSearch} class="flex items-center gap-1">
                <Input
                  class="w-36"
                  type="search"
                  value={searchInput()}
                  onInput={(e) => setSearchInput(e.currentTarget.value)}
                  placeholder={t("channel.search_placeholder")}
                  autofocus
                  onKeyDown={(e) => { if (e.key === "Escape") setSearchOpen(false); }}
                />
                <IconButton label={t("channel.search")} variant="outline" type="submit">
                  <MdFillSearch size={15} />
                </IconButton>
                <IconButton label={t("ui.cancel_btn")} size="sm" onClick={clearSearch}>
                  <MdFillClose size={15} />
                </IconButton>
              </form>
            </Show>
          </Show>
        </div>
      </div>

      <Show when={searchParams.cat || searchParams.tag || searchParams.dbegin || searchParams.search}>
        <div class="flex items-center gap-2 px-3 py-2 rounded-lg bg-accent/10 border border-accent/25 text-sm mb-3">
          <span class="text-muted">{t("channel.filtered_by")}</span>
          <Show when={searchParams.search}>
            <span class="font-medium text-accent">"{currentSearch()}"</span>
          </Show>
          <Show when={searchParams.cat}>
            <span class="font-medium text-accent">{searchParams.cat}</span>
          </Show>
          <Show when={searchParams.tag}>
            <span class="font-medium text-accent">#{searchParams.tag}</span>
          </Show>
          <Show when={searchParams.dbegin}>
            <span class="font-medium text-accent">
              {new Date(String(searchParams.dbegin) + "T00:00:00").toLocaleDateString(undefined, { month: "long", year: "numeric" })}
            </span>
          </Show>
          <button
            type="button"
            onClick={() => setSearchParams({ cat: undefined, tag: undefined, dbegin: undefined, dend: undefined, search: undefined })}
            class="ml-auto text-xs text-muted hover:text-txt transition-colors"
          >
            {t("channel.clear")}
          </button>
        </div>
      </Show>

      <Show when={newPosts().length > 0}>
        <Button class="w-full mb-3" onClick={() => flushNewPosts()}>
          ↑ {newPosts().length} {newPosts().length === 1 ? t("channel.new_post") : t("channel.new_posts")}
        </Button>
      </Show>

      <props.body />

      <Show when={!loading() && hasMore() && !loadingMore() && scrollStyle() === "load_more"}>
        <div class="flex justify-center py-4">
          <Button variant="ghost" onClick={loadMore}>
            {t("channel.load_more")}
          </Button>
        </div>
      </Show>

      <div ref={sentinel} class="h-1" />

      <Show when={!hasMore() && posts().length > 0}>
        <EmptyState size="sm">{t("channel.all_caught_up")}</EmptyState>
      </Show>

    </>
  );
}
