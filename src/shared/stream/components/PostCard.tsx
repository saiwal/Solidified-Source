// src/shared/stream/components/PostCard.tsx
import { zrl } from "@utsukta/spa-core/lib/zid";
import { isolate } from "@utsukta/spa-core/lib/isolate";
import { createSignal, createMemo, createUniqueId, onSettled, onCleanup, lazy, Show, For, useContext, createEffect, untrack } from "solid-js";
import type { JSX } from "@solidjs/web";
import { openShare } from "@utsukta/spa-core/store/share";
import { shareTargetForPost } from "@/shared/lib/shareLinks";
import AuthorPopover from "./AuthorPopover";
import { PlatformIcon, networkBadge } from "./PlatformIcons";
import type { ThreadNode } from "@utsukta/spa-core/lib/thread";
import { countAllComments, isRootPost } from "@utsukta/spa-core/lib/thread";
import type { StreamHandlers } from "../types";
import CommentThread from "@/shared/views/CommentThread";
import ActionBtn, { pop, createConfirmTap } from "./ActionBtn";
import formatPostDate from "@utsukta/spa-core/lib/date";
import { opensWithMedia, POST_PROSE } from "@/shared/lib/prose";
import { markItemSeen, badgeOwner } from "@utsukta/spa-core/lib/markSeen";
import { scrollHighlightIntoView } from "@utsukta/spa-core/lib/scrollHighlightIntoView";
import { useCommentOrder } from "@utsukta/spa-core/store/comment-order";
import { useReplyMention } from "@utsukta/spa-core/store/reply-mention";
import { MdFillAdd, MdFillBar_chart, MdFillChat, MdFillFolder, MdFillFolder_open, MdFillKeyboard_arrow_down, MdFillMore_vert, MdFillNotifications, MdFillPush_pin, MdFillShare, MdFillStar, MdFillStar_border, MdFillThumb_down, MdFillThumb_up, MdFillUnfold_more, MdOutlineCheck, MdOutlineClose, MdOutlineCloud_download, MdOutlineCode, MdOutlineComments_disabled, MdOutlineDelete, MdOutlineEdit, MdOutlineEvent, MdOutlineExpand_less, MdOutlineExpand_more, MdOutlineFlag, MdOutlineLocation_on, MdOutlineNotifications_none, MdOutlinePush_pin, MdOutlineRefresh, MdOutlineReply, MdOutlineSchedule, MdOutlineSend, MdOutlineShare, MdOutlineThumb_down, MdOutlineThumb_up, MdOutlineTimer, MdOutlineVisibility } from "solid-icons/md";
import { useI18n } from "@utsukta/spa-core/i18n";
import { BiRegularLinkExternal } from "solid-icons/bi";
import { UnseenBadge } from "./UnseenBadge";
import { audienceOf, isDirectMessage as isDM, DmBadge, DmRecipientsPC, DmRecipients } from "./DmMeta";
import PostDate from "./PostDate";

import LockviewPopover from "./LockviewPopover";
const CommentComposer = isolate(lazy(
  () => import("@/shared/editor/composers/CommentComposer"),
));
// Lazy: only an inline edit needs the editor, and it is ~47 KB gzipped.
const RichEditor = isolate(lazy(() => import("@/shared/editor/core/RichEditor")));
import SourceToggleButton from "@/shared/editor/components/SourceToggleButton";
import { CAPABILITIES } from "@/shared/editor/types/editor.types";
import type { EditorTab, MimeType } from "@/shared/editor/types/editor.types";
const PostComposer = isolate(lazy(
  () => import("@/shared/editor/composers/PostComposer"),
));
import DOMPurify from "dompurify";
import { handleNsfwToggleClick } from "@utsukta/spa-core/lib/nsfw";
import { handleDecryptClick } from "@utsukta/spa-core/lib/decrypt-click";
import { fetchPendingReactions, type PendingItem } from "@/modules/moderate/api";
import {
  ensurePendingModeration,
  pendingReactionMids,
  refreshPendingModeration,
} from "@/modules/moderate/store";
import { useAuth, isSelf } from "@utsukta/spa-core/store/auth-store";
import {
  apiFollowPost,
  apiUnfollowPost,
  apiFetchItemFolders,
  apiSaveToFolder,
  apiFetchComposeSource,
  apiAddToCalendar,
} from "@utsukta/spa-core/lib/item-api";
import { fetchFolders } from "@/modules/network/api";
import { saveBookmarksFromItem } from "@/modules/bookmarks/api";
import { linkCandidates, injectBookmarkButtons, type LinkCandidate } from "@/modules/bookmarks/candidates";
import EventCard from "./EventCard";
import PollCard from "./PollCard";
import { parseEventData } from "@utsukta/spa-core/lib/activity.mapper";
import type { EventData } from "@utsukta/spa-core/types/post.types";
import AttachmentList from "./AttachmentList";
import { apiFetch } from "@utsukta/spa-core/lib/fetch";
import { usePlyr } from "@utsukta/spa-core/lib/usePlyr";
import { useLightbox } from "@utsukta/spa-core/lib/useLightbox";
import { useEmbeds } from "@utsukta/spa-core/lib/useEmbeds";
import { useNavData, useInstalledApps } from "@utsukta/spa-core/store/nav-store";
import { isAppInstalled } from "@utsukta/spa-core/module-registry";
import { useOsmMap } from "@utsukta/spa-core/lib/useOsmMap";
import { DEFAULT_TMS, osmLink, osmSearchLink, parseCoord } from "@utsukta/spa-core/lib/osm";
import { fetchEvents } from "@/modules/calendar/api";
import { toast } from "@utsukta/spa-core/store/toast";
import { postHeightPx } from "@utsukta/spa-core/store/post-height";
import { ComposerFrameContext, openEvent, openPost } from "@/shared/views/modal-host";
import { createMediaQuery } from "@solid-primitives/media";
import { excerptOf } from "../feedviews/postExcerpt";
import { Button, IconButton } from "@ui/Button";
import { Input } from "@ui/Field";
import { Badge } from "@ui/Badge";
import { Avatar } from "@ui/Avatar";
import { EmptyState } from "@ui/EmptyState";
import { Menu, MenuItem } from "@ui/Menu";
import { helpable } from "@utsukta/spa-core/lib/helpable";
import { Tabs, TabPanel } from "@ui/Tabs";

/** A remark of a line or so with nothing but words in it: brutalist sets those
 *  in poster type (data-short). */
const isShort = (html: string) =>
  !/<(img|video|audio|iframe|pre|table|[uo]l|h\d|blockquote|div)\b/i.test(html) &&
  html.replace(/<[^>]*>/g, "").trim().length <= 60;

export type { StreamHandlers as PostActions };

function subtreeContainsUuid(nodes: ThreadNode[], uuid: string): boolean {
  for (const node of nodes) {
    if (node.uuid === uuid) return true;
    if (subtreeContainsUuid(node.children, uuid)) return true;
  }
  return false;
}

// Persists across remounts caused by setNodeChildren updating the post reference.
// openVersion is bumped on every change so the deep-thread collapse can react to it.
const openedByMid = new Set<string>();
// Threads the user closed by hand: expandAll must not reopen them on remount
// (loading another comment page rebuilds the nodes, remounting every card).
const closedByMid = new Set<string>();
const [openVersion, setOpenVersion] = createSignal(0);
function setOpened(mid: string, open: boolean) {
  if (open === openedByMid.has(mid)) return;
  if (open) openedByMid.add(mid);
  else openedByMid.delete(mid);
  setOpenVersion((v) => v + 1);
}

// Longest chain of expanded replies starting at this node (0 = replies closed).
function openDepth(node: ThreadNode): number {
  if (!openedByMid.has(node.mid)) return 0;
  let max = 0;
  for (const c of node.children) max = Math.max(max, openDepth(c));
  return 1 + max;
}

function InlineEditForm(props: {
  body: string;
  onBodyChange: (v: string) => void;
  title?: string;
  onTitleChange?: (v: string) => void;
  showTitle: boolean;
  tab: EditorTab;
  onTabChange: (t: EditorTab) => void;
  onSave: () => void;
  onCancel: () => void;
  saving: boolean;
  error: string | null;
  minHeight: string;
}) {
  const { t } = useI18n();
  return (
    <div class="mt-2 space-y-2">
      <Show when={props.showTitle}>
        <Input
          class="w-full font-medium"
          type="text"
          value={props.title ?? ""}
          onInput={(e) => props.onTitleChange?.(e.currentTarget.value)}
          placeholder={t("editor.title_placeholder")}
        />
      </Show>
      <RichEditor
        body={props.body}
        onInput={props.onBodyChange}
        capabilities={CAPABILITIES.comment}
        tab={props.tab}
        onTabChange={props.onTabChange}
        onCtrlEnter={props.onSave}
        minHeight={props.minHeight}
      />
      <div class="flex justify-end">
        <SourceToggleButton
          tab={props.tab}
          onToggle={() => props.onTabChange(props.tab === "wysiwyg" ? "source" : "wysiwyg")}
        />
      </div>
      <Show when={props.error}>
        <div class="text-xs text-danger-txt">{props.error}</div>
      </Show>
      <div class="flex justify-end gap-2">
        <Button variant="ghost" size="sm" onClick={props.onCancel}>
          {t("editor.cancel_btn")}
        </Button>
        <Button size="sm" onClick={props.onSave} disabled={props.saving || !props.body.trim()}>
          {props.saving ? t("editor.saving") : t("editor.save_changes")}
        </Button>
      </div>
    </div>
  );
}

export interface PostCardHost {
  onShare: () => void;
  /** Absent = the viewer may not. */
  onEdit?: () => void;
  onDelete?: () => Promise<void>;
  menu?: JSX.Element;
}

