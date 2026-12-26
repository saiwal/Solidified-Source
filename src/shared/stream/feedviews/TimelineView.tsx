// src/shared/stream/feedviews/TimelineView.tsx
import { For, Show, createMemo } from "solid-js";
import type { ThreadNode } from "@utsukta/spa-core/lib/thread";
import { countAllComments, isRootPost } from "@utsukta/spa-core/lib/thread";
import type { StreamHandlers } from "../types";
import { openPost } from "@/shared/views/modal-host";
import { excerptOf, firstImageSrc } from "./postExcerpt";
import { useAuth } from "@utsukta/spa-core/store/auth-store";
import { UnseenBadge } from "../components/UnseenBadge";
import { useI18n } from "@utsukta/spa-core/i18n";
import formatPostDate from "@utsukta/spa-core/lib/date";
import { MdFillPush_pin, MdOutlineFavorite_border } from "solid-icons/md";
import CardShell from "../CardShell";
import { EmptyState } from "@ui/EmptyState";
import { Button } from "@ui/Button";
import { Skeleton, SkeletonText } from "@ui/Skeleton";
import { audienceOf } from "@/shared/stream/components/DmMeta";

type Entry =
  | { kind: "day"; key: string; label: string }
  | { kind: "post"; post: ThreadNode };

// One wrapper object per post, reused across rebuilds: <For> keys by
// reference, so a fresh { kind, post } on every append remounted every card.
const postEntries = new WeakMap<ThreadNode, Entry>();

function buildEntries(posts: ThreadNode[], locale: string): Entry[] {
  const out: Entry[] = [];
  let lastKey = "";
  for (const post of posts) {
    const date = new Date(post.created + "Z");
    const key = date.toDateString();
    if (key !== lastKey) {
      out.push({
        kind: "day",
        key,
        label: date.toLocaleDateString(locale, { weekday: "long", month: "long", day: "numeric" }),
      });
      lastKey = key;
    }
    let entry = postEntries.get(post);
    if (!entry) postEntries.set(post, (entry = { kind: "post", post }));
    out.push(entry);
  }
  return out;
}

function replyCountOf(post: ThreadNode): number {
  return post.children.length > 0 ? Math.max(countAllComments(post.children), post.commentCount ?? 0) : (post.commentCount ?? 0);
}

function TimelineCard(props: { post: ThreadNode; handlers: StreamHandlers; onOpen: () => void }) {
  const p = props.post;
  const image = () => firstImageSrc(p.body);
  const auth = useAuth();
  const canInteract = () => auth()?.isLoggedIn === true;
  const { t, locale } = useI18n();

  return (
    <div
      onClick={props.onOpen}
      data-audience={audienceOf(p)}
      class={["hz-tl-card relative bg-surface border border-rim rounded-2xl p-5 sm:p-6 shadow-sm hover:shadow-lg\n             hover:-translate-y-0.5 transition-all cursor-pointer", { "border-l-4 border-l-accent/50": !isRootPost(p) }]}
      // Flat (unthreaded) reply: same card, with an accent rail down its left edge.
    >
      <Show when={p.pinned}>
        <span
          class="absolute -top-2.5 -right-2.5 flex items-center justify-center w-7 h-7 rounded-full bg-accent text-accent-fg shadow-sm"
          title={t("post.pinned_indicator")}
        >
          <MdFillPush_pin size={14} />
        </span>
      </Show>

      <Show when={image()}>
        {(src) => <img loading="lazy" decoding="async" src={src()} alt="" class="w-full h-48 sm:h-56 object-cover rounded-xl" />}
      </Show>

      <Show when={p.title}>
        <p class={["hz-tl-title text-base font-semibold text-txt leading-snug line-clamp-2", { "mt-3": !!image() }]}>
          {p.title}
        </p>
      </Show>

      <p class="hz-tl-excerpt text-sm text-muted leading-relaxed line-clamp-4 mt-2">{excerptOf(p, 280)}</p>

      <div class="hz-tl-foot flex items-end justify-between gap-3 mt-4 pt-3 border-t border-rim">
        <div class="flex items-center gap-2.5 min-w-0" onClick={(e) => e.stopPropagation()}>
          <Show
            when={p.authorAvatar}
            fallback={
              <div class={`${isRootPost(p) ? "w-8 h-8 text-xs" : "w-5 h-5 text-[0.625rem]"} rounded-full bg-accent-muted text-accent flex items-center justify-center font-bold shrink-0 uppercase`}>
                {p.authorName?.[0] ?? "?"}
              </div>
            }
          >
            <img loading="lazy" decoding="async" src={p.authorAvatar} alt={p.authorName} class={`${isRootPost(p) ? "w-8 h-8" : "w-5 h-5"} rounded-full object-cover shrink-0`} />
          </Show>
          <div class="min-w-0 leading-tight">
            <p class="flex items-center gap-1 text-sm font-semibold text-txt min-w-0">
              <span class="hz-tl-author truncate">{p.authorName}</span>
              <UnseenBadge post={p} size={14} />
            </p>
            <p
              class="hz-tl-date text-[0.6875rem] text-muted"
              title={new Date(p.created + "Z").toLocaleString(locale())}
            >
              {formatPostDate(p.created, locale())}
            </p>
          </div>
        </div>

        <div class="flex items-center gap-4 shrink-0" onClick={(e) => e.stopPropagation()}>
          <Show when={canInteract()}>
            <Button
              variant="ghost"
              size="sm"
              pressed={p.viewerLiked}
              aria-label={t("post.like")}
              onClick={() => props.handlers.onLike(p.mid)}
            >
              <MdOutlineFavorite_border class="w-4 h-4" />
              {p.likeCount || ""}
            </Button>
          </Show>
          <Show when={replyCountOf(p) > 0}>
            <span class="text-sm text-muted">
              {replyCountOf(p)} {replyCountOf(p) === 1 ? t("ui.reply") : t("ui.replies")}
            </span>
          </Show>
        </div>
      </div>
    </div>
  );
}

