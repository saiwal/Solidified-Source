// src/shared/stream/feedviews/MasonryView.tsx
import { For, Show, createSignal, createMemo, onSettled, untrack } from "solid-js";
import { rowSpan, splitIntoColumns, useColumnCount as useMasonryColumnCount } from "@utsukta/spa-core/lib/masonry";
import type { ThreadNode } from "@utsukta/spa-core/lib/thread";
import { countAllComments, isRootPost } from "@utsukta/spa-core/lib/thread";
import type { StreamHandlers } from "../types";
import { openPost } from "@/shared/views/modal-host";
import CardShell from "../CardShell";
import { opensWithMedia } from "@/shared/lib/prose";
import formatPostDate from "@utsukta/spa-core/lib/date";
import { UnseenBadge } from "../components/UnseenBadge";
import { useI18n } from "@utsukta/spa-core/i18n";
import DOMPurify from "dompurify";
import EventCard from "@/shared/stream/components/EventCard";
import { parseEventData } from "@utsukta/spa-core/lib/activity.mapper";
import { markItemSeen, badgeOwner } from "@utsukta/spa-core/lib/markSeen";
import { MdFillPush_pin, MdOutlineCheck, MdOutlineExpand_less, MdOutlineExpand_more, MdOutlineFavorite_border, MdOutlineRefresh, MdOutlineReply, MdOutlineSchedule, MdOutlineTimer } from "solid-icons/md";
import { useAuth } from "@utsukta/spa-core/store/auth-store";
import { createConfirmTap } from "@/shared/stream/components/ActionBtn";
import { audienceOf, isDirectMessage as isDM, DmBadge, DmRecipients } from "@/shared/stream/components/DmMeta";
import { EmptyState } from "@ui/EmptyState";
import { usePlyr } from "@utsukta/spa-core/lib/usePlyr";
import { Button } from "@ui/Button";
function useColumnCount(el: () => HTMLElement | undefined): () => number {
  return useMasonryColumnCount(el, 16, 3);
}

const COLLAPSED_MAX_PX = 200;