export default function PostCard(props: {
  post: ThreadNode;
  handlers: StreamHandlers;
  onSeen?: (uuid: string) => void;
  compact?: boolean;
  highlighted?: boolean;
  highlightUuid?: string;
  postAuthorAddress?: string;
  initiallyExpanded?: boolean;
  seamless?: boolean;
  expandAll?: boolean;
  onViewContext?: () => void;
  // Thread root's uuid, threaded down through nested CommentThread → PostCard
  // instances. Unset means THIS card is the root (top-level post); set means
  // this card is a comment, and (threaded mode only) "load more" on it pages
  // that comment's own reply branch rather than the thread's root comments.
  rootUuid?: string;
  // Nesting level of a comment (1 = direct reply to the root). Drives the
  // deep-thread collapse; unset on the root post.
  depth?: number;
  // Rendered right after the comment thread (and its "load more" button, if
  // shown) — e.g. PostDetailModal's "viewing a comment in context" banner,
  // which needs to sit where the viewer's scroll position actually is (past
  // the comments) rather than at the top of the post, off-screen once
  // they've scrolled down to the highlighted comment. Only meaningful on the
  // root (full, non-compact) layout.
  contextBanner?: JSX.Element;
  // Root layout only: quiet extras at the very end (PostDetailModal's related
  // posts). Under the comments when stacked; under the post column when split,
  // so the comments column stays the comments.
  footer?: JSX.Element;
  // Root layout only: post left, comments right, each scrolling on its own,
  // reply box opening atop the comments. The parent must give the card a
  // definite height and decide the breakpoint. PostDetailModal's page mode.
  split?: boolean;
  // List (flat) comment mode only: the comment this one answers, when it
  // isn't the root — shown as a quote that jumps to it, like DmPane does.
  quoted?: ThreadNode;
  // Root layout only: the page draws the item itself (an article, a card) and
  // this renders just what follows it — action row, panels, reply box and
  // comments. Share/edit/delete are the page's own; `menu` adds ⋮ entries.
  // Use through shared/views/ItemDiscussion.
  host?: PostCardHost;
}) {
  const [replyOpen, setReplyOpen] = createSignal(false);
  const [replyQuote, setReplyQuote] = createSignal("");
  // Seeds for local state below: read once, on purpose.
  const initiallyOpen = untrack(() =>
    !!props.initiallyExpanded ||
    // openedByMid is session-wide (the detail modal marks its root open too),
    // so only honour it when this card actually has the comments to show —
    // otherwise the chevron reads "open" over an empty thread.
    (openedByMid.has(props.post.mid) && props.post.children.length > 0) ||
    (!props.compact && !!props.highlightUuid) ||
    (!!props.compact &&
      !!props.highlightUuid &&
      subtreeContainsUuid(props.post.children, props.highlightUuid)));
  const [showComments, setShowComments] = createSignal(initiallyOpen);
  if (initiallyOpen) { const mid = untrack(() => props.post.mid); onSettled(() => { setOpened(mid, true); }); }
  const [commentsLoaded, setCommentsLoaded] = createSignal(
    untrack(() => props.post.children.length > 0),
  );
  const [commentsLoading, setCommentsLoading] = createSignal(false);
  // Derived, not local state: only ever meaningful on the thread root (only
  // top-level comments are paginated — see actions-store's appendNodeChildren).
  const commentsOffset = () => props.post.commentsOffset ?? 0;
  const [loadingMoreComments, setLoadingMoreComments] = createSignal(false);
  const commentOrder = useCommentOrder();
  const replyMention = useReplyMention();
  const [deleteConfirming, setDeleteConfirming] = createSignal(false);
  // A card with no rootUuid IS the thread root; comments always get one
  // threaded down to them (see the rootUuid prop docs above).
  const isComment = () => !!props.rootUuid;
  // Non-null while the edit composer is open, holding its seed fields.
  const [editSeed, setEditSeed] = createSignal<{
    body: string;
    title: string;
    summary: string;
    /** undefined = the item's categories could not be loaded, so the composer must
     *  not claim authority over them on save. Distinct from "" (genuinely none). */
    category: string | undefined;
    mimetype: MimeType;
  } | null>(null);
  const [editSourceLoading, setEditSourceLoading] = createSignal(false);
  const [isEditing, setIsEditing] = createSignal(false);
  const [editBody, setEditBody] = createSignal("");
  const [editTitle, setEditTitle] = createSignal("");
  const [editTab, setEditTab] = createSignal<EditorTab>("wysiwyg");
  const [editSaving, setEditSaving] = createSignal(false);
  const [editError, setEditError] = createSignal<string | null>(null);
  const [eventEditLoading, setEventEditLoading] = createSignal(false);
  const [refreshing, setRefreshing] = createSignal(false);
  const [following, setFollowing] = createSignal(
    untrack(() => props.post.viewerFollowing ?? false),
  );
  const [followPending, setFollowPending] = createSignal(false);
  const [showStats, setShowStats] = createSignal(false);
  const [statsLoading, setStatsLoading] = createSignal(false);
  const [statsData, setStatsData] = createSignal<{
    likes: StatActor[];
    dislikes: StatActor[];
    repeats: StatActor[];
  } | null>(null);
  const [showSource, setShowSource] = createSignal(false);
  const [sourceLoading, setSourceLoading] = createSignal(false);
  const [sourceData, setSourceData] = createSignal<unknown>(null);
  const [rssImporting, setRssImporting] = createSignal(false);
  const [showFolderPicker, setShowFolderPicker] = createSignal(false);
  const [itemFolders, setItemFolders] = createSignal<string[]>([]);
  const [allFolders, setAllFolders] = createSignal<string[]>([]);
  const [folderPickerLoading, setFolderPickerLoading] = createSignal(false);
  const [folderSaving, setFolderSaving] = createSignal<string | null>(null);
  const [newFolderInput, setNewFolderInput] = createSignal("");
  const [showDeliveryReport, setShowDeliveryReport] = createSignal(false);
  const [deliveryReportLoading, setDeliveryReportLoading] = createSignal(false);
  const [deliveryReportData, setDeliveryReportData] = createSignal<
    DeliveryEntry[] | null
  >(null);
  let deleteTimer: ReturnType<typeof setTimeout> | null = null;
  const { locale, t } = useI18n();
  const auth = useAuth();
  let cardRef!: HTMLDivElement;
  const [bodyRef, setBodyRef] = createSignal<HTMLElement>();
  const navData = useNavData();
  usePlyr(bodyRef, () => props.post.body);
  useLightbox(bodyRef);
  useEmbeds(bodyRef, () => props.post.body);
  useOsmMap(bodyRef, () => props.post.body, () => props.post.coord);
  const [bodyExpanded, setBodyExpanded] = createSignal(false);
  const [bodyOverflows, setBodyOverflows] = createSignal(false);
  // Read-only on purpose: bodyRef is the *inner* body div — the collapse
  // max-height lives on its parent — so its scrollHeight is already the
  // natural height. Writing max-height here just to read it back invalidated
  // layout on every call, and this runs per card on mount plus once per image
  // load, turning a feed scroll into a burst of forced synchronous reflows.
  const checkBodyOverflow = () => {
    const el = bodyRef();
    if (!el) return;
    const max = postHeightPx();
    setBodyOverflows(max > 0 && el.scrollHeight > max);
  };
  // Captured on mouseup (while the selection still exists) rather than on the
  // Reply click itself — clicking the Reply button collapses the selection
  // before its own click handler runs.
  let lastSelectedText = "";
  function handleBodyMouseUp() {
    const text = window.getSelection()?.toString().trim();
    if (text) lastSelectedText = text;
  }
  // Split layout: the composer opens atop the comments column, which may be
  // scrolled away from it.
  let replyBoxRef: HTMLDivElement | undefined;
  function openReply() {
    const opening = !replyOpen();
    if (opening) {
      // Core's doreply(): a reply starts "@{author} " so the author is
      // notified. Skipped on your own post/comment.
      const addr = props.post.authorAddress || props.post.authorUrl;
      const mention = replyMention() && addr && !isOwn() ? `@{${addr}} ` : "";
      setReplyQuote(
        mention + (lastSelectedText
          ? `${mention ? "\n" : ""}[quote=${props.post.authorName}]${lastSelectedText}[/quote]\n`
          : ""),
      );
      lastSelectedText = "";
    }
    setReplyOpen(opening);
    if (opening && props.split) requestAnimationFrame(() => replyBoxRef?.scrollIntoView({ block: "nearest" }));
  }

  // Detect event posts: prefer pre-parsed eventData from mapper, fall back to
  // parsing the body directly (handles cases where obj_type wasn't "Event").
  // Scheduling and expiry are the author's own housekeeping — nobody else's business.
  const isOwn = () => isSelf(props.post.authorHash, props.post.authorAddress);
  const isExpired = () => isOwn() && props.post.flags.includes("expired");
  // Category chips link to the owner's channel filtered by that category —
  // only when the owner lives here, since /channel/:nick is a local route.
  const categoryNick = () => {
    const [nick, host] = (props.post.via?.address || props.post.authorAddress || "").split("@");
    return host === window.location.hostname ? nick : "";
  };
  // Expiry set and still in the future — the post will self-destruct.
  const isExpiring = () =>
    isOwn() &&
    !isExpired() &&
    !!props.post.expires &&
    new Date(props.post.expires + "Z").getTime() > Date.now();
  const expiresTitle = () =>
    `${t("post.expires")}: ${new Date(props.post.expires! + "Z").toLocaleString(locale())}`;
  // Delayed publish — created holds the future publish time until the cron fires.
  const isScheduled = () => isOwn() && props.post.flags.includes("scheduled");
  const scheduledTitle = () =>
    `${t("post.scheduled_title")}: ${new Date(props.post.created + "Z").toLocaleString(locale())}`;
  // item_private === 2 — a direct message between individuals (classic Hubzilla's
  // bi-envelope lock icon), distinct from a merely-private post (item_private === 1).
  const isDirectMessage = () => isDM(props.post);
  // Core's openstreetmap addon (render_location hook) links a post's
  // coordinates to the map and a bare place name to a Nominatim search;
  // mirror that, against whatever tile server the addon is configured with.
  const locationHref = () => {
    const c = props.post.coord ? parseCoord(props.post.coord) : null;
    if (c) return osmLink(c, navData()?.osm?.zoom ?? 16, navData()?.osm?.tmsserver || DEFAULT_TMS);
    return props.post.location ? osmSearchLink(props.post.location) : undefined;
  };
  const isRepeat = () => props.post.verb === "Announce";
  const authorAddressLabel = () =>
    props.post.authorAddress || networkBadge(props.post.authorNetwork)?.label;
  const editedAt = () =>
    props.post.edited && props.post.edited !== props.post.created
      ? props.post.edited
      : undefined;

  const eventData = () =>
    props.post.eventData ??
    (props.post.body.includes("[event-summary]")
      ? parseEventData(props.post.body)
      : undefined);

  // While more comment pages remain unfetched, trust a stable total rather
  // than counting only what's loaded so far — otherwise the badge visibly
  // shrinks (e.g. "20" instead of "150") the moment the first page loads.
  // That stable total is commentsTotal (this comment's own branch size) for
  // a nested comment, or commentCount (the server aggregate) for the thread
  // root — commentCount alone is NOT enough here, since it's structurally
  // unreliable for non-root rows (see Post.commentCount's doc comment) and
  // reads as 0 for a nested comment with pending replies, which used to hide
  // its entire reply-count/expand toggle (and the "load more" chain under it)
  // until "expand all" was used instead. Once fully loaded, recount locally
  // so optimistically-added comments (handleComment's temp node) show up
  // instantly.
  const totalComments = () =>
    props.post.hasMoreComments
      ? (props.post.commentsTotal ?? props.post.commentCount ?? 0)
      : props.post.children.length > 0
        // max(): the live-count poll raises commentCount when replies land
        // that this card hasn't fetched (0 on a nested comment — harmless).
        ? Math.max(countAllComments(props.post.children), props.post.commentCount ?? 0)
        : (props.post.commentsTotal ?? props.post.commentCount ?? 0);

  // The buttons that show them have only a number on their face.
  const commentsLabel = () =>
    `${totalComments()} ${t(totalComments() === 1 ? "post.comments_singular" : "post.comments_plural")}`;

  // Folder: local users only, post must be in their stream (iid present)
  const canFolder = () => auth()?.isLocal === true && !!props.post.iid && !props.handlers.localThread;
  const hasFolders = () => itemFolders().length > 0;

  // Star: only meaningful for local authenticated users
  const canStar = () => !!props.handlers.onStar && auth()?.isLocal === true;

  // Add to calendar: any local authenticated viewer of an event post — mirrors
  // EventCard's canRsvp() gate, independent of RSVPing.
  const canAddToCalendar = () =>
    auth()?.isLocal === true && !!props.post.uuid && !!eventData();
  const [addingToCal, setAddingToCal] = createSignal(false);
  async function addToCalendar() {
    if (addingToCal() || !props.post.uuid) return;
    setAddingToCal(true);
    try {
      await apiAddToCalendar(props.post.uuid);
      toast.success(t("post.added_to_calendar"));
    } catch {
      toast.error(t("post.add_to_calendar_failed"));
    } finally {
      setAddingToCal(false);
    }
  }

  // Bookmarking links out of this post. Core puts one "Save Bookmarks" entry in
  // the item menu that saves every #^-marked link at once; this instead offers a
  // button at each link, so a post's links are individually bookmarkable and the
  // unmarked ones — which core can never offer — are too. Gated the way core
  // gates its entry (ThreadItem.php): a local viewer, on their own copy of the
  // post, with the Bookmarks app installed.
  const bookmarkCandidates = createMemo<LinkCandidate[]>(() =>
    linkCandidates(props.post.body ?? "", props.post.bookmarkLinks ?? []));

  const installedApps = useInstalledApps();
  const canSaveBookmarks = () =>
    auth()?.isLocal === true &&
    ownsStreamCopy() &&
    !!props.post.uuid &&
    isAppInstalled(installedApps(), "/bookmarks") &&
    bookmarkCandidates().length > 0;

  // Saving is per link, straight into the folder bookmark_add() derives (the
  // same one core's own per-post action uses). Reordering or moving afterwards
  // is what /bookmarks is for.
  async function saveOneBookmark(btn: HTMLElement, url: string) {
    if (btn.dataset.bmBusy || btn.dataset.bmSaved) return;
    const cand = bookmarkCandidates().find((c) => c.url === url);
    if (!cand || !props.post.uuid) return;

    btn.dataset.bmBusy = "1";
    try {
      await saveBookmarksFromItem({
        item: props.post.uuid,
        urls: [{ url: cand.url, title: cand.title }],
      });
      // Mutated in place rather than re-rendering: innerHTML is the whole post
      // body, and re-running it would restart any media playing inside it.
      btn.dataset.bmSaved = "1";
      btn.setAttribute("title", t("post.bookmark_saved") as string);
      btn.setAttribute("aria-label", t("post.bookmark_saved") as string);
      toast.success(t("post.bookmark_saved"));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : (t("post.save_bookmarks_failed") as string));
    } finally {
      delete btn.dataset.bmBusy;
    }
  }

  /** Same contract as handleNsfwToggleClick: true when this click was ours. */
  function handleBookmarkClick(e: MouseEvent): boolean {
    const btn = (e.target as HTMLElement).closest<HTMLElement>("[data-bm-url]");
    if (!btn) return false;
    e.preventDefault();
    e.stopPropagation();
    void saveOneBookmark(btn, btn.dataset.bmUrl!);
    return true;
  }

  // The body as rendered: identical to post.body unless this viewer may bookmark,
  // in which case each bookmarkable link gains a button.
  //
  // A plain function, not createMemo: a memo's computation runs eagerly at
  // creation, and canSaveBookmarks() reads ownsStreamCopy(), which is declared
  // further down — evaluating it here would hit that const's temporal dead zone.
  // Nothing is lost, since only one of the two body divs ever renders per card.
  const renderedBody = () =>
    canSaveBookmarks()
      ? injectBookmarkButtons(props.post.body ?? "", bookmarkCandidates(),
          t("post.save_bookmark") as string)
      : props.post.body;

  // Pin: core's pinnable rule — on the viewer's own wall (a connection's post
  // in your network stream is your copy but not your wall), top-level,
  // public, published. Backend re-validates, adding the pin_types check.
  const canPin = () =>
    !!props.handlers.onPin &&
    ownsStreamCopy() &&
    props.post.flags.includes("wall") &&
    !props.post.flags.includes("scheduled") &&
    props.post.item_thread_top === 1 &&
    !isPrivate();
  const isPinned = () => props.post.pinned ?? false;
  // Only meaningful for top-level array entries: buildThreadTree() already nests
  // real comments as .children, so a non-root node only reaches here in a flat
  // (nouveau/unthreaded) listing where it was surfaced as a standalone item.
  const isFlatReply = () => !props.compact && !isRootPost(props.post);
  function onPinClick() {
    props.handlers.onPin?.(props.post.mid);
  }

  // Follow: local users on thread-top posts only — core attaches the
  // Follow/Ignore state to the thread top (mirrors thread_action_menu()).
  const canFollow = () =>
    !props.handlers.localThread &&
    auth()?.isLocal === true &&
    !!props.post.uuid &&
    (props.post.item_thread_top === 1 || props.post.mid === props.post.top_mid);

  // Reshare: only local users can reshare posts that have a local iid.
  // Private posts can't be reshared at all (the server refuses to embed or
  // announce them), so their reshare controls are hidden entirely.
  const isPrivate = () => props.post.flags?.includes("private") ?? false;

  // Like/dislike/plain-repeat/reply all federate against the existing item
  // (backend accepts local_channel() or remote_channel()) — any logged-in
  // viewer can use them, not just native local users.
  const canInteract = () => auth()?.isLoggedIn === true;

  const canViewSource = () => auth()?.isLocal === true && !!props.post.iid;

  const canDeliveryReport = () => isOwn() && !props.handlers.localThread;

  // True authorship: viewer's own channel address matches the post's author.
  const isTrueAuthor = isOwn;

  // Own stream copy: this row lives under the viewer's own uid (their own
  // Network stream or wall), even if they didn't author it. The backend
  // removes it locally only in this case, never federating the delete.
  const ownsStreamCopy = () => {
    const a = auth();
    return !!a && a.uid > 0 && props.post.profileUid === a.uid;
  };

  // Delete: viewer must be a local user, and either the true author/owner,
  // merely own this stream copy, or a site admin (see isLocalOnlyDelete /
  // isAdminOnlyDelete for the label split).
  const canDelete = () => {
    if (props.host) return !!props.host.onDelete;
    if (!props.handlers.onDelete) return false;
    return isTrueAuthor() || isVisitorAuthor() || ownsStreamCopy() || auth()?.isAdmin === true;
  };
  // A remote (OWA) visitor's own comment here. Delete only, like core:
  // editing is local-only there too (ThreadItem's $edpost).
  const isVisitorAuthor = () => {
    const h = auth()?.observerHash;
    return !!h && props.post.authorHash === h;
  };

  const isLocalOnlyDelete = () => ownsStreamCopy() && !isTrueAuthor();
  const isAdminOnlyDelete = () =>
    !isTrueAuthor() && !ownsStreamCopy() && auth()?.isAdmin === true;

  const deleteLabel = () =>
    props.host ? t("post.delete") : isAdminOnlyDelete()
      ? t("post.admin_delete")
      : isLocalOnlyDelete()
        ? t("post.remove_from_feed")
        : t("post.delete");

  const deleteConfirmLabel = () =>
    props.host ? t("post.confirm_delete") : isAdminOnlyDelete()
      ? t("post.confirm_admin_delete")
      : isLocalOnlyDelete()
        ? t("post.confirm_remove_from_feed")
        : t("post.confirm_delete");

  // Moderate: this row is stuck pending approval (item_blocked = ITEM_MODERATED
  // — see Api/Handlers/Moderate.php) on a channel the viewer owns.
  const canModerate = () =>
    (!!props.handlers.onApprove || !!props.handlers.onReject) &&
    ownsStreamCopy() &&
    props.post.flags.includes("pending_moderation");
  const [moderating, setModerating] = createSignal(false);
  async function onApproveClick() {
    if (!props.post.iid || moderating()) return;
    setModerating(true);
    try {
      await props.handlers.onApprove?.(props.post.iid);
    } finally {
      setModerating(false);
    }
  }
  async function onRejectClick() {
    if (!props.post.iid || moderating()) return;
    setModerating(true);
    try {
      await props.handlers.onReject?.(props.post.iid);
    } finally {
      setModerating(false);
    }
  }

  // Pending reactions (Like/Dislike/Announce): unlike comments, these never
  // render as their own thread row (core only ever surfaces reaction counts,
  // not individual reaction items) — so instead of an inline badge, the
  // owner gets a folder-picker-style panel listing whatever's queued. The
  // channel-wide queue (moderate/store) says which rows have anything pending,
  // so the flag stays hidden rather than opening an empty panel.
  const mayModerateReactions = () =>
    (!!props.handlers.onApprove || !!props.handlers.onReject) && ownsStreamCopy();
  createEffect(mayModerateReactions, (may) => {
    if (may) ensurePendingModeration();
  });
  const canReactionQueue = () =>
    mayModerateReactions() && pendingReactionMids().has(props.post.mid);
  const [showReactionQueue, setShowReactionQueue] = createSignal(false);
  const [reactionQueueLoading, setReactionQueueLoading] = createSignal(false);
  const [reactionQueue, setReactionQueue] = createSignal<PendingItem[]>([]);
  const [reactionQueueBusy, setReactionQueueBusy] = createSignal<number | null>(null);

  async function toggleReactionQueue() {
    const next = !showReactionQueue();
    setShowReactionQueue(next);
    if (!next) return;
    setReactionQueueLoading(true);
    try {
      setReactionQueue(await fetchPendingReactions(props.post.mid));
    } finally {
      setReactionQueueLoading(false);
    }
  }

  async function resolveQueuedReaction(iid: number, approve: boolean) {
    if (reactionQueueBusy()) return;
    setReactionQueueBusy(iid);
    try {
      await (approve ? props.handlers.onApprove : props.handlers.onReject)?.(iid);
      setReactionQueue((prev) => prev.filter((r) => r.iid !== iid));
      refreshPendingModeration();
    } finally {
      setReactionQueueBusy(null);
    }
  }

  // Edit: same author-address gate as delete
  const canEdit = () => {
    if (props.host) return !!props.host.onEdit;
    return !!props.handlers.onEdit && !!props.post.authorAddress && isOwn();
  };

  async function startEdit() {
    if (props.host) return props.host.onEdit?.();
    // Event posts carry structured date/time/location in the `event` table,
    // which the generic body/title editor below never touches — route to
    // the calendar's real edit form instead so those fields stay in sync.
    const evData = eventData();
    if (evData) {
      startEventEdit(evData);
      return;
    }

    const initialBody = props.post.rawBody ?? "";

    // Top-level posts reopen in the full composer, seeded from the server's
    // compose source so every field it shows (categories especially) round-
    // trips instead of being wiped on save. Comments keep the inline form —
    // categories and privacy belong to the thread, not to a reply.
    if (!isComment()) {
      if (editSourceLoading()) return;
      setEditSourceLoading(true);
      // A failed fetch still opens the composer, just seeded from what the
      // card already rendered — degraded, but the user isn't stuck.
      const src = await apiFetchComposeSource(props.post.uuid).catch(() => null);
      setEditSourceLoading(false);
      // Categories only exist in the compose source, so without it we don't know
      // them. Seed `undefined` rather than "" so the composer omits the key on save
      // and the server keeps whatever is stored — seeding "" would delete them all.
      if (!src) toast.error(t("post.edit_source_degraded"));
      setEditSeed({
        body: src?.body || initialBody,
        title: src?.title ?? props.post.title ?? "",
        summary: src?.summary ?? props.post.summary ?? "",
        category: src?.category,
        mimetype: (src?.mimetype as MimeType) ?? "text/bbcode",
      });
      return;
    }

    setEditTitle(props.post.title ?? "");
    setEditBody(initialBody);
    setEditTab("wysiwyg");
    setEditError(null);
    setIsEditing(true);
    // Upgrade to the server's compose source, which collapses [share …]
    // blocks to compact [share=<id>] tags the editor can round-trip. Skip
    // if the user already started typing meanwhile.
    // Body-only upgrade: the inline editor never sends `category`, so a failed
    // fetch here is harmless — it just leaves the already-rendered body in place.
    apiFetchComposeSource(props.post.uuid)
      .then((src) => {
        if (src?.body && editBody() === initialBody) {
          setEditBody(src.body);
        }
      })
      .catch(() => {});
  }

  // Event posts only expose the event_hash (`[event-id]`) in the feed body —
  // the calendar edit endpoint needs the numeric event.id, so resolve it via
  // a lookup scoped to the event's own start/finish (parsed from the same
  // post body). fetchEvents()'s no-range default is "now → +60 days", which
  // misses any event that already ended — asking for the event's own known
  // window instead works for past and future events alike.
  async function startEventEdit(evData: EventData) {
    if (eventEditLoading()) return;
    const nick = auth()?.nick;
    if (!nick) return;
    setEventEditLoading(true);
    try {
      const toDay = (iso: string, deltaDays: number) => {
        const d = new Date(iso.replace(" ", "T") + "Z");
        if (isNaN(d.getTime())) return undefined;
        d.setUTCDate(d.getUTCDate() + deltaDays);
        return d.toISOString().slice(0, 10);
      };
      const start = toDay(evData.start, -1);
      const end = toDay(evData.finish || evData.start, 1);
      const range = start && end ? { start, end } : undefined;
      const events = await fetchEvents(nick, range);
      const found = events.find((e) => e.uri === evData.id);
      if (!found) {
        toast.error(t("post.event_edit_unavailable"));
        return;
      }
      openEvent({ event: found });
    } catch {
      toast.error(t("post.event_edit_failed"));
    } finally {
      setEventEditLoading(false);
    }
  }

  function cancelEdit() {
    setIsEditing(false);
    setEditError(null);
  }

  async function saveEdit() {
    const body = editBody().trim();
    if (!body) return;
    setEditSaving(true);
    setEditError(null);
    try {
      // No `category` key — the inline editor doesn't show categories, and
      // omitting it tells the server to leave the item's own untouched.
      await props.handlers.onEdit?.(props.post.mid, {
        body,
        title: editTitle().trim(),
      });
      setIsEditing(false);
    } catch (e) {
      setEditError(e instanceof Error ? e.message : t("ui.err_save"));
    } finally {
      setEditSaving(false);
    }
  }

  function persistShow(v: boolean) {
    if (v) closedByMid.delete(props.post.mid);
    else closedByMid.add(props.post.mid);
    setOpened(props.post.mid, v);
    setShowComments(v);
  }

  async function toggleComments() {
    if (!showComments() && !commentsLoaded() && totalComments() > 0) {
      persistShow(true);
      setCommentsLoading(true);
      try {
        await props.handlers.onLoadComments(props.post.mid, props.post.uuid);
        setCommentsLoaded(true);
      } finally {
        setCommentsLoading(false);
      }
    } else {
      persistShow(!showComments());
    }
  }

  async function loadMoreComments() {
    if (!props.handlers.onLoadMoreComments || loadingMoreComments()) return;
    setLoadingMoreComments(true);
    try {
      const isRoot = props.rootUuid === undefined;
      const rootUuid = props.rootUuid ?? props.post.uuid;
      await props.handlers.onLoadMoreComments(
        rootUuid, props.post.mid, isRoot, commentsOffset(), commentOrder(),
      );
    } finally {
      setLoadingMoreComments(false);
    }
  }

  // Post view (expandAll) has no "load more" button: a sentinel after the
  // comments loads the next page as it nears the viewport. Re-observing after
  // each page re-runs the check, since a sentinel still on screen after a
  // short page fires no new intersection. A failed load doesn't re-observe,
  // so errors can't loop; scrolling away and back retries.
  function autoLoadMore(el: HTMLElement) {
    const io = new IntersectionObserver((entries) => {
      if (!entries[0].isIntersecting || loadingMoreComments()) return;
      loadMoreComments().then(() => { io.unobserve(el); io.observe(el); }, () => {});
    }, { rootMargin: "200px" });
    io.observe(el);
    onCleanup(() => io.disconnect());
  }

  function handleBodyClick(e: MouseEvent) {
    if (handleBookmarkClick(e)) return;
    if (handleNsfwToggleClick(e)) return;
    if (handleDecryptClick(e)) return;
  }

  // One-time read: the card marks itself seen once, on first sight.
  const atMount = untrack(() => ({
    highlight: !!(props.highlighted && props.compact),
    uuid: props.post.uuid,
    unseen: props.post.flags.includes("unseen"),
    owner: badgeOwner(props.post),
  }));
  onSettled(() => {
    const cleanups: (() => void)[] = [];
    if (atMount.highlight) {
      cleanups.push(scrollHighlightIntoView(cardRef));
    }

    const uuid = atMount.uuid;
    if (!uuid || !atMount.unseen) return () => cleanups.forEach((f) => f());
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting) {
          observer.disconnect();
          markItemSeen(uuid, atMount.owner);
          props.onSeen?.(uuid);
        }
      },
      { threshold: 0.5 },
    );
    observer.observe(cardRef);
    cleanups.push(() => observer.disconnect());
    return () => cleanups.forEach((f) => f());
  });

  // re-measure when the user changes the post-height setting
  createEffect(() => (props.compact || props.seamless ? null : [postHeightPx(), bodyRef()] as const), (at) => {
    if (!at) return;
    untrack(checkBodyOverflow);
    const imgs = at[1]?.querySelectorAll("img");
    imgs?.forEach((img) => {
      if (!img.complete)
        img.addEventListener("load", checkBodyOverflow, { once: true });
    });
  });

  onCleanup(() => {
    if (deleteTimer) clearTimeout(deleteTimer);
  });

  const isRss = () =>
    props.post.authorNetwork === "rss" && !!props.post.permalink;

  async function handleRssImport() {
    if (rssImporting()) return;
    setRssImporting(true);
    try {
      const res = await apiFetch(
        `/spa/search/import?url=${encodeURIComponent(props.post.permalink)}`,
      );
      const body = await res.json();
      if (res.ok && body?.data?.uuid) {
        openPost(body.data.uuid);
      }
    } finally {
      setRssImporting(false);
    }
  }

  async function toggleFolderPicker() {
    const next = !showFolderPicker();
    setShowFolderPicker(next);
    if (!next) return;
    setFolderPickerLoading(true);
    try {
      const [item, all] = await Promise.all([
        apiFetchItemFolders(props.post.uuid),
        fetchFolders(),
      ]);
      setItemFolders(item);
      setAllFolders(all);
    } finally {
      setFolderPickerLoading(false);
    }
  }

  async function toggleFolder(name: string) {
    if (folderSaving()) return;
    const isIn = itemFolders().includes(name);
    setFolderSaving(name);
    try {
      const updated = await apiSaveToFolder(props.post.uuid, name, isIn);
      setItemFolders(updated);
      // Add newly created folder to the all-folders list if not present
      if (!isIn && !allFolders().includes(name)) {
        setAllFolders((prev) => [...prev, name].sort());
      }
    } finally {
      setFolderSaving(null);
    }
  }

  async function addNewFolder() {
    const name = newFolderInput().trim();
    if (!name) return;
    setNewFolderInput("");
    await toggleFolder(name);
  }

  function onLike() {
    props.handlers.onLike(props.post.mid);
  }
  function onDislike() {
    props.handlers.onDislike(props.post.mid);
  }
  // Undoing a repeat is the recovery path, so only the repeat itself confirms.
  const [repeatArmed, confirmRepeat] = createConfirmTap();
  function onRepeat() {
    const fire = () => props.handlers.onRepeat(props.post.mid);
    if (props.post.viewerRepeated) fire(); else confirmRepeat(fire);
  }
  function onStar() {
    props.handlers.onStar?.(props.post.mid);
  }

  async function onRefresh() {
    if (refreshing() || !props.handlers.onRefresh) return;
    setRefreshing(true);
    try {
      await props.handlers.onRefresh(props.post.mid, props.post.uuid);
    } finally {
      setRefreshing(false);
    }
  }

  async function onFollowToggle() {
    if (!props.post.uuid || followPending()) return;
    const next = !following();
    setFollowing(next);
    setFollowPending(true);
    try {
      await (next
        ? apiFollowPost(props.post.uuid)
        : apiUnfollowPost(props.post.uuid));
    } catch {
      setFollowing(!next);
    } finally {
      setFollowPending(false);
    }
  }

  async function toggleStats() {
    if (showStats()) {
      setShowStats(false);
      return;
    }
    setShowStats(true);
    if (statsData()) return;
    setStatsLoading(true);
    try {
      const uuid = encodeURIComponent(props.post.uuid);
      const base = `/spa/item/${uuid}`;
      const [likesRes, dislikesRes, repeatsRes] = await Promise.all([
        fetch(`${base}/likes`, { credentials: "include" }),
        fetch(`${base}/dislikes`, { credentials: "include" }),
        fetch(`${base}/repeats`, { credentials: "include" }),
      ]);
      const parse = async (res: Response): Promise<StatActor[]> => {
        if (!res.ok) return [];
        const data = await res.json();
        const arr = Array.isArray(data)
          ? data
          : (data?.reactions ?? data?.result ?? []);
        return arr.map((a: any) => ({
          name: a.name ?? t("post.unknown"),
          avatar: a.photo ?? undefined,
          url: a.url ?? undefined,
        }));
      };
      const [likes, dislikes, repeats] = await Promise.all([
        parse(likesRes),
        parse(dislikesRes),
        parse(repeatsRes),
      ]);
      setStatsData({ likes, dislikes, repeats });
    } finally {
      setStatsLoading(false);
    }
  }

  async function toggleSource() {
    if (showSource()) {
      setShowSource(false);
      return;
    }
    setShowSource(true);
    if (sourceData()) return;
    setSourceLoading(true);
    try {
      const res = await fetch(`/spa/item-source/${props.post.iid}`, {
        credentials: "include",
      });
      if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
      setSourceData(await res.json());
    } catch (e) {
      setSourceData({ error: String(e) });
    } finally {
      setSourceLoading(false);
    }
  }

  async function toggleDeliveryReport() {
    if (showDeliveryReport()) {
      setShowDeliveryReport(false);
      return;
    }
    setShowDeliveryReport(true);
    if (deliveryReportData()) return;
    setDeliveryReportLoading(true);
    try {
      const res = await fetch(
        `/spa/item/${encodeURIComponent(props.post.uuid)}/delivery`,
        { credentials: "include" },
      );
      if (!res.ok) throw new Error(`${res.status}`);
      const json = await res.json();
      setDeliveryReportData(json?.data ?? []);
    } catch {
      setDeliveryReportData([]);
    } finally {
      setDeliveryReportLoading(false);
    }
  }

  function onDeleteClick() {
    if (!deleteConfirming()) {
      setDeleteConfirming(true);
      deleteTimer = setTimeout(() => setDeleteConfirming(false), 3000);
    } else {
      if (deleteTimer) clearTimeout(deleteTimer);
      setDeleteConfirming(false);
      Promise.resolve(props.host ? props.host.onDelete?.() : props.handlers.onDelete?.(props.post.mid))
        .catch((e) => toast.error(e instanceof Error ? e.message : String(e)));
    }
  }

  // No runtime re-shaping needed: threaded mode fetches a real tree, list
  // mode fetches already-flat comments (children: [] on every node) — see
  // actions-store.ts's loadComments/loadMoreComments.
  const visibleComments = () => props.post.children;

  // When a parent post requests expanding all nested threads, open this one.
  // Uses untrack so manual closes aren't overridden by a re-run of the effect.
  createEffect(() => !!props.expandAll, (expand) => {
    if (expand && !showComments() && !closedByMid.has(props.post.mid)) {
      toggleComments();
    }
  });

  // ── Deep-thread collapse ─────────────────────────────────────────────────
  // Once the chain of expanded replies below a comment runs deeper than
  // collapseAfter() levels, the comment folds into an un-indented one-line
  // stub and its replies take over its indent, so drilling down stops eating
  // width. The card's content is only hidden (not unmounted) so composers
  // and refs survive a fold/unfold.
  // A docked thread is a 26rem panel whatever the viewport says.
  const frame = useContext(ComposerFrameContext);
  const isWideMd = createMediaQuery("(min-width: 768px)");
  const isMd = () => isWideMd() && frame?.mode() !== "dock";
  const collapseAfter = () => (isMd() ? 6 : 3);
  const tooDeep = () => (openVersion(), openDepth(props.post) > collapseAfter());
  const [keepOpen, setKeepOpen] = createSignal(false);
  const autoCollapsed = createMemo(
    () => !!props.compact && !!props.depth && !props.highlighted && !keepOpen() && tooDeep(),
  );
  // An unfold holds only while the chain stays deep; once it shrinks back the
  // card follows the rule again.
  createEffect(() => keepOpen() && !tooDeep(), (drop) => {
    if (drop) setKeepOpen(false);
  });

  // ── Compact (comment) layout ──────────────────────────────────────────────
  if (props.compact) {
    return (
      <div
        ref={cardRef}
        data-mid={props.post.mid}
        class={`hz-comment relative transition-colors duration-500
               ${autoCollapsed() ? "mb-0.5" : `${(props.depth ?? 1) > 1 ? "border-l-2 " : ""}pl-2 wide-md:pl-3 py-2 wide-md:py-2.5 mb-1`}
               ${props.highlighted ? "border-accent bg-accent/5" :  "border-rim/60"}`}
      >
        <Show when={autoCollapsed()}>
          <button
            type="button"
            onClick={() => setKeepOpen(true)}
            title={t("post.expand_collapsed")}
            class="flex items-center gap-1.5 w-full min-w-0 px-1 py-0.5 rounded text-xs text-muted
                   hover:bg-overlay hover:text-txt transition-colors text-left"
          >
            <MdFillUnfold_more size={14} class="shrink-0" />
            <Show
              when={props.post.authorAvatar}
              fallback={<span class="w-4 h-4 rounded-full bg-elevated shrink-0" />}
            >
              <img loading="lazy" decoding="async" src={props.post.authorAvatar} width="16" height="16" class="rounded-full object-cover shrink-0" />
            </Show>
            <span class="font-medium text-txt shrink-0 max-w-[40%] truncate">{props.post.authorName}</span>
            <span class="truncate">{excerptOf(props.post, 80)}</span>
          </button>
        </Show>
        <div class={["hz-comment-inner", { hidden: autoCollapsed() }]}>
        <Show when={isPinned()}>
          <span
            class="absolute top-1 right-1 z-10 flex items-center justify-center w-4 h-4 rounded-full bg-accent text-accent-fg leading-none"
            title={t("post.pinned_indicator")}
          >
            <MdFillPush_pin size={9} />
          </span>
        </Show>
        <Show when={canModerate()}>
          <div class="absolute top-1 right-1 z-10 flex items-center gap-0.5">
            <button
              onClick={onApproveClick}
              disabled={moderating()}
              title={t("directory.approve")}
              class="flex items-center justify-center w-4 h-4 rounded-full bg-accent text-accent-fg leading-none disabled:opacity-50"
            >
              <MdOutlineCheck size={10} />
            </button>
            <button
              onClick={onRejectClick}
              disabled={moderating()}
              title={t("moderate.reject")}
              class="flex items-center justify-center w-4 h-4 rounded-full bg-overlay text-danger-txt leading-none disabled:opacity-50"
            >
              <MdOutlineClose size={10} />
            </button>
          </div>
        </Show>
        <Show when={props.quoted}>
          {(q) => (
            <button
              type="button"
              onClick={() => {
                const el = cardRef.closest("[data-comments]")
                  ?.querySelector<HTMLElement>(`[data-mid="${CSS.escape(q().mid)}"]`);
                if (!el) return;
                el.scrollIntoView({ behavior: "smooth", block: "center" });
                el.classList.add("bg-accent/10");
                setTimeout(() => el.classList.remove("bg-accent/10"), 1500);
              }}
              title={t("messenger.jump_to_message")}
              class="block w-full min-w-0 text-left mb-1.5 pl-2 border-l-2 border-accent/50 text-xs text-muted hover:text-txt transition-colors"
            >
              <span class="block font-semibold truncate">{q().authorName}</span>
              <span class="block truncate">{excerptOf(q(), 120)}</span>
            </button>
          )}
        </Show>
        {/* Compact author header. hz-comment-*: hooks for overlay themes
            (gazette signs a comment like a letter). */}
        <div class="hz-comment-head flex items-start gap-2 min-w-0">
          <AuthorPopover
            name={props.post.authorName}
            avatar={props.post.authorAvatar}
            url={props.post.authorUrl}
            hash={props.post.authorHash}
            address={props.post.authorAddress}
            network={props.post.authorNetwork}
          >
            <Show
              when={props.post.authorAvatar}
              fallback={
                <div
                  class="w-6 h-6 rounded-full bg-gradient-to-br from-accent to-accent-txt
                            shrink-0 flex items-center justify-center text-accent-fg text-[0.625rem] font-bold cursor-pointer"
                >
                  {props.post.authorName?.[0]?.toUpperCase() ?? "?"}
                </div>
              }
            >
              <img loading="lazy" decoding="async"
                src={props.post.authorAvatar}
                width="24"
                height="24"
                class="rounded-full object-cover shrink-0 cursor-pointer"
              />
            </Show>
          </AuthorPopover>
          <div class="flex flex-col min-w-0 flex-1">
            <div class="flex items-center gap-1.5 flex-wrap">
              <Show
                when={
                  props.postAuthorAddress &&
                  props.post.authorAddress === props.postAuthorAddress
                }
              >
                <span
                  class="shrink-0 px-1 py-px rounded text-[0.625rem] font-bold leading-none bg-accent text-accent-fg"
                  title={t("post.op_title")}
                >
                  {t("post.op")}
                </span>
              </Show>
              <a
                href={`/chanview?f=&hash=${encodeURIComponent(props.post.authorHash || props.post.authorUrl)}`}
                class="hz-post-author font-medium text-sm text-txt hover:underline truncate"
              >
                {props.post.authorName}
              </a>
              <Show
                when={
                  props.post.verb && props.post.verb !== "Create" && !isRepeat()
                }
              >
                <span class="text-xs text-muted italic shrink-0">
                  {props.post.verb?.toLowerCase()}
                </span>
              </Show>
              <Show when={isExpired()}>
                <span
                  class="shrink-0 px-1 py-px rounded text-[0.625rem] font-bold leading-none bg-muted/30 text-muted"
                  title={t("post.expired_title")}
                >
                  {t("post.expired_badge")}
                </span>
              </Show>
              <Show when={isExpiring()}>
                <span
                  class="flex items-center gap-0.5 shrink-0 px-1 py-px rounded text-[0.625rem] font-medium leading-none bg-warning/15 text-warning-txt"
                  title={expiresTitle()}
                >
                  <MdOutlineTimer size={10} />
                  <span class="hidden wide:inline">{formatPostDate(props.post.expires!, locale(), "narrow")}</span>
                </span>
              </Show>
              <Show when={isScheduled()}>
                <span
                  class="flex items-center gap-0.5 shrink-0 px-1 py-px rounded text-[0.625rem] font-medium leading-none bg-sky-500/15 text-sky-600 dark:text-sky-400"
                  title={scheduledTitle()}
                >
                  <MdOutlineSchedule size={10} />
                  <span class="hidden wide:inline">{t("post.scheduled_badge")} · {formatPostDate(props.post.created, locale(), "narrow")}</span>
                </span>
              </Show>
              <Show when={isDirectMessage()}>
                <DmBadge />
              </Show>
              <Show when={props.post.location}>
                <span class="flex items-center gap-0.5 min-w-0 text-[0.625rem] text-muted">
                  <MdOutlineLocation_on size={10} class="shrink-0" />
                  <a
                    href={locationHref()}
                    target="_blank"
                    rel="noopener noreferrer"
                    class="truncate max-w-[8rem] hover:underline"
                    innerHTML={props.post.location}
                  />
                </span>
              </Show>
              <span class="flex items-center gap-1 shrink-0 ml-auto">
                <Show when={editedAt()}>
                  {(edited) => (
                    <MdOutlineEdit
                      size={11}
                      class="text-muted shrink-0"
                      title={`${t("post.edited")}: ${new Date(edited() + "Z").toLocaleString(locale())}`}
                    />
                  )}
                </Show>
                <PostDate created={props.post.created} class="text-xs" />
              </span>
            </div>
          </div>
        </div>

        <DmRecipients
          recipients={isDirectMessage() ? props.post.recipients : undefined}
          class="text-xs text-muted pl-8 -mt-0.5 mb-1 truncate"
        />

        {/* Event card (compact) */}
        <Show when={eventData()}>
          {(ev) => <EventCard post={props.post} event={ev()} />}
        </Show>

        {/* Body — no title rendered for comments */}
        <Show
          when={!isEditing()}
          fallback={
            <InlineEditForm
              body={editBody()}
              onBodyChange={setEditBody}
              showTitle={false}
              tab={editTab()}
              onTabChange={setEditTab}
              onSave={saveEdit}
              onCancel={cancelEdit}
              saving={editSaving()}
              error={editError()}
              minHeight="60px"
            />
          }
        >
          <Show when={!eventData()}>
            <div
              ref={setBodyRef}
              class={`hz-comment-body mt-1.5 ${POST_PROSE} text-txt prose-p:my-1 prose-p:leading-snug`}
              innerHTML={renderedBody()}
              onClick={handleBodyClick}
              onMouseUp={handleBodyMouseUp}
            />
          </Show>
        </Show>

        {/* Poll card (compact) — below the body, which holds the question text */}
        <Show when={props.post.poll}>
          {(poll) => <PollCard uuid={props.post.uuid} poll={poll()} />}
        </Show>

        <Show when={(props.post.attachments?.length ?? 0) > 0}>
          <AttachmentList attachments={props.post.attachments!} compact />
        </Show>

        {/* Compact action bar */}
        <div class="hz-comment-actions mt-2 flex items-center gap-0.5 flex-wrap" ref={helpable(() => "composing-posts.reacting_to_posts")}>
          <Show when={canInteract()}>
            <CompactActionBtn
              icon={
                props.post.viewerLiked ? (
                  <MdFillThumb_up size={14} />
                ) : (
                  <MdOutlineThumb_up size={14} />
                )
              }
              count={props.post.likeCount}
              label={t("post.like")}
              onClick={onLike}
              dataKey="post.like"
              active={props.post.viewerLiked}
            />
            <CompactActionBtn
              icon={
                props.post.viewerDisliked ? (
                  <MdFillThumb_down size={14} />
                ) : (
                  <MdOutlineThumb_down size={14} />
                )
              }
              count={props.post.dislikeCount}
              label={t("post.dislike")}
              onClick={onDislike}
              dataKey="post.dislike"
              active={props.post.viewerDisliked}
            />
          </Show>
          <Show when={!isPrivate() && canInteract() && !props.handlers.localThread}>
            <CompactActionBtn
              icon={
                repeatArmed() ? (
                  <MdOutlineCheck size={14} />
                ) : props.post.viewerRepeated ? (
                  <MdFillShare size={14} />
                ) : (
                  <MdOutlineShare size={14} />
                )
              }
              count={props.post.repeatCount}
              label={repeatArmed() ? t("post.repeat_confirm") : t("post.repeat")}
              onClick={onRepeat}
              dataKey="post.repeat"
              active={props.post.viewerRepeated || repeatArmed()}
              armed={repeatArmed()}
            />
          </Show>
          <Show when={canStar()}>
            <IconButton
              label={props.post.viewerStarred ? t("post.unstar") : t("post.star")}
              size="sm"
              pressed={props.post.viewerStarred}
              class={props.post.viewerStarred ? "bg-transparent! text-yellow-500!" : ""}
              data-key="post.star"
              onClick={(e) => { pop(e.currentTarget.firstElementChild, true); onStar(); }}
            >
              <span class="inline-flex">
                <Show
                  when={props.post.viewerStarred}
                  fallback={<MdFillStar_border size={14} />}
                >
                  <MdFillStar size={14} />
                </Show>
              </span>
            </IconButton>
          </Show>
          <Show when={canFolder()}>
            <IconButton
              label={t("post.save_to_folder")}
              class="hz-act-folder"
              size="sm"
              pressed={showFolderPicker() || hasFolders()}
              onClick={toggleFolderPicker}
            >
              <Show when={hasFolders()} fallback={<MdFillFolder_open size={14} />}><MdFillFolder size={14} /></Show>
            </IconButton>
          </Show>


          <Show when={canReactionQueue()}>
            <IconButton
              label={t("moderate.pending_reactions")}
              size="sm"
              pressed={showReactionQueue()}
              onClick={toggleReactionQueue}
            >
              <MdOutlineFlag size={14} />
            </IconButton>
          </Show>

          <Show when={isRss()}>
            <IconButton
              label={t("post.import_post")}
              size="sm"
              onClick={handleRssImport}
              disabled={rssImporting()}
            >
              <MdOutlineCloud_download
                size={14} class={{ "animate-spin": rssImporting() }}
              />
            </IconButton>
          </Show>

          <Show when={totalComments() > 0}>
            <Button
              variant="ghost" size="sm" class="hz-act-replies" onClick={toggleComments}
              aria-label={commentsLabel()} aria-expanded={showComments() ? "true" : "false"}
            >
              <MdFillKeyboard_arrow_down size={14} class={["transition-transform duration-300", { "rotate-180": showComments() }]} />
              <span>{totalComments()}</span>
            </Button>
          </Show>

          {/* spacer keeps the trailing controls right-aligned even when the
              reply button is hidden (comments not allowed) */}
          <span class="ml-auto" />
          <Show when={canInteract() && props.post.canComment !== false}>
            <IconButton label={t("post.reply")} size="sm" class="active:scale-90" data-key="post.reply" onClick={openReply}>
              <MdOutlineReply size={14} />
            </IconButton>
          </Show>
          <Show when={canInteract() && props.post.canComment === false && !isComment()}>
            <span class="p-1 text-muted" role="img" title={t("post.comments_closed")} aria-label={t("post.comments_closed")}>
              <MdOutlineComments_disabled size={14} />
            </span>
          </Show>

          <Menu
            label={t("post.more_actions")}
            class="min-w-[11rem]"
            trigger={(p, open) => (
              <IconButton label={t("post.more_actions")} size="sm" pressed={open()} {...p} data-key="post.menu" ref={[p.ref, helpable(() => "composing-posts.post_menu")]}>
                <MdFillMore_vert size={14} />
              </IconButton>
            )}
          >
            {/* Share — the only entry every viewer gets */}
            <MenuItem
              icon={<MdOutlineShare size={15} />}
              onClick={() => openShare(shareTargetForPost(props.post))}
            >
              {t("share.action")}
            </MenuItem>
            <Show when={canFollow()}>
              <MenuItem
                icon={<Show when={following()} fallback={<MdOutlineNotifications_none size={15} />}><MdFillNotifications size={15} /></Show>}
                class={following() ? "text-accent-txt!" : ""}
                disabled={followPending()}
                onClick={() => onFollowToggle()}
              >
                {following() ? t("post.unfollow") : t("post.follow")}
              </MenuItem>
            </Show>
            <Show
              when={
                props.post.likeCount > 0 ||
                props.post.dislikeCount > 0 ||
                props.post.repeatCount > 0
              }
            >
              <MenuItem
                icon={<MdFillBar_chart size={15} />}
                class={showStats() ? "text-accent-txt!" : ""}
                onClick={() => toggleStats()}
              >
                {t("post.statistics")}
              </MenuItem>
            </Show>
            <Show when={canViewSource()}>
              <MenuItem
                icon={<MdOutlineCode size={15} />}
                class={showSource() ? "text-accent-txt!" : ""}
                onClick={() => toggleSource()}
              >
                {t("post.view_source")}
              </MenuItem>
            </Show>
            <Show when={!!props.post.permalink}>
              <MenuItem
                icon={<BiRegularLinkExternal size={15} />}
                href={zrl(props.post.permalink)}
                target="_blank"
                rel="noopener noreferrer"
              >
                {t("post.original")}
              </MenuItem>
            </Show>
            <Show when={canDeliveryReport()}>
              <MenuItem
                icon={<MdOutlineSend size={15} />}
                class={showDeliveryReport() ? "text-accent-txt!" : ""}
                onClick={() => toggleDeliveryReport()}
              >
                {t("post.delivery_report")}
              </MenuItem>
            </Show>
            <Show when={canAddToCalendar()}>
              <MenuItem
                icon={<MdOutlineEvent size={15} />}
                disabled={addingToCal()}
                onClick={addToCalendar}
              >
                {t("post.add_to_calendar")}
              </MenuItem>
            </Show>
            <Show when={canPin()}>
              <MenuItem
                icon={<Show when={isPinned()} fallback={<MdOutlinePush_pin size={15} />}><MdFillPush_pin size={15} /></Show>}
                onClick={onPinClick}
              >
                {isPinned() ? t("post.unpin") : t("post.pin")}
              </MenuItem>
            </Show>
            <Show when={canEdit()}>
              <MenuItem icon={<MdOutlineEdit size={15} />} onClick={startEdit}>{t("post.edit")}</MenuItem>
            </Show>
            <Show when={canDelete()}>
              <MenuItem
                icon={<MdOutlineDelete size={15} />}
                danger={deleteConfirming()}
                keepOpen={!deleteConfirming()}
                onClick={onDeleteClick}
              >
                {deleteConfirming() ? deleteConfirmLabel() : deleteLabel()}
              </MenuItem>
            </Show>
          </Menu>
        </div>

        <Show when={replyOpen() && props.post.iid && props.post.profileUid}>
          <div class="animate-hz-reveal">
          <CommentComposer
            parentUuid={props.post.uuid}
            profileUid={props.post.profileUid!}
            initialBody={replyQuote() || undefined}
            onSubmitted={(body, created) => {
              props.handlers.onComment(
                props.post.mid,
                body,
                props.post.authorName,
                props.post.authorAvatar,
                created,
              );
              setReplyOpen(false);
              persistShow(true);
            }}
          />
          </div>
        </Show>
        <Show when={showStats()}>
          <PostStats loading={statsLoading()} data={statsData()} />
        </Show>
        <Show when={showSource()}>
          <PostSource loading={sourceLoading()} data={sourceData()} />
        </Show>
        <Show when={showDeliveryReport()}>
          <DeliveryReport
            loading={deliveryReportLoading()}
            data={deliveryReportData()}
          />
        </Show>
        <Show when={showFolderPicker()}>
          <FolderPicker
            loading={folderPickerLoading()}
            itemFolders={itemFolders()}
            allFolders={allFolders()}
            saving={folderSaving()}
            newInput={newFolderInput()}
            onSetInput={setNewFolderInput}
            onToggle={toggleFolder}
            onAdd={addNewFolder}
          />
        </Show>
        <Show when={showReactionQueue()}>
          <PendingReactionsPanel
            loading={reactionQueueLoading()}
            items={reactionQueue()}
            busy={reactionQueueBusy()}
            onApprove={(iid) => resolveQueuedReaction(iid, true)}
            onReject={(iid) => resolveQueuedReaction(iid, false)}
          />
        </Show>
        </div>
        <Show when={commentsLoading()}>
          <div class="mt-2 ml-2 text-xs text-muted animate-pulse">
            {t("post.loading_comments")}
          </div>
        </Show>
        <CommentThread
          comments={visibleComments()}
          show={showComments() && !commentsLoading()}
          handlers={props.handlers}
          highlightUuid={props.highlightUuid}
          postAuthorAddress={
            props.postAuthorAddress ?? props.post.authorAddress
          }
          expandAll={props.expandAll}
          rootUuid={props.rootUuid ?? props.post.uuid}
          depth={(props.depth ?? 0) + 1}
          flush={autoCollapsed()}
        />
        <Show when={showComments() && props.post.hasMoreComments && props.handlers.onLoadMoreComments}>
          <Show
            when={!props.expandAll}
            fallback={
              <div ref={autoLoadMore} class="flex justify-center py-2 text-muted">
                <Show when={loadingMoreComments()}><MdOutlineRefresh size={13} class="animate-spin" /></Show>
              </div>
            }
          >
            <div class="flex justify-center mt-2">
              <Button variant="ghost" size="sm" onClick={loadMoreComments} disabled={loadingMoreComments()}>
                <Show when={!loadingMoreComments()} fallback={<MdOutlineRefresh size={13} class="animate-spin" />}><MdFillKeyboard_arrow_down size={13} /></Show>
                {loadingMoreComments() ? t("post.loading") : t("post.load_more_comments")}
              </Button>
            </div>
          </Show>
        </Show>
      </div>
    );
  }

  // ── Full (main post) layout ───────────────────────────────────────────────
  return (
    <div
      ref={cardRef}
      // data-uuid: lets a theme's keyboard shortcuts open the focused post.
      data-uuid={props.post.uuid}
      data-audience={audienceOf(props.post)}
      class={
        (props.host
          ? "hz-discussion relative"
          : props.seamless
          ? "hz-post-detail hz-glass-clear relative bg-surface p-3 wide-md:p-5"
          : "hz-post relative bg-surface border border-rim rounded-2xl p-3 wide-md:p-5 mb-4 shadow-sm hover:shadow-md transition-shadow duration-200") +
        // Flat (unthreaded) reply: same card, with an accent rail down its left edge.
        (isFlatReply() && !props.seamless && !props.split ? " border-l-4 border-l-accent/50" : "") +
        (props.split ? " grid grid-cols-[minmax(0,3fr)_minmax(0,2fr)] h-full !p-0" : "")
      }
    >
      {/* Post column — with `split`, the post and its comments scroll independently. */}
      <div
        data-col="post"
        tabindex={props.split ? -1 : undefined}
        class={props.split ? "min-h-0 overflow-y-auto p-5 focus:outline-none" : undefined}
      >
      <Show when={!props.host}>
      {/* Header. hz-post-*: hooks for overlay themes (gazette's byline). */}
      <div class="hz-post-head flex items-start gap-3">
        <AuthorPopover
          name={props.post.authorName}
          avatar={props.post.authorAvatar}
          url={props.post.authorUrl}
          hash={props.post.authorHash}
          address={props.post.authorAddress}
          network={props.post.authorNetwork}
        >
          <Show
            when={props.post.authorAvatar}
            fallback={
              <div
                class={["hz-post-avatar rounded-full bg-gradient-to-br from-accent to-accent-txt\n                          shrink-0 flex items-center justify-center text-accent-fg font-bold ring-1 ring-rim\n                          cursor-pointer", { "w-11 h-11 text-sm": !isFlatReply(), "w-6 h-6 text-[0.625rem]": isFlatReply() }]}
              >
                {props.post.authorName?.[0]?.toUpperCase() ?? "?"}
              </div>
            }
          >
            {/* A flat (unthreaded) reply takes the comment avatar size. */}
            <img loading="lazy" decoding="async"
              src={props.post.authorAvatar}
              width={isFlatReply() ? 24 : 44}
              height={isFlatReply() ? 24 : 44}
              class="hz-post-avatar rounded-full object-cover ring-1 ring-rim cursor-pointer"
            />
          </Show>
        </AuthorPopover>
        <div class="hz-post-by flex flex-col min-w-0">
          <div class="flex items-center gap-1.5 flex-wrap">
            {/* Padlock on private items — classic's lockview (conv_item.tpl:83) */}
            <Show when={isPrivate() && props.post.iid && auth()?.isLocal}>
              <LockviewPopover type="item" id={props.post.iid!} size={12} />
            </Show>
            <a
              href={`/chanview?f=&hash=${encodeURIComponent(props.post.authorHash || props.post.authorUrl)}`}
              class="hz-post-author font-semibold text-txt hover:underline truncate"
            >
              {props.post.authorName}
            </a>
            <Show when={props.post.via}>
              <div class="hz-post-via flex items-center gap-1">
                <MdFillShare size={12} class="text-muted shrink-0" />
                <span class="text-xs text-muted">{t("post.via")}</span>
                <a
                  href={`/chanview?f=&hash=${encodeURIComponent(props.post.via!.hash || props.post.via!.url)}`}
                  class="text-xs text-muted hover:underline font-medium"
                >
                  {props.post.via!.name}
                </a>
              </div>
            </Show>
          </div>
          <Show when={authorAddressLabel()}>
            <div class="flex items-center gap-1.5">
              <span class="hz-post-address text-xs text-muted truncate">{authorAddressLabel()}</span>
              <PlatformIcon url={props.post.authorUrl} network={props.post.authorNetwork} size={12} />
            </div>
          </Show>
          <DmRecipientsPC recipients={isDirectMessage() ? props.post.recipients : undefined} />
          <Show when={props.post.location}>
            <div class="flex items-center gap-1.5">
              <span class="flex items-center gap-0.5 min-w-0 text-sm text-muted">
                <MdOutlineLocation_on size={14} class="shrink-0" />
                <Show
                  when={locationHref()}
                  fallback={
                    <span
                      class="truncate max-w-[12rem] [&_a]:hover:underline"
                      innerHTML={props.post.location}
                    />
                  }
                >
                  <a
                    href={locationHref()}
                    target="_blank"
                    rel="noopener noreferrer"
                    class="truncate max-w-[12rem] hover:underline"
                    innerHTML={props.post.location}
                  />
                </Show>
              </span>
            </div>
          </Show>
        </div>

        <div class="hz-post-when ml-auto flex items-center gap-2 shrink-0 flex-wrap justify-end">
          <Show when={isPinned()}>
            <span
              class="flex items-center justify-center w-6 h-6 rounded-full bg-accent text-accent-fg leading-none"
              title={t("post.pinned_indicator")}
            >
              <MdFillPush_pin size={13} />
            </span>
          </Show>
          <Show when={isFlatReply()}>
            <span
              class="flex items-center gap-1 px-2 py-0.5 rounded-full text-[0.625rem] font-bold bg-accent-muted/40 text-muted leading-none"
              title={t("post.reply_indicator")}
            >
              <MdOutlineReply size={11} />
              <span class="hidden wide:inline">{t("post.reply_badge")}</span>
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
              <span class="hidden wide:inline">{formatPostDate(props.post.expires!, locale(), "narrow")}</span>
            </span>
          </Show>
          <Show when={isScheduled()}>
            <span
              class="flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[0.625rem] font-bold bg-sky-500/15 text-sky-600 dark:text-sky-400 leading-none"
              title={scheduledTitle()}
            >
              <MdOutlineSchedule size={11} />
              <span class="hidden wide:inline">{t("post.scheduled_badge")} · {formatPostDate(props.post.created, locale(), "narrow")}</span>
            </span>
          </Show>
          <Show when={isDirectMessage()}>
            <DmBadge size="md" />
          </Show>
          <UnseenBadge post={props.post} />
          <span class="flex items-center gap-1">
            <Show when={editedAt()}>
              {(edited) => (
                <MdOutlineEdit
                  size={12}
                  class="text-muted shrink-0"
                  title={`${t("post.edited")}: ${new Date(
                    edited() + "Z",
                  ).toLocaleString(locale())}`}
                />
              )}
            </Show>
            <PostDate created={props.post.created} class="text-sm" />
          </span>
        </div>
      </div>

      <Show
        when={!isEditing()}
        fallback={
          <InlineEditForm
            body={editBody()}
            onBodyChange={setEditBody}
            title={editTitle()}
            onTitleChange={setEditTitle}
            showTitle={!!props.post.title}
            tab={editTab()}
            onTabChange={setEditTab}
            onSave={saveEdit}
            onCancel={cancelEdit}
            saving={editSaving()}
            error={editError()}
            minHeight="100px"
          />
        }
      >
        {/* Title */}
        <Show when={props.post.title}>
          <div
            class="hz-post-title mt-6 text-lg font-bold tracking-tight text-txt leading-snug break-words
                   [&_a]:text-accent-txt [&_img]:inline"
            innerHTML={DOMPurify.sanitize(props.post.title!)}
            onClick={handleBodyClick}
          />
        </Show>

        {/* Event card */}
        <Show when={eventData()}>
          {(ev) => <EventCard post={props.post} event={ev()} />}
        </Show>

        {/* Body — hidden for pure event posts (body is just BBCode tags).
            Polls keep theirs: it's the question text the author typed. */}
        <Show when={!eventData()}>
          <div class="relative mt-4">
            <div
              class="overflow-hidden transition-[max-height] duration-300 ease-in-out"
              style={{
                "max-height":
                  props.seamless || bodyExpanded() || !bodyOverflows()
                    ? "none"
                    : `${postHeightPx()}px`,
              }}
            >
              <div
                ref={setBodyRef}
                // hz-post-title / hz-post-body: hooks for overlay themes (gazette's lead story).
                class={`hz-post-body prose-code:break-all ${POST_PROSE} text-txt`}
                data-short={isShort(renderedBody()) ? "" : undefined}
                data-lead={opensWithMedia(renderedBody()) ? "" : undefined}
                innerHTML={renderedBody()}
                onClick={handleBodyClick}
                onMouseUp={handleBodyMouseUp}
              />
            </div>
            <Show when={!props.seamless && bodyOverflows() && !bodyExpanded()}>
              <div
                class="absolute bottom-0 left-0 right-0 h-16 bg-gradient-to-t from-surface to-transparent flex items-end justify-center pb-1"
                onClick={(e) => {
                  e.stopPropagation();
                  setBodyExpanded(true);
                }}
              >
                <button
                  data-key="post.reveal"
                  class="hz-post-more flex items-center gap-1 text-xs text-accent hover:text-accent-txt
                         bg-overlay/90 px-2 py-0.5 rounded-lg border border-accent/50 transition-colors"
                >
                  <MdOutlineExpand_more class="w-3 h-3" />
                  {t("ui.show_more")}
                </button>
              </div>
            </Show>
          </div>
          <Show when={!props.seamless && bodyOverflows() && bodyExpanded()}>
            <button
              class="flex items-center justify-center gap-1 text-xs text-accent hover:text-accent-txt mt-1 w-full transition-colors"
              onClick={(e) => {
                e.stopPropagation();
                setBodyExpanded(false);
              }}
            >
              <MdOutlineExpand_less class="w-3 h-3" />
              {t("ui.show_less")}
            </button>
          </Show>
        </Show>
      </Show>

      {/* Poll card — below the body, which holds the question text */}
      <Show when={props.post.poll}>
        {(poll) => <PollCard uuid={props.post.uuid} poll={poll()} />}
      </Show>

      <Show when={(props.post.attachments?.length ?? 0) > 0}>
        <AttachmentList attachments={props.post.attachments!} />
      </Show>

      {/* Categories — thread-tops only; categories belong to the thread, not a reply */}
      <Show when={!isComment() && (props.post.categories?.length ?? 0) > 0}>
        <div class="mt-3 flex flex-wrap items-center gap-1">
          <For each={props.post.categories}>
            {(cat) => (
              <Show
              when={categoryNick()}
              fallback={
                <Badge>{cat}</Badge>
              }
            >
              <a
                href={`/channel/${categoryNick()}?cat=${encodeURIComponent(cat)}`}
                class="px-1.5 py-0.5 rounded bg-elevated text-xs text-txt hover:bg-rim"
              >
                {cat}
              </a>
            </Show>
            )}
          </For>
        </div>
      </Show>

      </Show>

      {/* Action bar */}
      <div class="hz-post-actions mt-4 pt-3 border-t border-rim flex flex-wrap items-center gap-0.5 wide:gap-1" ref={helpable(() => "composing-posts.reacting_to_posts")}>
        {/* ── Like / Dislike / Star / Repeat ── */}
        <Show when={canInteract()}>
          <ActionBtn
            icon={
              props.post.viewerLiked ? (
                <MdFillThumb_up size={17} />
              ) : (
                <MdOutlineThumb_up size={17} />
              )
            }
            count={props.post.likeCount}
            label={t("post.like")}
            onClick={onLike}
              dataKey="post.like"
            active={props.post.viewerLiked}
            activeClass="text-accent"
          />
          <ActionBtn
            icon={
              props.post.viewerDisliked ? (
                <MdFillThumb_down size={17} />
              ) : (
                <MdOutlineThumb_down size={17} />
              )
            }
            count={props.post.dislikeCount}
            label={t("post.dislike")}
            onClick={onDislike}
              dataKey="post.dislike"
            active={props.post.viewerDisliked}
            activeClass="text-accent"
          />
        </Show>
        <Show when={!isPrivate() && canInteract() && !props.handlers.localThread}>
          <ActionBtn
            icon={
              repeatArmed() ? (
                <MdOutlineCheck size={17} />
              ) : props.post.viewerRepeated ? (
                <MdFillShare size={17} />
              ) : (
                <MdOutlineShare size={17} />
              )
            }
            count={props.post.repeatCount}
            label={repeatArmed() ? t("post.repeat_confirm") : t("post.repeat")}
            onClick={onRepeat}
              dataKey="post.repeat"
            active={props.post.viewerRepeated || repeatArmed()}
            armed={repeatArmed()}
            activeClass="text-accent"
          />
        </Show>
        {/* An article's or card's own way to spread it, where a post has repeat. */}
        <Show when={props.host}>
          {(host) => (
            <IconButton label={t("share.action")} class="hz-act-share" onClick={() => host().onShare()}>
              <MdOutlineShare size={17} />
            </IconButton>
          )}
        </Show>
        <Show when={canStar()}>
          <IconButton
            label={props.post.viewerStarred ? t("post.unstar") : t("post.star")}
            size="sm"
            pressed={props.post.viewerStarred}
            class={props.post.viewerStarred ? "bg-transparent! text-yellow-500!" : ""}
            data-key="post.star"
              onClick={(e) => { pop(e.currentTarget.firstElementChild, true); onStar(); }}
          >
            <span class="inline-flex">
              <Show
                when={props.post.viewerStarred}
                fallback={<MdFillStar_border size={17} />}
              >
                <MdFillStar size={17} />
              </Show>
            </span>
          </IconButton>
        </Show>
        <Show when={canFolder()}>
          <IconButton
            label={t("post.save_to_folder")}
            class="hz-act-folder"
            pressed={showFolderPicker() || hasFolders()}
            onClick={toggleFolderPicker}
          >
            <Show when={hasFolders()} fallback={<MdFillFolder_open size={17} />}><MdFillFolder size={17} /></Show>
          </IconButton>
        </Show>


        <Show when={canReactionQueue()}>
          <IconButton
            label={t("moderate.pending_reactions")}
            pressed={showReactionQueue()}
            onClick={toggleReactionQueue}
          >
            <MdOutlineFlag size={17} />
          </IconButton>
        </Show>

        {/* ── Comments + thread controls group ── */}
        <Show when={totalComments() > 0}>
          <Button
            variant="ghost"
            size="sm"
            class="hz-act-comments wide:gap-1.5 wide:px-3"
            onClick={toggleComments}
            // Split layout pins comments in their own column from lg up: count only, no toggle.
            disabled={props.split}
            title={t("post.toggle_comments")}
            aria-label={commentsLabel()}
            aria-expanded={props.split ? undefined : showComments() ? "true" : "false"}
          >
            <MdFillKeyboard_arrow_down size={17} class={["hidden wide:block transition-transform duration-300", { "!hidden": props.split, "rotate-180": showComments() }]} />
            <MdFillChat size={15} />
            <span>{totalComments()}</span>
          </Button>
        </Show>

        {/* ── Reply / View in context (pushes to right; spacer keeps alignment when hidden) ── */}
        <span class="ml-auto" />
        <Show when={canInteract() && props.post.canComment !== false}>
          <Show
            when={isFlatReply() && props.onViewContext}
            fallback={
              <IconButton label={t("post.reply")} class="active:scale-90" data-key="post.reply" onClick={openReply}>
                <MdOutlineReply size={17} />
              </IconButton>
            }
          >
            <IconButton label={t("post.view_in_context")} onClick={props.onViewContext}>
              <MdOutlineVisibility size={17} />
            </IconButton>
          </Show>
        </Show>
        {/* Closed to the viewer (comment policy, closed date, owner perms) — say so
            rather than silently dropping the reply button */}
        <Show when={canInteract() && props.post.canComment === false && !isComment()}>
          <span class="p-2 text-muted" role="img" title={t("post.comments_closed")} aria-label={t("post.comments_closed")}>
            <MdOutlineComments_disabled size={17} />
          </span>
        </Show>

        {/* ── More actions dropdown (vertical three dots, after Reply) ── */}
        <Menu
          label={t("post.more_actions")}
          class="min-w-[11rem]"
          trigger={(p, open) => (
            <IconButton label={t("post.more_actions")} pressed={open()} {...p} data-key="post.menu" ref={[p.ref, helpable(() => "composing-posts.post_menu")]}>
              <MdFillMore_vert size={18} />
            </IconButton>
          )}
        >
          {/* Share — the only entry every viewer gets (a host shows it in the row) */}
          <Show when={!props.host}>
            <MenuItem
              icon={<MdOutlineShare size={15} />}
              onClick={() => openShare(shareTargetForPost(props.post))}
            >
              {t("share.action")}
            </MenuItem>
          </Show>
          <Show when={canFollow()}>
            <MenuItem
              icon={<Show when={following()} fallback={<MdOutlineNotifications_none size={15} />}><MdFillNotifications size={15} /></Show>}
              class={following() ? "text-accent-txt!" : ""}
              disabled={followPending()}
              onClick={() => onFollowToggle()}
            >
              {following() ? t("post.unfollow") : t("post.follow")}
            </MenuItem>
          </Show>
          <Show
            when={
              props.post.likeCount > 0 ||
              props.post.dislikeCount > 0 ||
              props.post.repeatCount > 0
            }
          >
            <MenuItem
              icon={<MdFillBar_chart size={15} />}
              class={showStats() ? "text-accent-txt!" : ""}
              onClick={() => toggleStats()}
            >
              {t("post.statistics")}
            </MenuItem>
          </Show>
          <Show when={canViewSource()}>
            <MenuItem
              icon={<MdOutlineCode size={15} />}
              class={showSource() ? "text-accent-txt!" : ""}
              onClick={() => toggleSource()}
            >
              {t("post.view_source")}
            </MenuItem>
          </Show>
          <Show when={!!props.post.permalink}>
            <MenuItem
              icon={<BiRegularLinkExternal size={15} />}
              href={zrl(props.post.permalink)}
              target="_blank"
              rel="noopener noreferrer"
            >
              {t("post.original")}
            </MenuItem>
          </Show>
          <Show when={isRss()}>
            <MenuItem
              icon={<MdOutlineCloud_download size={15} class={{ "animate-spin": rssImporting() }} />}
              disabled={rssImporting()}
              onClick={() => handleRssImport()}
            >
              {t("post.import")}
            </MenuItem>
          </Show>
          <Show when={!!props.handlers.onRefresh}>
            <MenuItem
              icon={<MdOutlineRefresh size={15} class={refreshing() ? "animate-spin" : ""} />}
              disabled={refreshing()}
              onClick={() => onRefresh()}
            >
              {t("post.refresh")}
            </MenuItem>
          </Show>
          <Show when={canDeliveryReport()}>
            <MenuItem
              icon={<MdOutlineSend size={15} />}
              class={showDeliveryReport() ? "text-accent-txt!" : ""}
              onClick={() => toggleDeliveryReport()}
            >
              {t("post.delivery_report")}
            </MenuItem>
          </Show>
          <Show when={canAddToCalendar()}>
            <MenuItem
              icon={<MdOutlineEvent size={15} />}
              disabled={addingToCal()}
              onClick={addToCalendar}
            >
              {t("post.add_to_calendar")}
            </MenuItem>
          </Show>
          <Show when={canPin()}>
            <MenuItem
              icon={<Show when={isPinned()} fallback={<MdOutlinePush_pin size={15} />}><MdFillPush_pin size={15} /></Show>}
              onClick={onPinClick}
            >
              {isPinned() ? t("post.unpin") : t("post.pin")}
            </MenuItem>
          </Show>
          <Show when={canEdit()}>
            <MenuItem icon={<MdOutlineEdit size={15} />} onClick={startEdit}>{t("post.edit")}</MenuItem>
          </Show>
          {props.host?.menu}
          <Show when={canDelete()}>
            <MenuItem
              icon={<MdOutlineDelete size={15} />}
              danger={deleteConfirming()}
              keepOpen={!deleteConfirming()}
              onClick={onDeleteClick}
            >
              {deleteConfirming() ? deleteConfirmLabel() : deleteLabel()}
            </MenuItem>
          </Show>
        </Menu>
      </div>


      <Show when={showStats()}>
        <PostStats loading={statsLoading()} data={statsData()} />
      </Show>
      <Show when={showSource()}>
        <PostSource loading={sourceLoading()} data={sourceData()} />
      </Show>
      <Show when={showDeliveryReport()}>
        <DeliveryReport
          loading={deliveryReportLoading()}
          data={deliveryReportData()}
        />
      </Show>
      <Show when={showFolderPicker()}>
        <FolderPicker
          loading={folderPickerLoading()}
          itemFolders={itemFolders()}
          allFolders={allFolders()}
          saving={folderSaving()}
          newInput={newFolderInput()}
          onSetInput={setNewFolderInput}
          onToggle={toggleFolder}
          onAdd={addNewFolder}
        />
      </Show>
      <Show when={showReactionQueue()}>
        <PendingReactionsPanel
          loading={reactionQueueLoading()}
          items={reactionQueue()}
          busy={reactionQueueBusy()}
          onApprove={(iid) => resolveQueuedReaction(iid, true)}
          onReject={(iid) => resolveQueuedReaction(iid, false)}
        />
      </Show>

      <Show when={props.split}>{props.footer}</Show>
      </div>
      <div class={props.split ? "flex flex-col min-h-0 border-l border-rim" : undefined}>
      <div
        data-col="comments"
        tabindex={props.split ? -1 : undefined}
        class={props.split ? "flex-1 min-h-0 overflow-y-auto p-5 focus:outline-none" : undefined}
      >
      <Show when={replyOpen() && props.post.iid && props.post.profileUid}>
        <div ref={replyBoxRef} class="animate-hz-reveal">
        <CommentComposer
          parentUuid={props.post.uuid}
          profileUid={props.post.profileUid!}
          initialBody={replyQuote() || undefined}
          onSubmitted={(body, created) => {
            props.handlers.onComment(
              props.post.mid,
              body,
              props.post.authorName,
              props.post.authorAvatar,
              created,
            );
            setReplyOpen(false);
            persistShow(true);
          }}
        />
        </div>
      </Show>
      {/* Its own short column now, so the banner reads best at the top. */}
      <Show when={props.split}>{props.contextBanner}</Show>
      <Show when={editSeed()}>
        {(seed) => (
          <PostComposer
            open={true}
            onClose={() => setEditSeed(null)}
            profileUid={props.post.profileUid ?? auth()?.uid ?? 0}
            scopeKey={`post:edit:${props.post.uuid}`}
            initialBody={seed().body}
            initialTitle={seed().title}
            initialSummary={seed().summary}
            initialCategory={seed().category}
            initialMimetype={seed().mimetype}
            editUuid={props.post.uuid}
            onSubmitEdit={(fields) =>
              props.handlers.onEdit!(props.post.mid, fields)
            }
          />
        )}
      </Show>
      <Show when={commentsLoading()}>
        <div class="mt-3 text-sm text-muted animate-pulse">
          {t("post.loading_comments")}
        </div>
      </Show>
      <Show when={props.split && totalComments() === 0 && !commentsLoading()}>
        <EmptyState>{t("post.no_comments")}</EmptyState>
      </Show>
      <CommentThread
        comments={visibleComments()}
        show={showComments() && !commentsLoading()}
        handlers={props.handlers}
        highlightUuid={props.highlightUuid}
        postAuthorAddress={props.post.authorAddress}
        expandAll={props.expandAll}
        rootUuid={props.rootUuid ?? props.post.uuid}
      />
      <Show when={showComments() && props.post.hasMoreComments && props.handlers.onLoadMoreComments}>
        <Show
          when={!props.expandAll}
          fallback={
            <div ref={autoLoadMore} class="flex justify-center py-2 text-muted">
              <Show when={loadingMoreComments()}><MdOutlineRefresh size={14} class="animate-spin" /></Show>
            </div>
          }
        >
          <div class="flex justify-center mt-2">
            <Button variant="ghost" size="sm" onClick={loadMoreComments} disabled={loadingMoreComments()}>
              <Show when={!loadingMoreComments()} fallback={<MdOutlineRefresh size={14} class="animate-spin" />}><MdFillKeyboard_arrow_down size={14} /></Show>
              {loadingMoreComments() ? t("post.loading") : t("post.load_more_comments")}
            </Button>
          </div>
        </Show>
      </Show>
      <Show when={!props.split}>{props.contextBanner}</Show>
      <Show when={!props.split}>{props.footer}</Show>
      </div>
      </div>
    </div>
  );
}

