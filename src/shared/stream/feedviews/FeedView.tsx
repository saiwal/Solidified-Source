// src/shared/stream/feedviews/FeedView.tsx
import { For } from "solid-js";
import type { ThreadNode } from "@utsukta/spa-core/lib/thread";
import type { StreamHandlers } from "../types";
import PostCard from "../components/PostCard";
import PostSkeleton from "../components/PostSkeleton";
import { openPost } from "@/shared/views/modal-host";
import { useI18n } from "@utsukta/spa-core/i18n";
import CardShell from "../CardShell";
import { EmptyState } from "@ui/EmptyState";

export function FeedPlaceholder(props: { count?: number }) {
  return (
    <div class="hz-feed max-w-3xl mx-auto">
      <For each={Array(props.count ?? 1).fill(0)}>{() => <PostSkeleton />}</For>
    </div>
  );
}

export default function FeedView(props: { posts: ThreadNode[]; handlers: StreamHandlers; appendingCount?: number }) {
  const { t } = useI18n();
  return (
    <div class="hz-feed max-w-3xl mx-auto">
      <For
        each={props.posts}
        fallback={<EmptyState>{t("network.all_caught_up")}</EmptyState>}
      >
        {(post) => (
          <CardShell uuid={post.uuid}>
            <PostCard
              post={post}
              handlers={props.handlers}
              onViewContext={() => openPost(post.uuid)}
            />
          </CardShell>
        )}
      </For>
      <For each={Array(props.appendingCount ?? 0).fill(0)}>{() => <PostSkeleton />}</For>
    </div>
  );
}
