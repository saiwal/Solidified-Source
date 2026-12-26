// Gazette's copy of src/shared/stream/feedviews/FeedView.tsx (srcShadow): the
// same cards in the same order, twelve to a page with the page's number
// between them, so index.css ("The front page") can set each page in columns.
// A page has its own grid, because one grid around an endless feed would set
// every page again whenever a picture lands. The page list goes by index and a
// post keeps its page (paginate.ts), so no card is ever rebuilt: open comments
// and a started reply stay.
import { createMemo, For } from "solid-js";
import type { ThreadNode } from "@utsukta/spa-core/lib/thread";
import { rowSpan } from "@utsukta/spa-core/lib/masonry";
import { useI18n } from "@utsukta/spa-core/i18n";
import type { StreamHandlers } from "@/shared/stream/types";
import PostCard from "@/shared/stream/components/PostCard";
import CardShell from "@/shared/stream/CardShell";
import { openPost } from "@/shared/views/modal-host";
import { EmptyState } from "@ui/EmptyState";
import { SkeletonText } from "@ui/Skeleton";
import { paginate } from "./paginate";

/** Type being set, on the sheet the posts will stand on. */
export function FeedPlaceholder() {
  return (
    <div class="hz-feed max-w-3xl mx-auto">
      <div class="hz-post-skeleton">
        <SkeletonText lines={2} size="md" class="hz-gz-setting-head" />
        <SkeletonText lines={7} />
      </div>
    </div>
  );
}

export default function FeedView(props: { posts: ThreadNode[]; handlers: StreamHandlers }) {
  const { t } = useI18n();
  const seen = new Map<string, number>();
  const pages = createMemo(() => paginate(props.posts, seen));
  return (
    <div class="hz-feed max-w-3xl mx-auto">
      <For each={pages()} keyed={false} fallback={<EmptyState>{t("network.all_caught_up")}</EmptyState>}>
        {(page, i) => (
          <>
            {i > 0 && <p class="hz-feed-folio" aria-hidden="true">{i + 1}</p>}
            <div class={i > 0 ? "hz-feed-page" : "hz-feed-page hz-feed-front"}>
              <For each={page()}>
                {(post) => (
                  <div class="min-w-0" ref={rowSpan(0, 4)}>
                    <CardShell uuid={post.uuid}>
                      <PostCard post={post} handlers={props.handlers} onViewContext={() => openPost(post.uuid)} />
                    </CardShell>
                  </div>
                )}
              </For>
            </div>
          </>
        )}
      </For>
    </div>
  );
}