function MasonryCard(props: {
  post: ThreadNode;
  handlers: StreamHandlers;
  onOpenModal: () => void;
}) {
  // A store node: its fields stay reactive; the card is keyed per post.
  const p = untrack(() => props.post);
  const auth = useAuth();
  const canInteract = () => auth()?.isLoggedIn === true;
  const [repeatArmed, confirmRepeat] = createConfirmTap();
  const onRepeat = () => {
    const fire = () => props.handlers.onRepeat(p.mid);
    if (p.viewerRepeated) fire(); else confirmRepeat(fire);
  };
  const replyCount = () =>
    p.children.length > 0
      ? Math.max(countAllComments(p.children), p.commentCount ?? 0)
      : (p.commentCount ?? 0);
  const [expanded, setExpanded] = createSignal(false);
  let cardRef!: HTMLDivElement;
  const [bodyRef, setBodyRef] = createSignal<HTMLDivElement>();
  usePlyr(bodyRef, () => p.body);
  const [overflows, setOverflows] = createSignal(false);
  // A player's controls sit at its bottom edge, the first thing a height cap cuts.
  const capped = () => !/<(video|audio)\b/i.test(p.body);
  const { locale, t } = useI18n();
  const eventData = () =>
    p.eventData ??
    (p.body.includes("[event-summary]") ? parseEventData(p.body) : undefined);

  const checkOverflow = () => {
    const el = untrack(bodyRef);
    if (!el || !untrack(capped)) return;
    const prev = el.style.maxHeight;
    el.style.maxHeight = "none";
    const natural = el.scrollHeight;
    el.style.maxHeight = prev;
    setOverflows(natural > COLLAPSED_MAX_PX);
  };

  onSettled(() => {
    const cleanups: (() => void)[] = [];
    checkOverflow();
    const imgs = untrack(bodyRef)?.querySelectorAll("img");
    imgs?.forEach((img) => {
      if (!img.complete)
        img.addEventListener("load", checkOverflow, { once: true });
    });

    if (p.uuid && p.flags.includes("unseen")) {
      const observer = new IntersectionObserver(
        (entries) => {
          if (entries[0].isIntersecting) {
            observer.disconnect();
            markItemSeen(p.uuid, badgeOwner(p));
          }
        },
        { threshold: 0.5 },
      );
      observer.observe(cardRef);
      cleanups.push(() => observer.disconnect());
    }
    return () => cleanups.forEach((f) => f());
  });
  const isExpired = () => props.post.flags.includes("expired");
  // Expiry set and still in the future — the post will self-destruct.
  const isExpiring = () =>
    !isExpired() &&
    !!props.post.expires &&
    new Date(props.post.expires + "Z").getTime() > Date.now();
  const expiresTitle = () =>
    `${t("post.expires")}: ${new Date(props.post.expires! + "Z").toLocaleString(locale())}`;
  // Delayed publish — created holds the future publish time until the cron fires.
  const isScheduled = () => props.post.flags.includes("scheduled");
  const scheduledTitle = () =>
    `${t("post.scheduled_title")}: ${new Date(props.post.created + "Z").toLocaleString(locale())}`;
  const isDirectMessage = () => isDM(props.post);
  const isPinned = () => props.post.pinned ?? false;
  // A non-root item can only reach the top-level posts array in a flat
  // (nouveau/unthreaded) listing — real comments are nested as .children elsewhere.
  const isFlatReply = () => !isRootPost(p);

  return (
    <>
      <div
        ref={cardRef}
        data-audience={audienceOf(p)}
        onClick={(e) => {
          // Player controls live inside the tile — don't open the post on them.
          if (!(e.target as Element).closest(".plyr")) props.onOpenModal();
        }}
        class={["hz-post-tile relative mb-3 bg-surface border border-rim rounded-xl p-4 shadow-sm hover:shadow-md transition-shadow cursor-pointer", { "border-l-4 border-l-accent/50": isFlatReply() }]}
      >
        <div class="absolute top-2.5 right-2.5 z-10 flex items-center gap-1">
          <Show when={isPinned()}>
            <span
              class="flex items-center justify-center w-5 h-5 rounded-full bg-accent text-accent-fg leading-none"
              title={t("post.pinned_indicator")}
            >
              <MdFillPush_pin size={11} />
            </span>
          </Show>
          <Show when={isFlatReply()}>
            <span
              class="flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[0.625rem] font-bold bg-accent-muted/40 text-muted leading-none"
              title={t("post.reply_indicator")}
            >
              <MdOutlineReply size={11} />
              <span>{t("post.reply_badge")}</span>
            </span>
          </Show>
          <UnseenBadge post={p} size={14} />
        </div>{" "}
        {/* Author */}
        <div class="hz-tile-head flex items-center gap-2 mb-3">
          <Show
            when={p.authorAvatar}
            fallback={
              <div class={`${isFlatReply() ? "w-5 h-5 text-[0.625rem]" : "w-7 h-7 text-xs"} rounded-full bg-gradient-to-br from-accent to-accent-txt flex items-center justify-center text-accent-fg font-bold shrink-0`}>
                {p.authorName?.[0]?.toUpperCase() ?? "?"}
              </div>
            }
          >
            <img loading="lazy" decoding="async"
              src={p.authorAvatar}
              alt={p.authorName}
              class={`${isFlatReply() ? "w-5 h-5" : "w-7 h-7"} rounded-full object-cover shrink-0`}
            />
          </Show>
          <div class="min-w-0">
            <div class="flex items-center gap-1.5 flex-wrap">
              <p class="hz-tile-author text-xs font-semibold text-txt truncate">
                {p.authorName}
              </p>
              <Show when={p.via}>
                <div class="hz-post-via flex items-center gap-1 min-w-0">
                  <MdOutlineRefresh class="w-2.5 h-2.5 text-muted shrink-0" />
                  <span class="text-xs text-muted">{t("post.via")}</span>
                  <a
                    href={p.via!.url}
                    class="text-xs text-muted hover:underline font-medium truncate"
                  >
                    {p.via!.name}
                  </a>
                </div>
              </Show>
            </div>
            <p
              class="hz-tile-date text-xs text-muted"
              title={new Date(p.created + "Z").toLocaleString(locale())}
            >
              {formatPostDate(p.created, locale())}
            </p>
            <DmRecipients
              recipients={isDirectMessage() ? p.recipients : undefined}
              class="text-[0.6875rem] text-muted truncate"
            />
          </div>
          <div class="ml-auto flex items-center gap-2 shrink-0">
            <Show when={isExpired()}>
              <span
                class="px-1.5 py-0.5 rounded-full text-[0.625rem] font-bold bg-muted/30 text-muted leading-none"
                title={t("post.expired_title")}
              >
                {t("post.expired_badge")}
              </span>
            </Show>
            <Show when={isExpiring()}>
              <span
                class="flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[0.625rem] font-bold bg-warning/15 text-warning-txt leading-none"
                title={expiresTitle()}
              >
                <MdOutlineTimer size={11} />
                <span>{formatPostDate(props.post.expires!, locale())}</span>
              </span>
            </Show>
            <Show when={isScheduled()}>
              <span
                class="flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[0.625rem] font-bold bg-sky-500/15 text-sky-600 dark:text-sky-400 leading-none"
                title={scheduledTitle()}
              >
                <MdOutlineSchedule size={11} />
                <span>
                  {t("post.scheduled_badge")} ·{" "}
                  {formatPostDate(props.post.created, locale())}
                </span>
              </span>
            </Show>
            <Show when={isDirectMessage()}>
              <DmBadge size="md" />
            </Show>
          </div>
        </div>
        <Show when={p.title}>
          <p
            class="hz-tile-title text-sm font-semibold text-txt mb-2 leading-snug"
            innerHTML={DOMPurify.sanitize(p.title!)}
          />
        </Show>
        {/* Event card */}
        <Show when={eventData()}>
          {(ev) => <EventCard post={p} event={ev()} />}
        </Show>
        {/* Body with height cap — hidden for pure event posts */}
        <Show when={!eventData()}>
          <div class="relative">
            <div
              class="overflow-hidden transition-[max-height] duration-300 ease-in-out"
              style={{
                "max-height": !capped() ? "none" : expanded() ? "2000px" : `${COLLAPSED_MAX_PX}px`,
              }}
            >
              <div
                ref={setBodyRef}
                class="post-body text-sm text-txt leading-relaxed wrap-anywhere
                     [&>p]:my-0.5 [&_img:not(.share-avatar)]:w-full [&_img:not(.share-avatar)]:rounded-lg [&_img:not(.share-avatar)]:mt-2 [&_img:not(.share-avatar)]:mb-1
                     [&>blockquote]:border-l-2 [&>blockquote]:border-accent [&>blockquote]:pl-2 [&>blockquote]:text-accent"
                data-lead={opensWithMedia(p.body) ? "" : undefined}
                innerHTML={p.body}
              />
            </div>
            <Show when={overflows() && !expanded()}>
              <div
                class="absolute bottom-0 left-0 right-0 h-16 bg-gradient-to-t from-surface to-transparent flex items-end justify-center pb-1"
                onClick={(e) => {
                  e.stopPropagation();
                  setExpanded(true);
                }}
              >
                <button
                  class="flex items-center gap-1 text-xs text-accent hover:text-accent-txt
                             bg-overlay/90 px-2 py-0.5 rounded-lg border border-accent/50 transition-colors"
                >
                  <MdOutlineExpand_more class="w-3 h-3" />
                  {t("ui.show_more")}
                </button>
              </div>
            </Show>
          </div>

          <Show when={overflows() && expanded()}>
            <button
              class="flex items-center justify-center gap-1 text-xs text-accent hover:text-accent-txt mt-1 w-full transition-colors"
              onClick={(e) => {
                e.stopPropagation();
                setExpanded(false);
              }}
            >
              <MdOutlineExpand_less class="w-3 h-3" />
              {t("ui.show_less")}
            </button>
          </Show>
        </Show>
        {/* end !eventData */}
        {/* Actions */}
        <div
          class="hz-tile-actions flex items-center gap-1 mt-3 pt-3 border-t border-rim"
          onClick={(e) => e.stopPropagation()}
        >
          <Show when={canInteract()}>
            <Button
              variant="ghost"
              size="sm"
              pressed={p.viewerLiked}
              onClick={() => props.handlers.onLike(p.mid)}
              aria-label={t("post.like")}
            >
              <MdOutlineFavorite_border class="w-3.5 h-3.5" />
              {p.likeCount || ""}
            </Button>
          </Show>

          <Show when={!p.flags?.includes("private") && canInteract()}>
            <Button
              variant="ghost"
              size="sm"
              pressed={p.viewerRepeated || repeatArmed()}
              data-armed={repeatArmed() ? "" : undefined}
              onClick={onRepeat}
              title={repeatArmed() ? t("post.repeat_confirm") : t("post.repeat")}
              aria-label={t("post.repeat")}
            >
              <Show when={repeatArmed()} fallback={<MdOutlineRefresh class="w-3.5 h-3.5" />}><MdOutlineCheck class="w-3.5 h-3.5" /></Show>
              {p.repeatCount || ""}
            </Button>
          </Show>

          <Show when={replyCount() > 0}>
            <span class="ml-auto text-xs text-muted">
              {replyCount()}{" "}
              {replyCount() === 1 ? t("ui.reply") : t("ui.replies")}
            </span>
          </Show>
        </div>
      </div>
    </>
  );
}

