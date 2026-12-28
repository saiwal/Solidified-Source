// src/shared/stream/feedviews/ListView.tsx
import { zrl } from "@utsukta/spa-core/lib/zid";
import { isolate } from "@utsukta/spa-core/lib/isolate";
import { For, Show, createSignal, lazy, onSettled } from "solid-js";
import type { ThreadNode } from "@utsukta/spa-core/lib/thread";
import { countAllComments, flattenThread, isRootPost } from "@utsukta/spa-core/lib/thread";
import { useThreadMode } from "@utsukta/spa-core/store/thread-mode";
import { REACTION_VERBS } from "@/shared/stream/store/actions-store";
import { useCommentOrder } from "@utsukta/spa-core/store/comment-order";
import type { StreamHandlers } from "../types";
import formatPostDate from "@utsukta/spa-core/lib/date";
import { UnseenBadge } from "../components/UnseenBadge";
import { useI18n } from "@utsukta/spa-core/i18n";
import DOMPurify from "dompurify";
import { handleNsfwToggleClick } from "@utsukta/spa-core/lib/nsfw";
import { markItemSeen, markItemOpened, wasOpened, badgeOwner } from "@utsukta/spa-core/lib/markSeen";
import { useAuth } from "@utsukta/spa-core/store/auth-store";
import { createConfirmTap } from "@/shared/stream/components/ActionBtn";
import { useListBehavior } from "@utsukta/spa-core/store/list-behavior";
import { MdFillKeyboard_arrow_down, MdFillPush_pin, MdOutlineChat_bubble_outline, MdOutlineExpand_more, MdOutlineCheck, MdOutlineOpen_in_new, MdOutlineRefresh, MdOutlineReply, MdOutlineSchedule, MdOutlineTimer } from "solid-icons/md";
import { audienceOf, isDirectMessage as isDM, DmBadge, DmRecipients } from "@/shared/stream/components/DmMeta";

import { openPost } from "@/shared/views/modal-host";
import { stopBubble } from "@utsukta/spa-core/lib/stop-bubble";
import CardShell from "../CardShell";
import { excerptOf } from "./postExcerpt";
import { Button, IconButton } from "@ui/Button";
import { Card } from "@ui/Card";
import { Skeleton } from "@ui/Skeleton";
import { Avatar } from "@ui/Avatar";
import { usePlyr } from "@utsukta/spa-core/lib/usePlyr";

const CommentComposer = isolate(lazy(
  () => import("@/shared/editor/composers/CommentComposer"),
));

// ── helpers ───────────────────────────────────────────────────────────────────

function getParticipants(thread: ThreadNode) {
  return [
    ...new Set(
      flattenThread(thread)
        .map((n) => n.authorName)
        .filter(Boolean),
    ),
  ];
}

// ── vote gutter (shared by both row modes) ────────────────────────────────────

function VoteGutter(props: { post: ThreadNode; handlers: StreamHandlers }) {
  const p = props.post;
  const { t } = useI18n();
  const auth = useAuth();
  const canInteract = () => auth()?.isLoggedIn === true;
  const score = () => (p.likeCount ?? 0) - (p.dislikeCount ?? 0);

  return (
    <div
      class="hz-list-votes flex flex-col items-center justify-center gap-0.5 w-10 shrink-0
             bg-surface/60 border-r border-rim px-1 py-2 self-stretch"
      onClick={(e) => e.stopPropagation()}
    >
      <Show when={canInteract()}>
        <IconButton
          label={t("post.like")}
          size="sm"
          pressed={p.viewerLiked}
          onClick={() => props.handlers.onLike(p.mid)}
        >
          <svg
            class="w-3.5 h-3.5"
            viewBox="0 0 24 24"
            fill={p.viewerLiked ? "currentColor" : "none"}
            stroke="currentColor"
            stroke-width="2.5"
            stroke-linecap="round"
            stroke-linejoin="round"
          >
            <path d="M18 15l-6-6-6 6" />
          </svg>
        </IconButton>
      </Show>

      <span
        class={["hz-list-score text-[0.6875rem] font-bold tabular-nums leading-none", {
          "text-accent": score() > 0,
          "text-muted": score() === 0,
          "text-subtle": score() < 0,
        }]}
      >
        {score()}
      </span>

      <Show when={canInteract()}>
        <IconButton
          label={t("post.dislike")}
          size="sm"
          pressed={p.viewerDisliked}
          onClick={() => props.handlers.onDislike(p.mid)}
        >
          <MdOutlineExpand_more class="w-3.5 h-3.5" />
        </IconButton>
      </Show>
    </div>
  );
}