interface StatActor {
  name: string;
  avatar?: string;
  url?: string;
}

function StatActorChip(props: { actor: StatActor }) {
  return (
    <a
      href={props.actor.url}
      target="_blank"
      rel="noopener noreferrer"
      class="flex items-center gap-1.5 px-2 py-1 rounded-full bg-overlay hover:bg-rim transition-colors text-xs text-txt"
      title={props.actor.name}
    >
      <Show
        when={props.actor.avatar}
        fallback={
          <div class="w-5 h-5 rounded-full bg-gradient-to-br from-accent to-accent-txt shrink-0 flex items-center justify-center text-accent-fg text-[0.5625rem] font-bold">
            {props.actor.name?.[0]?.toUpperCase() ?? "?"}
          </div>
        }
      >
        <Avatar src={props.actor.avatar} size={5} />
      </Show>
      <span class="max-w-[8rem] truncate">{props.actor.name}</span>
    </a>
  );
}

function PostStats(props: {
  loading: boolean;
  data: {
    likes: StatActor[];
    dislikes: StatActor[];
    repeats: StatActor[];
  } | null;
}) {
  const { t } = useI18n();
  // Unique per card: several post cards can have their statistics open at once.
  const tabsId = createUniqueId();
  type StatTab = "likes" | "dislikes" | "repeats";
  // Only categories with activity get a tab; all empty falls back to "no activity".
  const tabs = () => {
    const d = props.data;
    if (!d) return [] as { value: StatTab; label: string; count: number }[];
    return (
      [
        { value: "likes" as const, label: t("post.likes"), count: d.likes.length },
        {
          value: "dislikes" as const,
          label: t("post.dislikes"),
          count: d.dislikes.length,
        },
        {
          value: "repeats" as const,
          label: t("post.repeats"),
          count: d.repeats.length,
        },
      ] satisfies { value: StatTab; label: string; count: number }[]
    ).filter((tab) => tab.count > 0);
  };

  const [tab, setTab] = createSignal<StatTab>("likes");

  // The data arrives after the panel opens, and a refresh can drop the category
  // currently selected — always land on the first one that still has activity.
  createEffect(() => tabs()[0]?.value, (first) => {
    if (first) setTab(first);
  });

  const actors = () => {
    const d = props.data;
    if (!d) return [];
    return d[tab()] ?? [];
  };

  return (
    <div class="animate-hz-reveal mt-3 pt-3 border-t border-rim text-sm">
      <Show when={props.loading}>
        <div class="text-xs text-muted animate-pulse">{t("post.loading")}</div>
      </Show>
      <Show when={!props.loading && props.data}>
        <Show
          when={tabs().length > 0}
          fallback={
            <div class="text-xs text-muted">{t("post.no_activity")}</div>
          }
        >
          <Tabs
            id={tabsId}
            variant="underline"
            class="mb-3 border-b border-rim"
            label={t("post.post_statistics")}
            value={tab()}
            onChange={setTab}
            items={tabs()}
          />
          <TabPanel tabs={tabsId} value={tab()} class="flex flex-wrap gap-1.5">
            <For each={actors()}>{(a) => <StatActorChip actor={a} />}</For>
          </TabPanel>
        </Show>
      </Show>
    </div>
  );
}

