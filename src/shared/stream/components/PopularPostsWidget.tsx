// src/shared/stream/components/PopularPostsWidget.tsx
//
// API: GET /spa/stream-widgets/popular?channel_nick=<nick>&type=<articles|posts>&limit=5
// Response:
// {
//   data: {
//     popular: {
//       uuid: string; title: string; body: string;
//       authorName: string; authorAvatar: string;
//       created: string; commentCount: number;
//     }[]
//   }
// }

import { apiError } from "@utsukta/spa-core/lib/fetch";
import { For, Show, type Component } from "solid-js";
import { createAsyncResource } from "@utsukta/spa-core/lib/createAsyncResource";
import AsyncBoundary from "@/shared/views/AsyncBoundary";
import { useI18n } from "@utsukta/spa-core/i18n";
import { utcDate } from "@utsukta/spa-core/lib/date";
import DOMPurify from "dompurify";
import { bbcodeDisplay } from "@utsukta/spa-core/lib/renderBody";
import { MdOutlineChat_bubble_outline } from "solid-icons/md";
import { openPost } from "@/shared/views/modal-host";
import { WidgetShell } from "@ui/WidgetShell";
import { ListRow } from "@ui/ListRow";
import { Skeleton } from "@ui/Skeleton";
import ListTime from "@/shared/views/ListTime";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface PopularPost {
  uuid: string;
  title: string;
  body: string;
  authorName: string;
  authorAvatar: string;
  created: string;
  commentCount: number;
}

// ---------------------------------------------------------------------------
// Fetch
// ---------------------------------------------------------------------------

async function fetchPopular(params: {
  channelNick?: string;
  type?: "articles" | "cards" | "posts";
  limit: number;
}): Promise<PopularPost[]> {
  const url = new URL("/spa/stream-widgets/popular", window.location.origin);
  if (params.channelNick) url.searchParams.set("channel_nick", params.channelNick);
  if (params.type) url.searchParams.set("type", params.type);
  url.searchParams.set("limit", String(params.limit));
  const res = await fetch(url.toString());
  if (!res.ok) throw await apiError(res);
  const json = await res.json();
  const data = json.data ?? json;
  return data.popular ?? [];
}

// ---------------------------------------------------------------------------
// Skeleton
// ---------------------------------------------------------------------------

const LIST = "divide-y divide-rim [--row-px:var(--ws-px)]";

function PopularSkeleton(props: { count: number }) {
  return (
    <ul class={LIST} aria-hidden="true">
      <For each={Array.from({ length: props.count })}>
        {() => (
          <li>
            <ListRow
              leading={<Skeleton rounded="full" tone="overlay" class="w-5 h-5" />}
              title={<Skeleton tone="overlay" class="h-3.5 w-4/5" />}
              subtitle={<Skeleton tone="overlay" class="h-3 w-1/3" />}
            />
          </li>
        )}
      </For>
    </ul>
  );
}

// ---------------------------------------------------------------------------
// Row
// ---------------------------------------------------------------------------

function PopularPostRow(props: {
  post: PopularPost;
  rank: number;
  /** Set for articles/cards: the row opens the app page, not the post modal */
  appPath?: string;
}) {
  const { t } = useI18n();

  const snippet = () => {
    const div = document.createElement("div");
    div.innerHTML = DOMPurify.sanitize(bbcodeDisplay(props.post.body));
    return (div.textContent ?? "").trim().slice(0, 90);
  };
  const comments = () => `${props.post.commentCount} ${t(props.post.commentCount === 1 ? "ui.comment_singular" : "ui.comment_plural")}`;

  return (
    <li>
      <ListRow
        leading={
          <span
            class={["hz-rank w-5 h-5 rounded-full flex items-center justify-center text-[0.625rem] font-bold", {
              "bg-accent text-accent-fg": props.rank === 1,
              "bg-elevated text-muted": props.rank !== 1,
            }]}
          >
            {props.rank}
          </span>
        }
        title={<span class="line-clamp-2 font-medium">{props.post.title || snippet() || t("widgets.untitled")}</span>}
        subtitle={
          <span class="flex items-center gap-2">
            <span class="min-w-0 flex-1 truncate">{props.post.authorName}</span>
            <Show when={props.post.commentCount > 0}>
              <span class="shrink-0 flex items-center gap-1 tabular-nums" title={comments()}>
                <MdOutlineChat_bubble_outline class="w-3 h-3" aria-hidden="true" />
                <span aria-hidden="true">{props.post.commentCount}</span>
                <span class="sr-only">{comments()}</span>
              </span>
            </Show>
          </span>
        }
        time={<ListTime when={utcDate(props.post.created)} />}
        // App views canonicalise a uuid to the slug themselves.
        href={props.appPath && `${props.appPath}/${props.post.uuid}`}
        onClick={props.appPath ? undefined : () => openPost(props.post.uuid)}
      />
    </li>
  );
}

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------

export interface PopularPostsWidgetProps {
  channelNick?: string;
  type?: "articles" | "cards" | "posts";
  /** Pre-fetched data — skips the internal fetch when provided */
  data?: PopularPost[];
  /** How many posts to show. Default: 5 */
  limit?: number;
  /** Header text. Default: "Popular Posts" */
  title?: string;
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

const PopularPostsWidget: Component<PopularPostsWidgetProps> = (props) => {
  const { t } = useI18n();
  const limit = () => props.limit ?? 5;

  const [remote] = createAsyncResource(
    "stream-popular",
    () =>
      props.data
        ? null
        : {
            channelNick: props.channelNick,
            type: props.type,
            limit: limit(),
          },
    (p) => (p ? fetchPopular(p) : Promise.resolve([])),
  );

  const appPath = () =>
    (props.type === "articles" || props.type === "cards") && props.channelNick
      ? `/${props.type}/${props.channelNick}`
      : undefined;

  const posts = (): PopularPost[] =>
    (props.data ?? remote() ?? []).slice(0, limit());

  return (
    <WidgetShell title={
        props.title ??
        t(props.type === "articles" ? "widgets.popular_articles"
          : props.type === "cards" ? "widgets.popular_cards"
          : "widgets.popular_posts")
      }>

      {/* Loading */}

      {/* Content */}
      <AsyncBoundary fallback={<PopularSkeleton count={limit()} />}>
        <Show
          when={posts().length > 0}
          fallback={
            <p class="px-(--ws-px) py-3 text-xs text-muted">
              {t("widgets.no_popular")}
            </p>
          }
        >
          <ul class={LIST}>
            <For each={posts()}>
              {(post, idx) => (
                <PopularPostRow
                  post={post}
                  rank={idx() + 1}
                  appPath={appPath()}
                />
              )}
            </For>
          </ul>
        </Show>
      </AsyncBoundary>
    </WidgetShell>
  );
};

export default PopularPostsWidget;