// ── details row (shared by both row modes) ───────────────────────────────────

function RowDetails(props: {
  post: ThreadNode;
  replyCount: number;
  replyLabel: string;
  onReplies: () => void;
  repliesActive?: boolean;
  handlers: StreamHandlers;
}) {
  const p = props.post;
  const { t } = useI18n();
  const auth = useAuth();
  const canInteract = () => auth()?.isLoggedIn === true;
  const [repeatArmed, confirmRepeat] = createConfirmTap();
  const onRepeat = () => {
    const fire = () => props.handlers.onRepeat(p.mid);
    if (p.viewerRepeated) fire(); else confirmRepeat(fire);
  };

  return (
    <div
      class="hz-list-actions flex items-center gap-0.5 px-2 pb-1.5 flex-wrap"
      onClick={(e) => e.stopPropagation()}
    >
      <Show when={!p.flags?.includes("private") && canInteract()}>
        <Button
          variant="ghost"
          size="sm"
          pressed={p.viewerRepeated || repeatArmed()}
          data-armed={repeatArmed() ? "" : undefined}
          onClick={onRepeat}
          title={repeatArmed() ? t("post.repeat_confirm") : t("post.repeat")}
        >
          <Show when={repeatArmed()} fallback={<MdOutlineRefresh class="w-3 h-3" />}><MdOutlineCheck class="w-3 h-3" /></Show>
          <Show when={p.repeatCount > 0}>
            <span>{p.repeatCount}</span>
          </Show>
          <span class="hidden sm:inline">{t("post.repeat")}</span>
        </Button>
      </Show>

      {/* None without replies, as on PostCard: the row itself opens the post. */}
      <Show when={props.replyCount > 0}>
        <Button variant="ghost" size="sm" pressed={props.repliesActive} onClick={() => props.onReplies()}>
          <MdOutlineChat_bubble_outline class="w-3 h-3" />
          <span>{props.replyCount}</span>
          <span class="hidden sm:inline">{props.replyLabel}</span>
        </Button>
      </Show>

      <Show when={p.via}>
        <a
          href={p.via!.url}
          class="flex items-center gap-1 text-[0.6875rem] px-2 py-1 rounded-md
                 text-muted hover:text-txt hover:bg-elevated transition-colors min-w-0"
        >
          <MdOutlineRefresh class="w-3 h-3 shrink-0" />
          <span>{t("post.via")}</span>
          <span class="font-medium truncate max-w-[120px]">{p.via!.name}</span>
        </a>
      </Show>

      <Show when={p.permalink}>
        <a
          href={zrl(p.permalink)}
          target="_blank"
          rel="noopener noreferrer"
          class="flex items-center gap-1 text-[0.6875rem] px-2 py-1 rounded-md
                 text-muted hover:text-txt hover:bg-elevated transition-colors"
        >
          <MdOutlineOpen_in_new class="w-3 h-3" />
          <span class="hidden sm:inline">{t("post.original")}</span>
        </a>
      </Show>
    </div>
  );
}

// ── list mode row (opens post modal) ─────────────────────────────────────────