interface ItemSourceResponse {
  id: number;
  mid: string;
  uuid: string;
  plink: string;
  llink: string;
  cached: boolean;
  source: unknown;
  error?: string;
}

function PostSource(props: { loading: boolean; data: unknown }) {
  const { t } = useI18n();
  const typed = () => props.data as ItemSourceResponse | null;
  return (
    <div class="animate-hz-reveal mt-3 pt-3 border-t border-rim text-xs">
      <Show when={props.loading}>
        <div class="text-muted animate-pulse">{t("post.loading_source")}</div>
      </Show>
      <Show when={!props.loading && typed()?.error}>
        <div class="text-danger-txt">{typed()!.error}</div>
      </Show>
      <Show when={!props.loading && typed() && !typed()?.error}>
        <div class="flex flex-wrap gap-x-4 gap-y-0.5 mb-2 text-muted font-mono">
          <span>
            id: <span class="text-txt">{typed()!.id}</span>
          </span>
          <span>
            uuid: <span class="text-txt">{typed()!.uuid}</span>
          </span>
          <span>
            {typed()!.cached ? t("post.cached") : t("post.generated")}
          </span>
          <a
            href={typed()!.plink}
            target="_blank"
            rel="noopener noreferrer"
            class="text-accent hover:underline"
          >
            plink
          </a>
          <a
            href={typed()!.llink}
            target="_blank"
            rel="noopener noreferrer"
            class="text-accent hover:underline"
          >
            llink
          </a>
        </div>
        <pre class="bg-overlay rounded-lg p-3 overflow-x-auto max-h-96 text-txt font-mono whitespace-pre-wrap break-all leading-relaxed">
          {JSON.stringify(typed()!.source, null, 2)}
        </pre>
      </Show>
    </div>
  );
}