function TimelineCardPlaceholder() {
  return (
    <div class="hz-tl-card relative bg-surface border border-rim rounded-2xl p-5 sm:p-6 shadow-sm" aria-hidden="true">
      <SkeletonText lines={2} class="hz-tl-excerpt mt-2" />
      <div class="hz-tl-foot flex items-end justify-between gap-3 mt-4 pt-3 border-t border-rim">
        <div class="flex items-center gap-2.5 min-w-0">
          <Skeleton rounded="full" class="w-8 h-8" />
          <div class="min-w-0">
            <div class="hz-tl-author flex items-center h-5"><Skeleton class="h-3 w-24 max-w-full" /></div>
            <div class="hz-tl-date flex items-center h-3.5"><Skeleton class="h-2.5 w-16" /></div>
          </div>
        </div>
        <Skeleton class="h-3 w-6" />
      </div>
    </div>
  );
}

function TimelineCardPlaceholders(props: { count: number }) {
  return (
    <For each={Array(props.count).fill(0)}>
      {() => (
        <div class="relative">
          <div class="hz-tl-dot absolute left-4 sm:left-6 top-7 w-3 h-3 -translate-x-1/2 rounded-full bg-accent-muted ring-4 ring-base z-10" />
          <div class="ml-9 sm:ml-14">
            <TimelineCardPlaceholder />
          </div>
        </div>
      )}
    </For>
  );
}

export function TimelinePlaceholder(props: { count?: number }) {
  return (
    <div class="hz-timeline max-w-3xl mx-auto">
      <div class="relative">
        <div
          class="hz-tl-rail absolute left-4 sm:left-6 top-1 bottom-1 w-1 -translate-x-1/2 rounded-full bg-rim"
          aria-hidden="true"
        />
        <div class="space-y-8">
          <div class="hz-tl-day relative flex items-center gap-3 pl-0">
            <span class="hz-tl-day-label relative z-10 ml-1 sm:ml-3 px-3 py-1 rounded-full bg-elevated text-xs"><Skeleton class="h-4 w-32" /></span>
          </div>
          <TimelineCardPlaceholders count={props.count ?? 4} />
        </div>
      </div>
    </div>
  );
}

export default function TimelineView(props: { posts: ThreadNode[]; handlers: StreamHandlers; appendingCount?: number }) {
  const { t, locale } = useI18n();
  const entries = createMemo(() => buildEntries(props.posts, locale()));

  return (
    // hz-timeline / hz-tl-*: hooks for overlay themes (gazette's chronicle).
    <div class="hz-timeline max-w-3xl mx-auto">
      <Show when={entries().length > 0} fallback={<EmptyState>{t("network.all_caught_up")}</EmptyState>}>
        <div class="relative">
          {/* the continuous rail — a single line behind every day marker and card */}
          <div
            class="hz-tl-rail absolute left-4 sm:left-6 top-1 bottom-1 w-1 -translate-x-1/2 rounded-full bg-rim"
            aria-hidden="true"
          />
          <div class="space-y-8">
            <For each={entries()}>
              {(entry) =>
                entry.kind === "day" ? (
                  <div class="hz-tl-day relative flex items-center gap-3 pl-0">
                    <span class="hz-tl-day-label relative z-10 ml-1 sm:ml-3 px-3 py-1 rounded-full bg-accent text-accent-fg text-xs font-bold tracking-wide shadow-sm">
                      {entry.label}
                    </span>
                  </div>
                ) : (
                  <CardShell uuid={entry.post.uuid} class="relative">
                    <div class="hz-tl-dot absolute left-4 sm:left-6 top-7 w-3 h-3 -translate-x-1/2 rounded-full bg-accent ring-4 ring-base z-10" />
                    <div class="ml-9 sm:ml-14">
                      <TimelineCard post={entry.post} handlers={props.handlers} onOpen={() => openPost(entry.post.uuid)} />
                    </div>
                  </CardShell>
                )
              }
            </For>
            <TimelineCardPlaceholders count={props.appendingCount ?? 0} />
          </div>
        </div>
      </Show>

    </div>
  );
}