function ListRow(props: {
  post: ThreadNode;
  handlers: StreamHandlers;
  index: number;
  onOpenModal: () => void;
}) {
  const p = props.post;
  const preview = () => excerptOf(p, 160);
  const replyCount = () =>
    p.children.length > 0
      ? Math.max(countAllComments(p.children), p.commentCount ?? 0)
      : (p.commentCount ?? 0);
  const { locale, t } = useI18n();
  let rowRef!: HTMLDivElement;

  onSettled(() => {
    const cleanups: (() => void)[] = [];
    if (!p.uuid || !p.flags.includes("unseen")) return () => cleanups.forEach((f) => f());
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting) {
          observer.disconnect();
          markItemSeen(p.uuid, badgeOwner(p));
        }
      },
      { threshold: 0.5 },
    );
    observer.observe(rowRef);
    cleanups.push(() => observer.disconnect());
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
    <div
      ref={rowRef}
      data-audience={audienceOf(p)}
      class={["hz-list-row group flex items-stretch border-b border-rim last:border-0 hover:bg-overlay transition-colors", { "border-l-2 border-l-accent/40": isFlatReply() }]}
    >
      <VoteGutter post={p} handlers={props.handlers} />

      <div class="flex-1 min-w-0 flex flex-col">
        <div
          onClick={() => props.onOpenModal()}
          class="flex-1 min-w-0 px-3 pt-2.5 pb-1.5 cursor-pointer space-y-0.5"
        >
          <div class="hz-list-head flex items-center gap-1.5 min-w-0">
            <Show when={p.flags.includes("unseen") && !wasOpened(p.uuid)}>
              <span class="shrink-0 inline-flex px-1.5 py-0.5 rounded-full text-[0.625rem] font-bold bg-accent text-accent-fg leading-none">
                {t("post.new_badge")}
              </span>
            </Show>
            <Show
              when={p.title}
              fallback={
                <p class="hz-list-title text-sm font-semibold text-txt leading-snug line-clamp-1 min-w-0">
                  {preview()}
                </p>
              }
            >
              <p
                class="hz-list-title text-sm font-semibold text-txt leading-snug line-clamp-1 min-w-0"
                innerHTML={DOMPurify.sanitize(p.title!)}
                onClick={handleNsfwToggleClick}
              />
            </Show>
            <div class="ml-auto flex items-center gap-2 shrink-0">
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
            {/* hz-list-folio: the date again at the row's end, hidden here;
                an overlay theme shows it (gazette's index page). */}
            <span class="hz-list-folio hidden" aria-hidden="true">{formatPostDate(p.created, locale())}</span>
          </div>

          <Show when={p.title && preview()}>
            <p class="text-xs text-muted leading-relaxed line-clamp-2">
              {preview()}
            </p>
          </Show>

          <div class="hz-list-meta flex items-center gap-1.5 pt-0.5">
            <Show
              when={p.authorAvatar}
              fallback={
                <div class="w-4 h-4 rounded-full bg-accent-muted text-accent flex items-center justify-center text-[0.5625rem] font-bold shrink-0 uppercase">
                  {p.authorName?.[0] ?? "?"}
                </div>
              }
            >
              <Avatar src={p.authorAvatar} name={p.authorName} size={4} />
            </Show>
            <span class="text-[0.6875rem] text-muted font-medium truncate">
              {p.authorName}
            </span>
            <span class="hz-list-sep text-[0.6875rem] text-muted/50">·</span>
            <span
              class="hz-list-date text-[0.6875rem] text-muted whitespace-nowrap"
              title={new Date(p.created + "Z").toLocaleString(locale())}
            >
              {formatPostDate(p.created, locale())}
            </span>
          </div>

          <DmRecipients
            recipients={isDirectMessage() ? p.recipients : undefined}
            class="text-[0.6875rem] text-muted truncate"
          />
        </div>

        <RowDetails
          post={p}
          replyCount={replyCount()}
          replyLabel={
            replyCount() === 1
              ? t("post.comments_singular")
              : t("post.comments_plural")
          }
          onReplies={() => props.onOpenModal()}
          handlers={props.handlers}
        />
      </div>
    </div>
  );
}

// ── inbox mode internals (inline thread expansion) ────────────────────────────