type Translate = ReturnType<typeof useI18n>["t"];

function reactionVerbLabel(item: PendingItem, t: Translate): string {
  if (item.verb === "Dislike") return t("moderate.requested_to_dislike");
  if (item.verb === "Announce") return t("moderate.requested_to_repeat");
  return t("moderate.requested_to_like");
}

function PendingReactionsPanel(props: {
  loading: boolean;
  items: PendingItem[];
  busy: number | null;
  onApprove: (iid: number) => void;
  onReject: (iid: number) => void;
}) {
  const { t } = useI18n();

  return (
    <div class="animate-hz-reveal mt-3 pt-3 border-t border-rim">
      <Show when={props.loading}>
        <div class="space-y-2">
          <For each={Array(2)}>
            {() => <div class="h-8 rounded-lg bg-overlay animate-pulse" />}
          </For>
        </div>
      </Show>
      <Show when={!props.loading}>
        <Show
          when={props.items.length > 0}
          fallback={
            <p class="text-xs text-muted">{t("moderate.pending_reactions_empty")}</p>
          }
        >
          <div class="space-y-1.5">
            <For each={props.items}>
              {(item) => {
                const busy = () => props.busy === item.iid;
                return (
                  <div class="flex items-center gap-2 px-2 py-1.5 rounded-lg bg-overlay text-xs">
                    <Show when={item.author.photo?.src}>
                      <Avatar src={item.author.photo?.src} size={5} />
                    </Show>
                    <span class="min-w-0 flex-1 truncate">
                      <span class="font-medium text-txt">{item.author.name} </span>
                      <span class="text-muted">{reactionVerbLabel(item, t)}</span>
                    </span>
                    <button
                      onClick={() => props.onApprove(item.iid)}
                      disabled={busy()}
                      title={t("directory.approve")}
                      class="flex items-center justify-center w-6 h-6 rounded-full bg-accent text-accent-fg disabled:opacity-50 shrink-0"
                    >
                      <MdOutlineCheck size={13} />
                    </button>
                    <button
                      onClick={() => props.onReject(item.iid)}
                      disabled={busy()}
                      title={t("moderate.reject")}
                      class="flex items-center justify-center w-6 h-6 rounded-full bg-elevated text-danger-txt disabled:opacity-50 shrink-0"
                    >
                      <MdOutlineClose size={13} />
                    </button>
                  </div>
                );
              }}
            </For>
          </div>
        </Show>
      </Show>
    </div>
  );
}

