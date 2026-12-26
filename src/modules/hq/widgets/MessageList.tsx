import { markItemSeen } from '@utsukta/spa-core/lib/markSeen';
import { liveJoinedUser, liveSubscribeUser } from '@utsukta/spa-core/lib/live';
import { shortSpan } from "@utsukta/spa-core/lib/date";
import { useI18n } from "@utsukta/spa-core/i18n";
import { MdOutlineChevron_left, MdOutlineExpand_less, MdOutlineExpand_more, MdOutlineMenu, MdOutlineSearch, MdOutlineWarning } from "solid-icons/md";
import { createSignal, createMemo, onCleanup, lazy, For, Show, Loading, type Component, createEffect, createOptimisticStore, deep, untrack } from "solid-js";
const PostDetailModal = lazy(() => import("@/shared/views/PostDetailModal"));
import { openPost } from "@/shared/views/modal-host";

// ── Types ─────────────────────────────────────────────────────────────────

// Entry shape, the fetcher and the offline store all live in message-store.ts
// so the inbox module and these HQ widgets share one mailbox.
import { fetchMessages, patchEntry, type MessageEntry, type MessageType, type FeedType } from "@utsukta/spa-core/lib/message-store";
import { persistedSignal, oneOf } from "@utsukta/spa-core/lib/persisted";
// Unseen top-level post, or unseen replies to a seen one.
import { isEntryUnseen, seenPatch } from "@utsukta/spa-core/lib/unseen";
// Mail behaviour (star/trash/file, selection, drag, keys) lives in the inbox
// module and is entirely opt-in — HQ's message cards pass none of these props
// and render exactly as before.
import { createInboxActions, TRASH, type PatchFn } from "@/modules/inbox/actions";
import { createRowDrag } from "@/modules/inbox/useDragToFolder";
import FolderMenu from "@/modules/inbox/FolderMenu";
import { Button, IconButton } from "@ui/Button";
import { Spinner } from "@ui/Spinner";
import { Badge } from "@ui/Badge";
import { Avatar } from "@ui/Avatar";
import { createSyncSignal } from "@utsukta/spa-core/lib/syncSignal";
import { useShortcuts } from "@utsukta/spa-core/lib/shortcuts";
export type { MessageType, FeedType };

// Background auto-refresh so new messages show up without a manual click.
const POLL_INTERVAL = 30_000;
const LIVE_DEBOUNCE_MS = 1500;  // a burst of live frames is one reload
const LIVE_SAFETY_MS = 5 * 60_000; // poll this slowly while the live socket is up

// ── Time grouping ──────────────────────────────────────────────────────────

const TIME_GROUPS = ["hq.group_now", "hq.group_today", "hq.group_yesterday", "hq.group_week", "hq.group_older"] as const;
type TimeGroup = (typeof TIME_GROUPS)[number];
type GroupKey = TimeGroup | "hq.group_unread";

function getTimeGroup(dateStr: string): TimeGroup {
  const diff = Math.floor((Date.now() - new Date(dateStr).getTime()) / 1000);
  if (diff < 300) return "hq.group_now";
  if (diff < 86400) return "hq.group_today";
  if (diff < 172800) return "hq.group_yesterday";
  if (diff < 604800) return "hq.group_week";
  return "hq.group_older";
}

export const TYPE_ICON_PATH: Record<MessageType, string> = {
  "":
    "M20 2H4c-1.1 0-2 .9-2 2v18l4-4h14c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2z",
  "direct":
    "M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z",
  "starred":
    "M11.049 2.927c.3-.921 1.603-.921 1.902 0l1.519 4.674a1 1 0 00.95.69h4.915c.969 0 1.371 1.24.588 1.81l-3.976 2.888a1 1 0 00-.363 1.118l1.518 4.674c.3.922-.755 1.688-1.538 1.118l-3.976-2.888a1 1 0 00-1.175 0l-3.976 2.888c-.783.57-1.838-.197-1.539-1.118l1.519-4.674a1 1 0 00-.363-1.118l-3.976-2.888c-.784-.57-.381-1.81.588-1.81h4.914a1 1 0 00.951-.69l1.519-4.674z",
  "notification":
    "M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9",
};

export const FOLDER_ICON_PATH =
  "M10 4H4c-1.1 0-1.99.9-1.99 2L2 18c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V8c0-1.1-.9-2-2-2h-8l-2-2z";

const TRASH_ICON_PATH =
  "M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16";
const ENVELOPE_ICON_PATH =
  "M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z";
const RESTORE_ICON_PATH =
  "M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15";

// One card per feed type — id/label used by HqMessagesWidget's tab rail and
// the inbox view.
export const FEED_META: Record<FeedType, { titleKey: string }> = {
  "":             { titleKey: "hq.messages" },
  "direct":       { titleKey: "hq.msg_tab_direct" },
  "starred":      { titleKey: "hq.msg_tab_starred" },
  "notification": { titleKey: "hq.msg_tab_notices" },
  "folder":       { titleKey: "hq.msg_tab_folders" },
};

// ── Folder view toggle ───────────────────────────────────────────────────
//
// List/grid preference for HqFoldersWidget's body. Lives here (not in
// HqFoldersWidget.tsx, which is lazy-loaded) so HqMessagesWidget can render
// the toggle buttons in its own tab-bar row without pulling the folders
// body's chunk into the main bundle.

export type ViewMode = "list" | "grid";

export const [folderViewMode, setFolderViewMode] = persistedSignal<ViewMode>(
  "hz-hq-folder-view",
  "list",
  oneOf<ViewMode>("list", "grid"),
);

const ListIcon: Component<{ class?: string }> = (props) => (
  <MdOutlineMenu class={props.class} />
);

const GridIcon: Component<{ class?: string }> = (props) => (
  <svg class={props.class} fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path
      stroke-linecap="round"
      stroke-linejoin="round"
      stroke-width="2"
      d="M4 4h7v7H4V4zm9 0h7v7h-7V4zM4 13h7v7H4v-7zm9 0h7v7h-7v-7z"
    />
  </svg>
);