function MessageRow(props: {
  msg: ThreadNode;
  depth: number;
  handlers: StreamHandlers;
  locale: string;
}) {
  const { t } = useI18n();
  const [bodyRef, setBodyRef] = createSignal<HTMLDivElement>();
  usePlyr(bodyRef, () => props.msg.body);
  const auth = useAuth();
  const canInteract = () => auth()?.isLoggedIn === true;
  return (
    <div
      class="flex gap-2.5 px-3 py-2.5"
      style={{ "padding-left": `${12 + props.depth * 20}px` }}
    >
      <Show
        when={props.msg.authorAvatar}
        fallback={
          <div class="w-6 h-6 rounded-full bg-accent-muted text-accent flex items-center justify-center text-[0.625rem] font-bold shrink-0 mt-0.5 uppercase">
            {props.msg.authorName?.[0] ?? "?"}
          </div>
        }
      >
        <Avatar src={props.msg.authorAvatar} name={props.msg.authorName} size={6} class="mt-0.5" />
      </Show>
      <div class="flex-1 min-w-0">
        <div class="flex items-baseline gap-1.5 mb-0.5">
          <span class="text-[0.6875rem] font-semibold text-txt">
            {props.msg.authorName}
          </span>
          <span
            class="text-[0.625rem] text-muted"
            title={new Date(props.msg.created + "Z").toLocaleString(
              props.locale,
            )}
          >
            {formatPostDate(props.msg.created, props.locale)}
          </span>
        </div>
        <div
          class="text-sm text-txt/80 leading-relaxed [&>p]:my-0.5 [&_img]:max-w-xs [&_img]:rounded"
          ref={setBodyRef}
          innerHTML={props.msg.body}
          onClick={handleNsfwToggleClick}
        />
        <Show when={canInteract()}>
          <Button
            variant="ghost"
            size="sm"
            pressed={props.msg.viewerLiked}
            aria-label={t("post.like")}
            class="mt-1 h-6! px-2!"
            onClick={() => props.handlers.onLike(props.msg.mid)}
          >
            <svg
              class="w-3 h-3"
              fill={props.msg.viewerLiked ? "currentColor" : "none"}
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                stroke-linecap="round"
                stroke-linejoin="round"
                stroke-width="2"
                d="M18 15l-6-6-6 6"
              />
            </svg>
            <Show when={props.msg.likeCount > 0}>{props.msg.likeCount}</Show>
            <span>{t("post.like")}</span>
          </Button>
        </Show>
      </div>
    </div>
  );
}

function ThreadedNodes(props: {
  nodes: ThreadNode[];
  depth: number;
  handlers: StreamHandlers;
  locale: string;
}) {
  return (
    <For each={props.nodes}>
      {(node) => (
        <>
          <MessageRow
            msg={node}
            depth={props.depth}
            handlers={props.handlers}
            locale={props.locale}
          />
          <Show when={node.children.length > 0}>
            <ThreadedNodes
              nodes={node.children}
              depth={props.depth + 1}
              handlers={props.handlers}
              locale={props.locale}
            />
          </Show>
        </>
      )}
    </For>
  );
}

function InlineThread(props: {
  thread: ThreadNode;
  handlers: StreamHandlers;
  profileUid: number;
}) {
  const threadMode = useThreadMode();
  const flat = () => flattenThread(props.thread);
  const { locale } = useI18n();
  const auth = useAuth();

  return (
    <div
      class="border-t border-rim bg-base"
      onClick={stopBubble}
    >
      <div class="max-h-[60vh] overflow-y-auto divide-y divide-rim">
        <Show
          when={threadMode()}
          fallback={
            <For each={flat()}>
              {(msg, i) => (
                <MessageRow
                  msg={msg as ThreadNode}
                  depth={i() === 0 ? 0 : 1}
                  handlers={props.handlers}
                  locale={locale()}
                />
              )}
            </For>
          }
        >
          <MessageRow
            msg={props.thread}
            depth={0}
            handlers={props.handlers}
            locale={locale()}
          />
          <ThreadedNodes
            nodes={props.thread.children}
            depth={1}
            handlers={props.handlers}
            locale={locale()}
          />
        </Show>
      </div>

      <Show when={auth()?.isLoggedIn && props.thread.iid && props.thread.canComment !== false}>
        <div class="px-3 py-2.5 border-t border-rim bg-surface/40">
          <CommentComposer
            parentUuid={props.thread.uuid}
            profileUid={props.profileUid}
            autofocus={false}
            onSubmitted={(body, created) =>
              props.handlers.onComment(
                props.thread.mid,
                body,
                props.thread.authorName,
                props.thread.authorAvatar,
                created,
              )
            }
          />
        </div>
      </Show>
    </div>
  );
}