function FolderPicker(props: {
  loading: boolean;
  itemFolders: string[];
  allFolders: string[];
  saving: string | null;
  newInput: string;
  onSetInput: (v: string) => void;
  onToggle: (name: string) => void;
  onAdd: () => void;
}) {
  const { t } = useI18n();
  const [creating, setCreating] = createSignal(false);
  const mergedFolders = () => {
    const all = new Set([...props.allFolders, ...props.itemFolders]);
    return [...all].sort();
  };

  return (
    <div class="animate-hz-reveal mt-3 pt-3 border-t border-rim">
      <Show when={props.loading}>
        <div class="flex gap-1.5 flex-wrap">
          <For each={Array(3)}>
            {() => <div class="h-7 w-20 rounded-lg bg-overlay animate-pulse" />}
          </For>
        </div>
      </Show>
      <Show when={!props.loading}>
        <div class="flex flex-wrap gap-1.5 mb-2">
          <Show
            when={mergedFolders().length > 0}
            fallback={
              <p class="text-xs text-muted mb-2">{t("post.no_folders_yet")}</p>
            }
          >
            <For each={mergedFolders()}>
              {(folder) => {
                const inFolder = () => props.itemFolders.includes(folder);
                const saving = () => props.saving === folder;
                return (
                  <Button
                    variant="ghost"
                    size="sm"
                    pressed={inFolder()}
                    onClick={() => props.onToggle(folder)}
                    disabled={!!props.saving}
                    title={
                      inFolder()
                        ? t("post.folder_remove", { name: folder })
                        : t("post.folder_save", { name: folder })
                    }
                  >
                    <Show
                      when={saving()}
                      fallback={
                        <Show
                          when={inFolder()}
                          fallback={<MdFillFolder_open size={12} />}
                        >
                          <MdFillFolder size={12} class="shrink-0" />
                        </Show>
                      }
                    >
                      <svg
                        class="w-3 h-3 animate-spin"
                        fill="none"
                        viewBox="0 0 24 24"
                      >
                        <circle
                          class="opacity-25"
                          cx="12"
                          cy="12"
                          r="10"
                          stroke="currentColor"
                          stroke-width="4"
                        />
                        <path
                          class="opacity-75"
                          fill="currentColor"
                          d="M4 12a8 8 0 018-8v8H4z"
                        />
                      </svg>
                    </Show>
                    <span class="truncate max-w-[100px]">{folder}</span>
                  </Button>
                );
              }}
            </For>
          </Show>
          <Show
            when={creating()}
            fallback={
              <IconButton size="sm" label={t("post.add_folder")} onClick={() => setCreating(true)}>
                <MdFillAdd size={16} />
              </IconButton>
            }
          >
            <Input
              ref={(el) => queueMicrotask(() => el.focus())}
              size="sm"
              type="text"
              placeholder={t("post.new_folder_placeholder")}
              value={props.newInput}
              disabled={!!props.saving}
              onInput={(e) => props.onSetInput(e.currentTarget.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && props.newInput.trim()) { props.onAdd(); setCreating(false); }
                else if (e.key === "Escape") { props.onSetInput(""); setCreating(false); }
              }}
              onBlur={() => !props.newInput.trim() && setCreating(false)}
            />
          </Show>
        </div>
      </Show>
    </div>
  );
}