export const FolderViewToggle: Component<{ mode: ViewMode; onChange: (m: ViewMode) => void }> = (props) => {
  const { t } = useI18n();
  return (
    <div class="flex items-center gap-0.5 bg-overlay rounded-lg p-0.5">
      <IconButton
        label={t("hq.folder_view_list")}
        size="sm"
        pressed={props.mode === "list"}
        onClick={() => props.onChange("list")}
      >
        <ListIcon class="w-3.5 h-3.5" />
      </IconButton>
      <IconButton
        label={t("hq.folder_view_grid")}
        size="sm"
        pressed={props.mode === "grid"}
        onClick={() => props.onChange("grid")}
      >
        <GridIcon class="w-3.5 h-3.5" />
      </IconButton>
    </div>
  );
};

// ── Helpers ────────────────────────────────────────────────────────────────

function decodeHtmlEntities(str: string): string {
  const ta = document.createElement("textarea");
  ta.innerHTML = str;
  return ta.value;
}

function parseFolderNames(html: string): string[] {
  const div = document.createElement("div");
  div.innerHTML = html;
  const spans = div.querySelectorAll("span");
  if (spans.length > 0) {
    return Array.from(spans)
      .map((s) => s.textContent?.trim() ?? "")
      .filter(Boolean);
  }
  const text = (div.textContent ?? div.innerText ?? "").trim();
  return text ? [text] : [];
}

// `folders` is the real list; `info` is the pre-existing bootstrap-badge HTML
// and the only thing an entry cached before this feature carries.
function entryFolders(e: MessageEntry): string[] {
  return e.folders ?? (e.info ? parseFolderNames(e.info) : []);
}




// ── Row action button ─────────────────────────────────────────────────────

const RowButton: Component<{
  path: string;
  title: string;
  active?: boolean;
  onClick: () => void;
}> = (props) => (
  <IconButton
    label={props.title}
    size="sm"
    pressed={props.active}
    onClick={(e) => { e.stopPropagation(); props.onClick(); }}
  >
    <svg
      class="w-4 h-4"
      fill={props.active ? "currentColor" : "none"}
      stroke="currentColor"
      viewBox="0 0 24 24"
    >
      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d={props.path} />
    </svg>
  </IconButton>
);


// One row of actions, positioned by the caller: in a list row it is laid over
// the message text (it only appears on hover, so covering the summary costs
// nothing and takes no width from a 360px row); in the reader's toolbar it sits
// in normal flow.
const ActionRail: Component<{
  entry: MessageEntry;
  acts: RowActions;
  t: (k: any, p?: any) => string;
  class?: string;
}> = (props) => {
  const e = () => props.entry;
  const unseen = () => isEntryUnseen(e());
  const inTrash = () => entryFolders(e()).includes(TRASH);
  return (
    <div
      class={`shrink-0 flex items-center gap-0.5 ${props.class ?? ""}`}
      onPointerDown={(ev) => ev.stopPropagation()}
    >
      <RowButton
        path={TYPE_ICON_PATH.starred}
        title={e().starred ? props.t("hq.unstar_action") : props.t("hq.star_action")}
        active={!!e().starred}
        onClick={() => props.acts.star(e())}
      />
      <FolderMenu
        folders={props.acts.folders}
        current={entryFolders(e())}
        title={props.t("hq.move_to_folder")}
        onPick={(name) => props.acts.move(e(), name)}
        class="p-1 rounded-md text-muted hover:text-txt hover:bg-elevated transition-colors"
      />
      <RowButton
        path={ENVELOPE_ICON_PATH}
        title={unseen() ? props.t("hq.mark_read") : props.t("hq.mark_unread")}
        onClick={() => props.acts.toggleRead(e())}
      />
      <Show
        when={inTrash()}
        fallback={
          <RowButton
            path={TRASH_ICON_PATH}
            title={props.t("hq.trash_action")}
            onClick={() => props.acts.trash(e())}
          />
        }
      >
        <RowButton
          path={RESTORE_ICON_PATH}
          title={props.t("hq.restore_action")}
          onClick={() => props.acts.restore(e())}
        />
      </Show>
    </div>
  );
};

// ── Message item ──────────────────────────────────────────────────────────

interface RowActions {
  star: (e: MessageEntry) => void;
  trash: (e: MessageEntry) => void;
  restore: (e: MessageEntry) => void;
  toggleRead: (e: MessageEntry) => void;
  move: (e: MessageEntry, folder: string) => void;
  folders: string[];
}