// Persists expanded state across remounts caused by thread reference updates.
const expandedByMid = new Set<string>();

// ── inbox mode row (expands inline thread) ────────────────────────────────────

function InboxRow(props: {
  thread: ThreadNode;
  handlers: StreamHandlers;
  profileUid: number;
}) {
  const p = props.thread;
  const [expanded, setExpanded] = createSignal(expandedByMid.has(p.mid));
  const [commentsLoaded, setCommentsLoaded] = createSignal(
    p.children.length > 0,
  );
  const [commentsLoading, setCommentsLoading] = createSignal(false);
  const commentsOffset = () => p.commentsOffset ?? 0;
  const [loadingMoreComments, setLoadingMoreComments] = createSignal(false);
  const commentOrder = useCommentOrder();
  const { locale, t } = useI18n();
  let rowRef!: HTMLDivElement;

  onSettled(() => {
    const cleanups: (() => void)[] = [];
    if (!p.uuid || !p.flags.includes("unseen")) return () => cleanups.forEach((f) => f());
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting) {
          observer.disconnect();
          markItemSeen(p.uuid, badgeOwner(p));
        }
      },
      { threshold: 0.5 },
    );
    observer.observe(rowRef);
    cleanups.push(() => observer.disconnect());
    return () => cleanups.forEach((f) => f());
  });

  // Same rationale as PostCard's totalComments(): trust the server aggregate
  // while more comment pages remain unfetched, or the badge undercounts as
  // soon as the first page loads.
  const replyCount = () =>
    !p.hasMoreComments && p.children.length > 0
      ? Math.max(
          flattenThread(p).filter((n) => !REACTION_VERBS.has(n.verb ?? "")).length - 1,
          p.commentCount ?? 0,
        )
      : (p.commentCount ?? 0);
  const participants = () => getParticipants(p);

  async function toggleExpand() {
    const next = !expanded();
    if (next) {
      expandedByMid.add(p.mid);
      if (p.uuid) markItemOpened(p.uuid);
    }
    else expandedByMid.delete(p.mid);
    setExpanded(next);

    if (next && !commentsLoaded() && (p.commentCount ?? 0) > 0) {
      setCommentsLoading(true);
      try {
        await props.handlers.onLoadComments(p.mid, p.uuid);
        setCommentsLoaded(true);
      } finally {
        setCommentsLoading(false);
      }
    }
  }

  async function loadMoreComments() {
    if (!props.handlers.onLoadMoreComments || loadingMoreComments()) return;
    setLoadingMoreComments(true);
    try {
      // Inline thread view only exposes top-level "load more" — no per-branch
      // buttons here, so this is always a roots/flat-page continuation.
      await props.handlers.onLoadMoreComments(p.uuid, p.mid, true, commentsOffset(), commentOrder());
    } finally {
      setLoadingMoreComments(false);
    }
  }

  const preview = () => excerptOf(p, 160);
  const isUnread = () => !p.viewerLiked && replyCount() === 0;
  const isPinned = () => p.pinned ?? false;
  // A non-root item can only reach the top-level posts array in a flat
  // (nouveau/unthreaded) listing — real comments are nested as .children elsewhere.
  const isFlatReply = () => !isRootPost(p);
  const isDirectMessage = () => isDM(p);

  return (
    <div
      ref={rowRef}
      data-audience={audienceOf(p)}
      class={["hz-list-row group border-b border-rim last:border-0 flex items-stretch hover:bg-overlay transition-colors", {
        "bg-accent-muted/10": expanded(),
        "border-l-2 border-l-violet-500/60 bg-violet-500/[0.04]": isDirectMessage(),
        "border-l-2 border-l-accent/40": !isDirectMessage() && isFlatReply(),
      }]}
    >
      <VoteGutter post={p} handlers={props.handlers} />

      <div class="flex-1 min-w-0 flex flex-col">
        <div
          onClick={toggleExpand}
          class="flex-1 min-w-0 px-3 pt-2.5 pb-1.5 cursor-pointer space-y-0.5 select-none"
          role="button"
          tabindex={0}
          onKeyDown={(e) => e.key === "Enter" && toggleExpand()}
        >
          <div class="hz-list-head flex items-center gap-1.5">
            <UnseenBadge post={p} size={14} />
            <Show
              when={p.title}
              fallback={
                <p class="hz-list-title text-sm font-semibold text-txt leading-snug line-clamp-1">
                  {preview()}
                </p>
              }
            >
              <p
                class={["hz-list-title text-sm font-semibold leading-snug line-clamp-1", {
                  "text-accent": isUnread(),
                  "text-txt": !isUnread(),
                }]}
                onClick={handleNsfwToggleClick}
                innerHTML={DOMPurify.sanitize(p.title!)}
              />
            </Show>
            <Show when={isPinned()}>
              <span
                class="ml-auto flex items-center justify-center w-5 h-5 rounded-full bg-accent text-accent-fg leading-none shrink-0"
                title={t("post.pinned_indicator")}
              >
                <MdFillPush_pin size={11} />
              </span>
            </Show>
            <Show when={isDirectMessage()}>
              <span class="ml-auto shrink-0">
                <DmBadge size="md" />
              </span>
            </Show>
            <Show when={isFlatReply()}>
              <span
                class="ml-auto flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[0.625rem] font-bold bg-accent-muted/40 text-muted leading-none shrink-0"
                title={t("post.reply_indicator")}
              >
                <MdOutlineReply size={11} />
                <span>{t("post.reply_badge")}</span>
              </span>
            </Show>
            {/* hz-list-folio: the date again at the row's end, hidden here;
                an overlay theme shows it (gazette's index page). */}
            <span class="hz-list-folio hidden" aria-hidden="true">{formatPostDate(p.created, locale())}</span>
          </div>

          <Show when={p.title && preview()}>
            <p class="text-xs text-muted leading-relaxed line-clamp-2">
              {preview()}
            </p>
          </Show>

          <div class="hz-list-meta flex items-center gap-1.5 pt-0.5 flex-wrap">
            <div class="flex -space-x-1 shrink-0">
              <For each={participants().slice(0, 3)}>
                {(name) => {
                  const node = flattenThread(p).find(
                    (n) => n.authorName === name,
                  );
                  return (
                    <Show
                      when={node?.authorAvatar}
                      fallback={
                        <div class="w-4 h-4 rounded-full ring-1 ring-base bg-accent-muted text-accent flex items-center justify-center text-[0.5625rem] font-bold uppercase shrink-0">
                          {name?.[0]}
                        </div>
                      }
                    >
                      <Avatar src={node!.authorAvatar} name={name} size={4} class="ring-1 ring-base" />
                    </Show>
                  );
                }}
              </For>
            </div>

            <span class="text-[0.6875rem] text-muted font-medium truncate max-w-[160px]">
              {participants().slice(0, 2).join(", ")}
            </span>
            <Show when={participants().length > 2}>
              <span class="text-[0.6875rem] text-muted">
                +{participants().length - 2}
              </span>
            </Show>

            <span class="hz-list-sep text-[0.6875rem] text-muted/50">·</span>

            <span
              class="hz-list-date text-[0.6875rem] text-muted whitespace-nowrap"
              title={new Date(p.created + "Z").toLocaleString(locale())}
            >
              {formatPostDate(p.created, locale())}
            </span>

            <MdOutlineExpand_more class={["w-3 h-3 text-muted/50 ml-auto transition-transform duration-200", { "rotate-180": expanded() }]} />
          </div>

          <DmRecipients
            recipients={isDirectMessage() ? p.recipients : undefined}
            class="text-[0.6875rem] text-muted truncate"
          />
        </div>

        <RowDetails
          post={p}
          replyCount={replyCount()}
          replyLabel={replyCount() === 1 ? t("ui.reply") : t("ui.replies")}
          onReplies={toggleExpand}
          repliesActive={expanded()}
          handlers={props.handlers}
        />

        <Show when={expanded() && commentsLoading()}>
          <div class="px-3 py-2 text-xs text-muted animate-pulse border-t border-rim">
            {t("post.loading_comments")}
          </div>
        </Show>
        <Show when={expanded() && !commentsLoading()}>
          <InlineThread
            thread={p}
            handlers={props.handlers}
            profileUid={props.profileUid}
          />
          <Show when={p.hasMoreComments && props.handlers.onLoadMoreComments}>
            <Button
              variant="ghost"
              size="sm"
              class="w-full"
              onClick={loadMoreComments}
              disabled={loadingMoreComments()}
            >
              <Show when={!loadingMoreComments()} fallback={<MdOutlineRefresh size={13} class="animate-spin" />}>
                <MdFillKeyboard_arrow_down size={13} />
              </Show>
              {loadingMoreComments() ? t("post.loading") : t("post.load_more_comments")}
            </Button>
          </Show>
        </Show>
      </div>
    </div>
  );
}