const SKELETON_HEIGHTS = [
  "h-24",
  "h-36",
  "h-20",
  "h-32",
  "h-28",
  "h-16",
  "h-40",
  "h-24",
  "h-20",
  "h-32",
  "h-28",
  "h-36",
];

function SkeletonMasonryCard(props: { index: number }) {
  return (
    <div class="hz-post-skeleton mb-3 bg-surface border border-rim rounded-xl p-4 shadow-sm animate-pulse">
      <div class="flex items-center gap-2 mb-3">
        <div class="w-7 h-7 rounded-full bg-accent-muted shrink-0" />
        <div class="flex flex-col gap-1.5 min-w-0">
          <div class="h-2.5 bg-accent-muted rounded w-24" />
          <div class="h-2 bg-accent-muted rounded w-16" />
        </div>
      </div>
      <div
        class={`${SKELETON_HEIGHTS[props.index % SKELETON_HEIGHTS.length]} bg-accent-muted rounded-lg`}
      />
      <div class="flex items-center gap-1 mt-3 pt-3 border-t border-rim">
        <div class="h-2.5 bg-accent-muted rounded w-6" />
        <div class="h-2.5 bg-accent-muted rounded w-6" />
      </div>
    </div>
  );
}

type MasonryItem =
  | { kind: "post"; post: ThreadNode }
  | { kind: "skeleton"; index: number };