const MessageItem: Component<{
  entry: MessageEntry;
  feedType: FeedType;
  // Modal state lives in MessageList — the background poll replaces entry
  // objects wholesale, which disposes/recreates every MessageItem, so any
  // local "modal open" signal here would reset and close an open modal.
  onOpen: () => void;
  actions?: RowActions;
  selectable?: boolean;
  selected?: boolean;
  onToggleSelect?: (shift: boolean) => void;
  active?: boolean;
  dragging?: boolean;
  swipeDx?: number;
  onPointerDown?: (e: PointerEvent) => void;
  registerRef?: (el: HTMLElement) => void;
}> = (props) => {
  const { t, locale } = useI18n();
  const e = () => props.entry;
  // Hoisted: a ref callback must not read props (each read is a memo).
  const registerRef = untrack(() => props.registerRef);

  // unseen_count is a real number when there are unseen replies, but a
  // non-numeric placeholder otherwise — normalize before comparing.
  const unseenReplyCount = () => {
    const n = Number(e().unseen_count);
    return Number.isFinite(n) ? n : 0;
  };
  const hasUnseenReplies = () => unseenReplyCount() > 0;
  const isAnyUnseen = () => isEntryUnseen(e());

  function handleClick(ev: MouseEvent) {
    // A checkbox click, a row action, or the tail of a drag — never an open.
    if ((ev.target as HTMLElement).closest("button,a,input")) return;
    if (props.selectable && (ev.shiftKey || ev.ctrlKey || ev.metaKey)) {
      props.onToggleSelect?.(ev.shiftKey);
      return;
    }
    props.onOpen();
  }

  return (
    <>
      {/* A div, not a button: the action rail, the checkbox and the folder
          menu are themselves buttons and cannot nest inside one. */}
      <div
        ref={(el) => registerRef?.(el)}
        role="button"
        tabindex="-1"
        onClick={handleClick}
        onKeyDown={(ev) => {
          // On the row itself: its checkbox and buttons keep their own.
          if (ev.target === ev.currentTarget && (ev.key === "Enter" || ev.key === " ")) {
            ev.preventDefault();
            handleClick(ev as unknown as MouseEvent);
          }
        }}
        onPointerDown={(e) => props.onPointerDown?.(e)}
        style={props.swipeDx ? { transform: `translateX(${props.swipeDx}px)` } : undefined}
        data-unread={isAnyUnseen() ? "" : undefined}
        class={[`
          hz-item hz-msg-row group w-full text-left px-3.5 py-2 flex items-start gap-2
          transition-colors duration-150 relative cursor-pointer touch-pan-y
          hover:bg-overlay
          focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent
        `, {
          // Lives here, not in the class string above: a reactive `class`
          // rewrites className wholesale and drops whatever classList had
          // applied, so the selection classes below would vanish the
          // moment a row was marked seen.
          "bg-accent-muted": isAnyUnseen(),
          // bg-inherit on the action rail needs the row to actually paint a
          // background; HQ's rows stay transparent on their card.
          // surface: the inbox list sits in a bg-surface panel.
          "bg-surface": !!props.actions && !isAnyUnseen(),
          // Glass: the row drops its fill so the frosted card shows through;
          // the action rail gets its own (index.css, .hz-glass-clear > .bg-inherit).
          "hz-glass-clear": !!props.actions && !isAnyUnseen(),
          "focus-within:bg-overlay": !!props.actions,
          "bg-elevated": props.active || props.selected,
          "opacity-50": props.dragging,
        }]}
      >
        {/* Type color rail — always shown, full opacity when unseen */}
        <span
          class="absolute left-0 top-0 bottom-0 w-[3px] rounded-r-full transition-opacity duration-200"
          style={{
            opacity: isAnyUnseen() ? "1" : "0.3",
          }}
        />

        {/* The checkbox replaces the avatar rather than crowding beside it —
            at 360px there is no room for both plus the action rail. */}
        <Show
          when={props.selectable && (props.selected || undefined)}
          fallback={
            <div class="relative shrink-0">
              <Avatar src={e().author_img} name={e().author_name} size={7} class="hz-face" />
              <Show when={props.selectable}>
                <input
                  type="checkbox"
                  checked={false}
                  aria-label={t("hq.select_message")}
                  onClick={(ev) => { ev.stopPropagation(); props.onToggleSelect?.(ev.shiftKey); }}
                  // appearance-none + transparent: a native checkbox paints an
                  // opaque 28px disc over the avatar (Preflight strips its
                  // background/border, so it drew the page pattern instead).
                  // Here it is just a hit target — the avatar stays visible.
                  class="absolute inset-0 w-7 h-7 opacity-100 md:opacity-0 md:group-hover:opacity-100 md:focus:opacity-100
                         appearance-none rounded-full cursor-pointer bg-transparent border-0"
                />
              </Show>
            </div>
          }
        >
          <input
            type="checkbox"
            checked
            aria-label={t("hq.select_message")}
            onClick={(ev) => { ev.stopPropagation(); props.onToggleSelect?.(ev.shiftKey); }}
            class="w-7 h-7 shrink-0 rounded-full cursor-pointer accent-accent bg-base border-2 border-rim"
          />
        </Show>

        <div class="flex-1 min-w-0">
          <div class="flex items-baseline justify-between gap-2">
            <div class="flex items-center gap-1 min-w-0">
              <span
                class={`hz-msg-from text-[0.8125rem] truncate leading-snug ${
                  isAnyUnseen() ? "font-semibold text-txt" : "font-medium text-txt"
                }`}
              >
                {e().author_name}
              </span>
              {/* The resharer, or the group this came through — whoever put it
                  in the stream when that isn't the author. */}
              <Show when={e().via}>
                <span class="text-[0.625rem] text-muted truncate shrink min-w-0 leading-snug">
                  {t("hq.via", { name: e().via! })}
                </span>
              </Show>
            </div>
            <time class="hz-msg-time text-[0.625rem] text-muted shrink-0 tabular-nums">
              {shortSpan((Date.now() - new Date(e().created).getTime()) / 1000, locale())}
            </time>
          </div>

          <Show when={e().title}>
            <p
              class={`hz-msg-subject text-xs truncate leading-snug ${
                isAnyUnseen() ? "font-semibold text-txt" : "text-txt"
              } ${isAnyUnseen() && !e().summary ? "pr-5" : ""}`}
            >
              {e().title}
            </p>
          </Show>

          <Show when={e().summary}>
            {/* pr-5: room for the unread count, laid over the last line's end. */}
            <p class={`hz-msg-summary text-xs text-muted truncate leading-snug ${isAnyUnseen() ? "pr-5" : ""}`}>
              {decodeHtmlEntities(e().summary)}
            </p>
          </Show>

          <Show when={props.feedType !== "direct" && entryFolders(e()).length > 0}>
            <div class="flex flex-wrap gap-1 mt-0.5">
              <For each={entryFolders(e())}>
                {(name) => (
                  <Badge size="sm">
                    <svg class="w-2.5 h-2.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d={FOLDER_ICON_PATH} />
                    </svg>
                    <span class="truncate max-w-[200px]">{name}</span>
                  </Badge>
                )}
              </For>
            </div>
          </Show>
        </div>

        {/* Action rail, laid over the right of the message text and revealed on
            hover — so it costs no row width at all. `bg-inherit` picks up
            whatever the row's current background is (hover, unseen, selected),
            which is what makes it opaque enough to cover the summary.
            Pointer-driven only: there is no hover on touch, where the swipe
            gesture (left trash / right star) and the reader's own toolbar do
            this job instead of a rail permanently sitting on the text. */}
        <Show when={props.actions}>
          {(acts) => (
            <ActionRail
              entry={e()}
              acts={acts()}
              t={t}
              class="hidden md:flex absolute right-0 top-0 bottom-0 px-2 bg-inherit
                     opacity-0 pointer-events-none transition-opacity
                     group-hover:opacity-100 group-hover:pointer-events-auto
                     group-focus-within:opacity-100 group-focus-within:pointer-events-auto"
            />
          )}
        </Show>

        {/* Reply count when there are unseen replies; otherwise a bare "1"
            for a top-level item that's itself unseen (e.g. a fresh DM with
            no replies yet — the backend has no reply count to give us).
            Green when the post itself is new, accent when only its
            replies are. */}
        <Show when={isAnyUnseen()}>
          <span
            class={["hz-msg-unread absolute bottom-1.5 right-2.5 min-w-[1.1rem] h-4 rounded-full text-[0.5625rem] font-bold\n              flex items-center justify-center px-1 tabular-nums", {
              "bg-success text-success-fg": e().unseen === true,
              "bg-accent text-accent-fg": e().unseen !== true,
            }]}
            title={t(e().unseen === true ? "hq.badge_new_post" : "hq.badge_new_activity")}
          >
            {hasUnseenReplies() ? unseenReplyCount() : 1}
          </span>
        </Show>
      </div>

      <div class="mx-3.5 h-px bg-rim" />
    </>
  );
};