// ── placeholder row ───────────────────────────────────────────────────────────

function ListRowPlaceholder() {
  return (
    <div class="hz-list-row flex items-stretch border-b border-rim last:border-0" aria-hidden="true">
      <div class="hz-list-votes flex flex-col items-center justify-center w-10 shrink-0 bg-surface/60 border-r border-rim px-1 py-2 self-stretch">
        <Skeleton class="w-3.5 h-3.5" />
      </div>
      <div class="flex-1 min-w-0 flex flex-col">
        <div class="flex-1 min-w-0 px-3 pt-2.5 pb-1.5 space-y-0.5">
          <div class="hz-list-head flex items-center gap-1.5 min-w-0">
            <div class="hz-list-title flex items-center h-5 min-w-0"><Skeleton class="h-3 w-72 max-w-full" /></div>
          </div>
          <div class="hz-list-meta flex items-center gap-1.5 pt-0.5">
            <Skeleton rounded="full" class="hz-avatar w-4 h-4" />
            <div class="truncate"><Skeleton class="h-2.5 w-20" /></div>
            <div class="hz-list-date"><Skeleton class="h-2.5 w-14" /></div>
          </div>
        </div>
        <div class="hz-list-actions flex items-center gap-0.5 px-2 pb-1.5">
          <For each={[0, 1]}>{() => <span class="flex items-center h-7 px-2"><Skeleton class="h-2.5 w-14" /></span>}</For>
        </div>
      </div>
    </div>
  );
}