// One wrapper per post, reused across rebuilds — <For> keys by reference, so
// a fresh wrapper on every append remounted every card in the grid.
const postItems = new WeakMap<ThreadNode, MasonryItem>();
function postItem(post: ThreadNode): MasonryItem {
  let item = postItems.get(post);
  if (!item) postItems.set(post, (item = { kind: "post", post }));
  return item;
}

export default function MasonryView(props: {
  posts: ThreadNode[];
  handlers: StreamHandlers;
  // Number of trailing pagination-skeleton cards to weave into the same
  // column split as the real posts, so they continue the existing columns
  // instead of appearing as a second, disjointed grid below.
  appendingCount?: number;
}) {
  const { t } = useI18n();
  const [gridEl, setGridEl] = createSignal<HTMLDivElement>();
  const colCount = useColumnCount(gridEl);
  const items = createMemo<MasonryItem[]>(() => [
    ...props.posts.map(postItem),
    ...Array.from(
      { length: props.appendingCount ?? 0 },
      (_, index): MasonryItem => ({ kind: "skeleton", index }),
    ),
  ]);

  // Packed like the widget grid (.slot-grid-packed): thin rows, each card
  // spans its measured height (rowSpan → --rows), and `dense` drops every
  // card into the topmost free gap — i.e. the shortest column. A plain
  // round-robin split ignored heights, so one tall post left its column far
  // longer than its neighbours. Cards keep their own mb-3 as the row gap
  // (a grid item is its own BFC, so the margin counts in the measured height).
  // 4px rows: Firefox stops at 10,000 grid lines, and cards past them overlap.
  return (
    <Show
      when={items().length > 0}
      fallback={<EmptyState>{t("network.all_caught_up")}</EmptyState>}
    >
      <div
        // hz-masonry / hz-tile-*: hooks for overlay themes (gazette's column briefs).
        class="hz-masonry grid auto-rows-[4px] grid-flow-row-dense gap-x-3 items-start"
        style={{ "grid-template-columns": `repeat(${colCount()}, minmax(0, 1fr))` }}
        ref={setGridEl}
      >
        <For each={items()}>
          {(item) => (
            <div class="min-w-0 [grid-row:span_var(--rows,1)]" ref={rowSpan(0, 4)}>
              <Show
                when={item.kind === "post" ? item.post : null}
                fallback={
                  <SkeletonMasonryCard
                    index={item.kind === "skeleton" ? item.index : 0}
                  />
                }
              >
                {(post) => (
                  <CardShell uuid={post().uuid}>
                    <MasonryCard
                      post={post()}
                      handlers={props.handlers}
                      onOpenModal={() => openPost(post().uuid)}
                    />
                  </CardShell>
                )}
              </Show>
            </div>
          )}
        </For>
      </div>
    </Show>
  );
}

export function MasonryPlaceholder(props: { count?: number }) {
  const [gridEl, setGridEl] = createSignal<HTMLDivElement>();
  const colCount = useColumnCount(gridEl);
  const placeholders = createMemo(() =>
    Array(props.count ?? 12)
      .fill(0)
      .map((_, i) => ({ i })),
  );
  const columns = createMemo(() =>
    splitIntoColumns(placeholders(), colCount()),
  );

  return (
    <div class="flex gap-3 items-start" ref={setGridEl}>
      <For each={columns()}>
        {(col) => (
          <div class="flex-1 flex flex-col">
            <For each={col}>
              {({ i }) => <SkeletonMasonryCard index={i} />}
            </For>
          </div>
        )}
      </For>
    </div>
  );
}