interface DeliveryEntry {
  name: string;
  result: string;
  time: string;
}

function DeliveryReport(props: {
  loading: boolean;
  data: DeliveryEntry[] | null;
}) {
  const { t, locale } = useI18n();

  const resultClass = (result: string) => {
    if (result === "posted" || result === "accepted for delivery")
      return "text-success-txt";
    if (result === "queued") return "text-yellow-500";
    if (result.includes("denied") || result.includes("not found"))
      return "text-danger-txt";
    return "text-muted";
  };

  return (
    <div class="animate-hz-reveal mt-3 pt-3 border-t border-rim text-xs">
      <Show when={props.loading}>
        <div class="text-muted animate-pulse">{t("post.loading")}</div>
      </Show>
      <Show when={!props.loading && props.data}>
        <Show
          when={(props.data?.length ?? 0) > 0}
          fallback={<div class="text-muted">{t("post.delivery_no_data")}</div>}
        >
          <table class="w-full">
            <thead>
              <tr class="text-muted border-b border-rim">
                <th class="text-left pb-1.5 font-medium pr-3">{t("post.delivery_recipient")}</th>
                <th class="text-left pb-1.5 font-medium pr-3">{t("post.delivery_status")}</th>
                <th class="text-left pb-1.5 font-medium">{t("post.delivery_time")}</th>
              </tr>
            </thead>
            <tbody>
              <For each={props.data!}>
                {(entry) => (
                  <tr class="border-b border-rim/40 last:border-0">
                    <td class="py-1.5 pr-3 text-txt">
                      <div class="truncate max-w-40">{entry.name}</div>
                    </td>
                    <td
                      class={`py-1.5 pr-3 font-mono ${resultClass(entry.result)}`}
                    >
                      {entry.result}
                    </td>
                    <td class="py-1.5 text-muted whitespace-nowrap">
                      {new Date(entry.time + "Z").toLocaleString(locale())}
                    </td>
                  </tr>
                )}
              </For>
            </tbody>
          </table>
        </Show>
      </Show>
    </div>
  );
}

function CompactActionBtn(props: {
  icon: any;
  count: number;
  label: string;
  onClick: () => void;
  active?: boolean;
  armed?: boolean;
  dataKey?: string;
}) {
  return (
    <Button
      variant="ghost"
      size="sm"
      pressed={props.active}
      data-armed={props.armed ? "" : undefined}
      data-key={props.dataKey}
      onClick={(e) => { pop(e.currentTarget.firstElementChild); props.onClick(); }}
      title={props.label}
    >
      <span class="inline-flex">{props.icon}</span>
      <Show when={props.count > 0}><span>{props.count}</span></Show>
    </Button>
  );
}