// Wrapped one by one, as CardShell wraps the real rows.
function ListRowPlaceholders(props: { count: number }) {
  return (
    <For each={Array(props.count).fill(0)}>
      {() => <div class="hz-row-skeleton"><ListRowPlaceholder /></div>}
    </For>
  );
}

// ── main export ───────────────────────────────────────────────────────────────

export default function ListView(props: {
  posts: ThreadNode[];
  handlers: StreamHandlers;
  appendingCount?: number;
}) {
  const { t } = useI18n();
  const auth = useAuth();
  const listBehavior = useListBehavior();
  const profileUid = () => auth()?.uid ?? 0;

  return (
    <>
      <Card raised class="hz-list overflow-clip max-w-5xl mx-auto">
        <For
          each={props.posts}
          fallback={
            <div class="flex flex-col items-center justify-center py-16 gap-2 text-muted">
              <svg
                class="w-8 h-8 opacity-30"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  stroke-width="1.5"
                  d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2"
                />
              </svg>
              <p class="text-sm">{t("network.all_caught_up")}</p>
            </div>
          }
        >
          {(post, i) => (
            <CardShell uuid={post.uuid}>
              {listBehavior() === "inbox" ? (
                <InboxRow
                  thread={post}
                  handlers={props.handlers}
                  profileUid={profileUid()}
                />
              ) : (
                <ListRow
                  post={post}
                  handlers={props.handlers}
                  index={i()}
                  onOpenModal={() => openPost(post.uuid)}
                />
              )}
            </CardShell>
          )}
        </For>
        <ListRowPlaceholders count={props.appendingCount ?? 0} />
      </Card>
    </>
  );
}

export function ListPlaceholder(props: { count?: number }) {
  return (
    <Card raised class="hz-list overflow-clip max-w-5xl mx-auto">
      <ListRowPlaceholders count={props.count ?? 8} />
    </Card>
  );
}