// ── Skeleton loader ───────────────────────────────────────────────────────

const SkeletonRow: Component = () => (
  <div class="px-3.5 py-2 flex items-start gap-2 animate-pulse">
    <div class="w-7 h-7 rounded-full bg-overlay shrink-0" />
    <div class="flex-1 space-y-1.5">
      <div class="h-2.5 bg-overlay rounded w-2/5" />
      <div class="h-2.5 bg-overlay rounded w-4/5" />
    </div>
  </div>
);

// ── Group header ──────────────────────────────────────────────────────────

const GroupHeader: Component<{ label: string; count: number }> = (props) => (
  <div class="hz-msg-group hz-glass-sticky sticky top-0 z-10 bg-surface px-3.5 py-1 flex items-center gap-2 border-b border-rim">
    <span class="hz-msg-group-label text-[0.625rem] font-semibold uppercase tracking-widest text-muted">
      {props.label}
    </span>
    <div class="flex-1 h-px bg-rim" />
    <span class="text-[0.625rem] text-muted tabular-nums">{props.count}</span>
  </div>
);

// ── Message list ──────────────────────────────────────────────────────────

// Shared list/fetch/render logic for a single message feed — grouped by time
// band, paginated via infinite scroll. Reused by HqMessagesWidget.tsx (the
// message/direct/starred/notices cards) and by FolderMessagesModal.tsx (the
// per-folder message list opened from HqFoldersWidget.tsx).
//
// Everything mail-like (`actions`, `selectable`, `preview`) is opt-in and only
// the inbox turns it on; with the flags off this renders exactly as it did
// before those features existed.
export const MessageList: Component<{
  type: FeedType;
  file?: string;
  authorFilter?: string;
  /** Restrict the feed to threads involving this xchan hash. */
  xchan?: string;
  // Bumped by the parent's refresh button to force a reload without
  // changing type/file (which already trigger a reset on their own).
  reloadKey?: number;
  onRefreshingChange?: (refreshing: boolean) => void;
  /** Inbox: per-row star/trash/file/read buttons, swipe, drag-to-folder. */
  actions?: boolean;
  /** Inbox: checkboxes, bulk bar and keyboard navigation. */
  selectable?: boolean;
  /** Folder names offered by the move menu (from /spa/folders). */
  folders?: string[];
  /** Inbox chip: threads with anything unseen in them. */
  unread?: boolean;
  /** The shared stream filters from the URL (the sidebar filter widget). */
  filters?: Record<string, string>;
  /** Full-width reader instead of the modal: opening a message covers the
   *  list with the thread plus back / previous / next controls. */
  reader?: boolean;
  /** Reader opened/closed — the inbox drops its fixed height while reading so
   *  the whole message shows and the page scrolls instead. */
  onReaderChange?: (open: boolean) => void;
}> = (props) => {
  const { t } = useI18n();
  const [entries, setEntries] = createSyncSignal<MessageEntry[]>([]);
  // b64mid of the entry whose detail modal is open. Kept here (not in
  // MessageItem) so the modal survives the background poll replacing the
  // entry objects and recreating the row components.
  const [openMid, setOpenMid] = createSignal<string | null>(null);
  const reading = () => !!(props.reader && openMid());
  // Read since the reader opened: under Direct they stay with the unread until
  // you go back, so previous and next walk the list you came from.
  const [readHere, setReadHere] = createSignal<ReadonlySet<string>>(new Set());
  let readerRef: HTMLDivElement | undefined;
  createEffect(reading, (r) => { props.onReaderChange?.(r); });
  // Next/previous from the bottom of a long message: bring the new one's top
  // back into view, since the page (not the reader) is what scrolled.
  createEffect(openMid, (mid) => {
    if (mid) readerRef?.scrollIntoView({ block: "nearest" });
  });
  const [offset, setOffset] = createSyncSignal(0);
  const [loading, setLoading] = createSignal(false);
  const [error, setError] = createSignal<string | null>(null);
  const [empty, setEmpty] = createSignal(false);
  const [selected, setSelected] = createSignal<Set<string>>(new Set());

  const filtered = () =>
    !!(props.authorFilter ?? "").trim() || props.unread
    || Object.keys(props.filters ?? {}).length > 0;

  let scrollRef: HTMLDivElement | undefined;
  let resetController: AbortController | null = null;
  let loadMoreActive = false;
  let lastClicked: string | null = null;
  const rowEls = new Map<string, HTMLElement>();

  // ── mail actions ────────────────────────────────────────────────────────

  const patch: PatchFn = (b64mid, partial) =>
    setEntries((prev) => prev.map((e) => (e.b64mid === b64mid ? { ...e, ...partial } : e)));

  // What the rows show: the confirmed entries plus mail actions in flight —
  // createInboxActions writes `show` at once and `patch` once the call lands.
  const [view, setView] = createOptimisticStore(() => deep(entries()), [] as MessageEntry[], { key: "b64mid" });
  const show: PatchFn = (b64mid, partial) =>
    setView((s) => { const e = s.find((x) => x.b64mid === b64mid); if (e) Object.assign(e, partial); });
  const acts = createInboxActions(t, patch, show);
  const currentFolder = () => (props.type === "folder" ? props.file ?? "" : undefined);
  // Notices come from the notify table, not from item — there is no mid to
  // star, file or mark unread, so the mail chrome stays off for that feed.
  const mailable = () => !!props.actions && props.type !== "notification";

  // Rows, bulk bar, reader and keys all go through these. Several at once are
  // switched on, or off when every one of them is on already; a row that was
  // acted on is no longer selected.
  const act = (es: MessageEntry[], fn: (e: MessageEntry) => Promise<unknown>) => {
    const done = new Set(es.map((e) => e.b64mid));
    setSelected((s) => new Set([...s].filter((mid) => !done.has(mid))));
    void acts.bulk(es, fn);
  };
  const star = (es: MessageEntry[]) => {
    const on = !es.every((e) => e.starred);
    act(es, (e) => acts.star(e, on));
  };
  const toggleRead = (es: MessageEntry[]) => {
    const read = es.some(isEntryUnseen);
    act(es, (e) => acts.setRead(e, read));
  };
  const trash = (es: MessageEntry[]) => { es.forEach(leaving); act(es, acts.trash); };
  const move = (es: MessageEntry[], folder: string) => {
    // Filing a message only takes it out of the list it is filed under.
    if (currentFolder()) es.forEach(leaving);
    act(es, (e) => acts.moveToFolder(e, folder, currentFolder()));
  };

  const rowActions = (): RowActions => ({
    star: (e) => star([e]),
    trash: (e) => trash([e]),
    restore: (e) => { leaving(e); act([e], acts.untrash); },
    toggleRead: (e) => toggleRead([e]),
    move: (e, folder) => move([e], folder),
    folders: props.folders ?? [],
  });

  const drag = createRowDrag({
    onDropFolder: (name, id) => {
      const targets = selected().has(id) ? selectedEntries() : visible().filter((e) => e.b64mid === id);
      if (name === TRASH) trash(targets);
      else move(targets, name);
    },
    onSwipeLeft: (id) => {
      const e = visible().find((x) => x.b64mid === id);
      if (e) void acts.trash(e);
    },
    onSwipeRight: (id) => {
      const e = visible().find((x) => x.b64mid === id);
      if (e) void acts.star(e);
    },
    swipeEnabled: () => mailable() && window.innerWidth < 768,
    describe: (id) => {
      const count = selected().has(id) ? selected().size : 1;
      const e = visible().find((x) => x.b64mid === id);
      return { label: e?.title || e?.author_name || "", count };
    },
  });

  // ── filtering / grouping ────────────────────────────────────────────────

  // An action's effect shows immediately: a trashed row leaves every feed but
  // Trash, a moved row leaves the folder it was filed under. The server applies
  // the same rules on the next fetch.
  const visible = createMemo(() => {
    if (!mailable()) return view;
    const folder = currentFolder();
    return view.filter((e) => {
      const f = e.folders;
      if (!f) return true;
      if (folder) return f.includes(folder);
      return !f.includes(TRASH);
    });
  });

  function bucketByTime(list: MessageEntry[]): { label: GroupKey; items: MessageEntry[] }[] {
    const buckets: Partial<Record<TimeGroup, MessageEntry[]>> = {};
    for (const entry of list) {
      const g = getTimeGroup(entry.created);
      (buckets[g] ??= []).push(entry);
    }
    return TIME_GROUPS
      .filter((g) => buckets[g]?.length)
      .map((g) => ({ label: g, items: buckets[g]! }));
  }

  // Group entries by time band in stable order — except for direct-message
  // threads, where unread ones are pulled into their own group on top so a
  // new DM doesn't get buried under older-but-still-"Today" threads.
  const groupedEntries = createMemo(() => {
    const all = visible();
    if (props.type !== "direct") return bucketByTime(all);

    const isNew = (e: MessageEntry) => isEntryUnseen(e) || readHere().has(e.b64mid);
    const unread = all.filter(isNew);
    const rest = all.filter((e) => !isNew(e));
    const groups: { label: GroupKey; items: MessageEntry[] }[] = [];
    if (unread.length) groups.push({ label: "hq.group_unread", items: unread });
    groups.push(...bucketByTime(rest));
    return groups;
  });

  /** Rows in the order they are rendered — what the keys, the reader and
   *  shift-select ranges walk, which is not the order `entries()` is in. */
  const flatRows = createMemo(() => groupedEntries().flatMap((g) => g.items));

  // ── selection ───────────────────────────────────────────────────────────

  const selectedEntries = () => flatRows().filter((e) => selected().has(e.b64mid));
  const clearSelection = () => { setSelected(new Set<string>()); lastClicked = null; };

  function toggleSelect(entry: MessageEntry, shift = false) {
    const rows = flatRows();
    const next = new Set(selected());
    if (shift && lastClicked) {
      const a = rows.findIndex((r) => r.b64mid === lastClicked);
      const b = rows.findIndex((r) => r.b64mid === entry.b64mid);
      if (a >= 0 && b >= 0) {
        for (const r of rows.slice(Math.min(a, b), Math.max(a, b) + 1)) next.add(r.b64mid);
        setSelected(next);
        return;
      }
    }
    if (next.has(entry.b64mid)) next.delete(entry.b64mid);
    else next.add(entry.b64mid);
    lastClicked = entry.b64mid;
    setSelected(next);
  }

  function openEntry(entry: MessageEntry) {
    // The click a browser fires after a drag's pointerup must not also open
    // the message that was just filed.
    if (drag.takeDragFlag()) return;
    // Outside the inbox a message opens in ModalHost (dockable, survives
    // navigation); only the reader pane keeps it local.
    if (props.reader) return readEntry(entry);
    openPost(entry.b64mid);
    markOpened(entry);
  }

  /** Opening a message reads it, and its row says so at once — so "mark
   *  unread" after it has something to undo. */
  function markOpened(entry: MessageEntry) {
    if (!isEntryUnseen(entry)) return;
    markItemSeen(entry.b64mid);
    patch(entry.b64mid, seenPatch(true));
    void patchEntry(entry.b64mid, seenPatch(true));
  }

  // ── reader ──────────────────────────────────────────────────────────────

  const openEntryData = createMemo(() => flatRows().find((e) => e.b64mid === openMid()));
  const openIndex = createMemo(() => flatRows().findIndex((e) => e.b64mid === openMid()));

  function readEntry(entry: MessageEntry) {
    setOpenMid(entry.b64mid);
    if (isEntryUnseen(entry)) setReadHere((s) => new Set(s).add(entry.b64mid));
    markOpened(entry);
  }

  function step(delta: number) {
    const next = flatRows()[openIndex() + delta];
    if (next) readEntry(next);
    // Walking off the end pulls the next page rather than dead-ending — the
    // list is paginated, so "last message" usually just means "last loaded".
    else if (delta > 0) loadPage();
  }

  /** Back to the list, on the row that was read, so the keys go on from there. */
  function closeReader(focus = true) {
    const mid = openMid();
    setOpenMid(null);
    setReadHere(new Set<string>());
    if (focus) requestAnimationFrame(() => focusRow(mid));
  }

  /** `entry` is about to leave the list: if it is the one being read, its
   *  neighbour takes the reader. */
  function leaving(entry: MessageEntry) {
    if (entry.b64mid !== openMid()) return;
    const next = flatRows()[openIndex() + 1] ?? flatRows()[openIndex() - 1];
    if (next) readEntry(next);
    else closeReader();
  }

  // ── keyboard ────────────────────────────────────────────────────────────

  // One cursor: the focused row. The page's own list keys (KeyShortcuts, j/k)
  // move the focus, and these act on what has it, or on the message being
  // read — never on a row picked by a second, private cursor.
  const focusRow = (mid?: string | null) => rowEls.get(mid ?? "")?.focus();
  const focusedRow = () => flatRows().find((r) => rowEls.get(r.b64mid)?.contains(document.activeElement));

  // A row that leaves (trashed, filed) or changes group (read) takes the focus
  // with it; hand it on, so the next key has something to act on: to the row
  // itself in its new place, or else to the nearest one still there. Watched on
  // the list, since rows are only redrawn once the server has answered.
  let cursor: { mid: string; el: HTMLElement } | undefined;
  let drawn: string[] = [];
  const noteFocus = () => {
    const mid = focusedRow()?.b64mid;
    if (!mid) return;
    cursor = { mid, el: rowEls.get(mid)! };
    drawn = flatRows().map((r) => r.b64mid);
  };
  const redrawn = new MutationObserver(() => {
    const before = drawn;
    drawn = flatRows().map((r) => r.b64mid);
    if (!cursor || cursor.el.isConnected || document.activeElement !== document.body) return;
    const at = before.indexOf(cursor.mid);
    focusRow([...before.slice(at), ...before.slice(0, at).reverse()].find((mid) => drawn.includes(mid)));
  });
  onCleanup(() => redrawn.disconnect());

  // What a mail key acts on: the message being read; in the list the selected
  // rows, or else the focused one.
  useShortcuts("inbox", () => {
    if (!mailable() || !props.selectable) return {};
    const row = reading() ? undefined : focusedRow();
    const open = reading() ? openEntryData() : undefined;
    const picked = reading() ? [] : selectedEntries();
    const on = open ? [open] : picked.length ? picked : row ? [row] : [];
    return {
      ...(on.length > 0 && {
        "inbox.star": () => star(on),
        "inbox.unread": () => toggleRead(on),
        // Already there: the toolbar offers Restore instead.
        ...(currentFolder() !== TRASH && { "inbox.trash": () => trash(on) }),
      }),
      ...(row && { "inbox.select": () => toggleSelect(row) }),
      ...(picked.length > 0 && { "inbox.clear": clearSelection }),
    };
  });
  // While a message is open the list keys walk the messages, wherever on the
  // page the focus is, and Escape goes back.
  useShortcuts("list", () => (reading() ? {
    "list.next": () => step(1),
    "list.prev": () => step(-1),
    "list.top": () => step(-openIndex()),
    "list.bottom": () => step(flatRows().length - 1 - openIndex()),
  } : {}));
  useShortcuts("reader", () => (reading() ? { "reader.close": () => closeReader() } : {}));

  // The arrows as well, once the list has the focus.
  function onArrow(ev: KeyboardEvent) {
    const d = ev.key === "ArrowDown" ? 1 : ev.key === "ArrowUp" ? -1 : 0;
    if (!d || ev.altKey || ev.ctrlKey || ev.metaKey || ev.shiftKey) return;
    const rows = flatRows();
    const row = focusedRow();
    const i = row ? rows.indexOf(row) + d : 0;
    ev.preventDefault();
    focusRow(rows[Math.min(rows.length - 1, Math.max(0, i))]?.b64mid);
  }

  // ── fetching ────────────────────────────────────────────────────────────

  let lastFeedKey: string | undefined;
  // Height of the list being replaced — the skeleton fills it so the card
  // doesn't collapse and re-expand on every tab switch.
  const [holdHeight, setHoldHeight] = createSignal(0);

  // poll: refresh page 0 in place instead of replacing the list — a reset
  // drops every paged-in row, so a reader scrolled past page 1 would have the
  // list shrink under them and land back at the top every 30s.
  // The props a fetch depends on, read once here. loadPage runs from an
  // effect's callback and from timers, which have no owner — reading a
  // conditional prop there compiles to creating a memo, which Solid 2 forbids
  // (PRIMITIVE_IN_EFFECT_CALLBACK, shown as this list's load error).
  const query = createMemo(() => ({
    type: props.type,
    file: props.file,
    search: (props.authorFilter ?? "").trim(),
    xchan: props.xchan,
    unread: props.unread,
    filters: props.filters,
  }));

  async function loadPage(reset = false, poll = false) {
    if (!reset && loadMoreActive) return;
    // Never cut in on a tab switch or page load — skip this tick instead.
    if (poll && loading()) return;

    let signal: AbortSignal | undefined;

    if (reset) {
      resetController?.abort();
      const ctrl = new AbortController();
      resetController = ctrl;
      signal = ctrl.signal;
      loadMoreActive = false;
      setEmpty(false);
    } else {
      const cur = offset();
      if (cur === -1) return;
      loadMoreActive = true;
    }

    const currentOffset = reset ? 0 : offset();
    setLoading(true);
    if (reset) props.onRefreshingChange?.(true);

    try {
      const qy = query();
      const feedType = qy.type;
      const data = await fetchMessages({
        offset: currentOffset,
        type: feedType === "folder" ? "filed" : feedType,
        file: feedType === "folder" ? (qy.file ?? "") : "",
        search: qy.search,
        xchan: qy.xchan,
        unread: qy.unread,
        filters: qy.filters,
        signal,
      });

      if (poll) {
        const fresh = new Map(data.entries.map((e) => [e.b64mid, e]));
        setEntries((prev) => {
          const have = new Set(prev.map((e) => e.b64mid));
          return [...data.entries.filter((e) => !have.has(e.b64mid)), ...prev.map((e) => fresh.get(e.b64mid) ?? e)];
        });
        setEmpty(entries().length === 0);
        setError(null);
        return;
      }
      if (reset) {
        setEntries(data.entries);
      } else {
        // New rows prepended by a poll shift the server's offsets, so the next
        // page can repeat rows we already hold.
        setEntries((prev) => {
          const have = new Set(prev.map((e) => e.b64mid));
          return [...prev, ...data.entries.filter((e) => !have.has(e.b64mid))];
        });
      }

      setOffset(data.offset);
      setEmpty(reset && data.entries.length === 0);
      setError(null);
    } catch (e) {
      if ((e as Error)?.name === "AbortError") return;
      setError(e instanceof Error ? e.message : t("ui.load_failed"));
    } finally {
      if (!signal?.aborted) {
        setLoading(false);
        if (!reset) loadMoreActive = false;
        if (reset) props.onRefreshingChange?.(false);
      }
    }
  }

  createEffect(() => [
    // Track type/file (switching folders — same "folder" type, different
    // file — triggers a reset the same way switching feed type does),
    // reloadKey (bumped by the parent's refresh button), and authorFilter
    // (the search box — filtering is done server-side, see fetchMessages).
    props.reloadKey,
    props.authorFilter,
    props.xchan,
    props.unread,
    props.filters,
    `${props.type}\0${props.file ?? ""}`,
  ] as const, (deps) => {
    // Switching feed must not keep showing the old feed's rows while the new
    // one loads. Refreshes, polls and filter edits (the inbox search fires per
    // keystroke) keep them, so they don't flash.
    const feedKey = deps[5];
    if (feedKey !== lastFeedKey) {
      if (lastFeedKey !== undefined) {
        setHoldHeight(scrollRef?.clientHeight ?? 0);
        setError(null);
        setEntries([]);
        cursor = undefined;
        // Another folder: its list, not the message still open from the last one.
        untrack(() => { if (reading()) closeReader(false); });
      }
      lastFeedKey = feedKey;
    }
    setOffset(0);
    clearSelection();
    untrack(() => loadPage(true));
  });

  function onScroll() {
    const el = scrollRef;
    if (!el) return;
    if (el.scrollTop > el.scrollHeight - el.clientHeight - el.scrollHeight / 7) {
      loadPage();
    }
  }

  // Same guard as createStreamStore's poll: a background tab polling on
  // forever costs a full request set every tick, and loadPage(true) replaces
  // the entry objects wholesale, so every row — and every <img> in it — is
  // recreated and refetched each time.
  // While live, a tick only polls once the safety interval has passed (as
  // livePoll does), so a sidecar dying drops us back within one tick.
  let lastPoll = Date.now();
  const refresh = () => { lastPoll = Date.now(); loadPage(true, true); };
  const pollTimer = setInterval(() => {
    if (document.visibilityState !== "visible") return;
    // Slow only while our own topic is joined: an open socket alone sends us nothing.
    if (liveJoinedUser() && Date.now() - lastPoll < LIVE_SAFETY_MS) return;
    refresh();
  }, POLL_INTERVAL);
  // Live layer: a DM (Direct), an arriving post/comment (All) or a notification
  // (Notifications) refreshes the list now, not at the next tick. Debounced: a
  // delivery burst sends several frames, which should be one reload.
  let liveSoon: ReturnType<typeof setTimeout> | undefined;
  const offLive = liveSubscribeUser((f) => {
    if (f.type !== "dm" && f.type !== "item" && f.type !== "notify") return;
    // Hidden: let the first visible tick poll instead of waiting out the safety interval.
    if (document.visibilityState !== "visible") return void (lastPoll = 0);
    clearTimeout(liveSoon);
    liveSoon = setTimeout(refresh, LIVE_DEBOUNCE_MS);
  });
  onCleanup(() => {
    offLive();
    clearTimeout(liveSoon);
    clearInterval(pollTimer);
    resetController?.abort();
  });

  return (
    <div class="flex-1 min-h-0 relative flex flex-col">
    <div
      ref={(el) => { scrollRef = el; redrawn.observe(el, { childList: true }); }}
      class={["flex-1 overflow-y-auto focus:outline-none", { "!flex-none h-0 invisible": reading() }]}
      // Collapsed rather than display:none while reading — a display:none
      // scroll container loses scrollTop, so going back would jump to the top.
      onScroll={onScroll}
      tabindex={mailable() && props.selectable ? 0 : undefined}
      onKeyDown={(e) => { if (mailable() && props.selectable) onArrow(e); }}
      onFocusIn={noteFocus}
    >
      {/* Bulk bar — takes over the top of the list while rows are selected. */}
      <Show when={mailable() && props.selectable && selected().size > 0}>
        <div class="sticky top-0 z-20 flex items-center gap-1 px-3.5 py-1.5 bg-elevated border-b border-rim">
          <span class="text-xs font-medium text-txt mr-1">
            {t("hq.n_selected", { count: String(selected().size) })}
          </span>
          <RowButton
            path={TYPE_ICON_PATH.starred}
            title={selectedEntries().every((e) => e.starred) ? t("hq.unstar_action") : t("hq.star_action")}
            onClick={() => star(selectedEntries())}
          />
          <FolderMenu
            folders={props.folders ?? []}
            title={t("hq.move_to_folder")}
            onPick={(name) => move(selectedEntries(), name)}
            class="p-1 rounded-md text-muted hover:text-txt hover:bg-surface transition-colors"
          />
          <RowButton
            path={ENVELOPE_ICON_PATH}
            title={selectedEntries().some(isEntryUnseen) ? t("hq.mark_read") : t("hq.mark_unread")}
            onClick={() => toggleRead(selectedEntries())}
          />
          <RowButton
            path={TRASH_ICON_PATH}
            title={t("hq.trash_action")}
            onClick={() => trash(selectedEntries())}
          />
          <div class="flex-1" />
          <Button variant="ghost" size="sm" onClick={clearSelection}>
            {t("hq.clear_selection")}
          </Button>
        </div>
      </Show>

      <Show when={error()}>
        <div class="flex flex-col items-center justify-center py-10 gap-2 text-sm">
          <MdOutlineWarning class="text-2xl text-muted" />
          <span class="text-accent">{error()}</span>
          <button
            onClick={() => loadPage(true)}
            class="text-xs text-accent hover:underline mt-1"
          >
            {t("hq.retry")}
          </button>
        </div>
      </Show>

      <Show when={empty() && !loading() && !filtered()}>
        <div class="flex flex-col items-center justify-center h-full gap-2 text-sm text-muted py-16">
          <svg class="w-8 h-8 opacity-40" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path
              stroke-linecap="round"
              stroke-linejoin="round"
              stroke-width="1.5"
              d="M20 2H4c-1.1 0-2 .9-2 2v18l4-4h14c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2z"
            />
          </svg>
          <span>{t("hq.no_messages")}</span>
        </div>
      </Show>

      <Show when={empty() && !loading() && filtered()}>
        <div class="flex flex-col items-center justify-center h-full gap-2 text-sm text-muted py-16">
          <MdOutlineSearch class="w-8 h-8 opacity-40" />
          <span>{t("hq.no_filter_matches")}</span>
        </div>
      </Show>

      <Show when={loading() && entries().length === 0}>
        <div class="overflow-hidden" style={{ height: holdHeight() ? `${holdHeight()}px` : undefined }}>
          <For each={Array(Math.max(5, Math.ceil(holdHeight() / 44)))}>{() => <SkeletonRow />}</For>
        </div>
      </Show>

      {/* Grouped timeline */}
      {/* Keyed by label: a poll or a trashed row builds new group objects, and
          without the key that re-creates every row (focus and avatars lost). */}
      <For each={groupedEntries()} keyed={(g) => g.label}>
        {(group) => (
          <>
            <GroupHeader label={t(group().label)} count={group().items.length} />
            <For each={group().items}>
              {(entry) => {
                // Here, not in registerRef: a ref callback has no owner in
                // Solid 2, so onCleanup there throws and halts the app.
                // The row's key, read once: the ref callback must not read the store.
                const mid = untrack(() => entry.b64mid);
                let el: HTMLElement | undefined;
                // A row changing group is made anew before the old one goes.
                onCleanup(() => { if (rowEls.get(mid) === el) rowEls.delete(mid); });
                return (
                <MessageItem
                  entry={entry}
                  feedType={props.type}
                  onOpen={() => openEntry(entry)}
                  actions={mailable() ? rowActions() : undefined}
                  selectable={props.selectable}
                  selected={selected().has(entry.b64mid)}
                  // The checkbox is redrawn when it flips; the row keeps the focus.
                  onToggleSelect={(shift) => { toggleSelect(entry, shift); focusRow(mid); }}
                  active={openMid() === entry.b64mid}
                  dragging={drag.draggingId() === entry.b64mid}
                  swipeDx={drag.swipeOffset(entry.b64mid)}
                  onPointerDown={(e) => { if (mailable()) drag.onRowPointerDown(entry.b64mid)(e); }}
                  registerRef={(e) => { el = e; rowEls.set(mid, e); }}
                />
                );
              }}
            </For>
          </>
        )}
      </For>

      <Show when={loading() && entries().length > 0}>
        <div class="flex items-center justify-center gap-2 py-4 text-xs text-muted">
          <svg class="w-3.5 h-3.5 animate-spin" fill="none" viewBox="0 0 24 24">
            <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4" />
            <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
          </svg>
          {t("hq.loading")}
        </div>
      </Show>

    </div>

    {/* Reader. In normal flow at the message's full height, so the page
        scrolls rather than a fixed-height box. */}
    <Show when={reading()}>
      <div
        class="hz-letter hz-glass-clear flex flex-col bg-surface focus:outline-none"
        tabindex="-1"
        ref={(el) => { readerRef = el; queueMicrotask(() => el.focus({ preventScroll: true })); }}
      >
        <div class="hz-letter-bar sticky top-0 z-10 shrink-0 flex items-center gap-1 px-2 py-1.5 border-b border-rim bg-surface">
          <Button variant="ghost" size="sm" onClick={() => closeReader()}>
            <MdOutlineChevron_left class="w-4 h-4" />
            {t("hq.back_to_list")}
          </Button>

          <Show when={mailable() && openEntryData()}>
            {(entry) => <ActionRail entry={entry()} acts={rowActions()} t={t} class="ml-1" />}
          </Show>

          <div class="flex-1" />

          <span class="text-[0.625rem] text-muted tabular-nums shrink-0">
            {t("hq.n_of_m", { n: String(openIndex() + 1), m: String(flatRows().length) })}
          </span>
          <IconButton
            label={t("hq.previous_message")}
            size="sm"
            onClick={() => step(-1)}
            disabled={openIndex() <= 0}
          >
            <MdOutlineExpand_less class="w-4 h-4" />
          </IconButton>
          <IconButton
            label={t("hq.next_message")}
            size="sm"
            onClick={() => step(1)}
            disabled={openIndex() >= flatRows().length - 1 && offset() === -1}
          >
            <MdOutlineExpand_more class="w-4 h-4" />
          </IconButton>
        </div>

        {/* Own boundary: PostDetailModal is lazy, and without one its first
            load suspends up to Layout's <Suspense> and blanks the whole page. */}
        <div class="flex-1 min-h-0">
          <Loading
            fallback={
              <div class="h-full flex items-center justify-center">
                <Spinner size="lg" tone="muted" />
              </div>
            }
          >
            <PostDetailModal uuid={openMid()!} inline onClose={closeReader} />
          </Loading>
        </div>
      </div>
    </Show>
    </div>
  );
};
