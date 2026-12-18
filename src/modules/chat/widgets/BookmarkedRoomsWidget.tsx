// src/modules/chat/widgets/BookmarkedRoomsWidget.tsx
import { For, Show, onSettled } from "solid-js";
import type { JSX } from "@solidjs/web";
import { openRemoteChat } from "@/shared/views/modal-host";
import { useNavigate } from "@solidjs/router";
import { useI18n } from "@utsukta/spa-core/i18n";
import { isLocalUser } from "@utsukta/spa-core/store/auth-store";
import {
  bookmarks,
  loading,
  loadChatBookmarks,
  removeChatBookmark,
  remoteRoomOf,
  setChatPush,
  isRemoteBookmark,
  type ChatBookmark,
} from "../bookmarks";
import {
  MdOutlineBookmark_border,
  MdOutlineDelete,
} from "solid-icons/md";
import PushToggle from "../PushToggle";
import { createQueryResource } from "@utsukta/spa-core/lib/createQueryResource";
import { fetchRooms } from "../api";
import { isChatUnread, isRemoteChatUnread, markRemoteChatSeen } from "../unread";
import { IconButton } from "@ui/Button";
import { WidgetShell } from "@ui/WidgetShell";
import { EmptyState } from "@ui/EmptyState";

/**
 * Unread dot for a bookmarked room. On this hub it reads the channel's room
 * list (bookmarks of one channel share one cached fetch); on another hub it
 * reads `last_other`, which that hub's notices keep current (ChatFed).
 */
function UnreadDot(props: { bm: ChatBookmark }) {
  const { t } = useI18n();
  const target = () => localRoomOf(props.bm);
  const [data] = createQueryResource("chat-rooms", () => target()?.nick ?? null, fetchRooms);
  const room = () => data.error ? undefined : data()?.rooms.find((r) => r.id === target()?.id);
  return (
    <Show when={isRemoteBookmark(props.bm)
      ? isRemoteChatUnread(props.bm)
      : room() && isChatUnread(target()!.nick, room()!)}>
      <span class="w-2 h-2 rounded-full bg-accent shrink-0" role="img" aria-label={t("chat.unread") as string} />
    </Show>
  );
}

/** A bookmark of a room on this hub, as nick + id; null for anything else. */
export function localRoomOf(bm: ChatBookmark): { nick: string; id: number } | null {
  try {
    const u = new URL(bm.url, location.origin);
    const m = u.origin === location.origin && u.pathname.match(/^\/chat\/([^/]+)\/(\d+)\/?$/);
    return m ? { nick: decodeURIComponent(m[1]), id: Number(m[2]) } : null;
  } catch {
    return null;
  }
}

/** What a custom row gets: the behaviour, with the layout left to the host. */
export interface BookmarkRowParts {
  open: () => void;
  remove: () => void;
  /** Unread dot (renders nothing when read). */
  unread: JSX.Element;
  /** Web Push toggle (rooms here and on other hubs). */
  push: JSX.Element;
  /** This hub's room behind the bookmark, or null for another hub's. */
  room: { nick: string; id: number } | null;
}

/**
 * The bookmark rows: open, unread dot, remote push toggle, unbookmark. The
 * widget frames them in a card; Messenger draws its own rows (`row`) as its
 * pinned rooms.
 */
export function BookmarkedRoomsList(props: {
  /** Which bookmarks to show — the host's search box. */
  filter?: (bm: ChatBookmark) => boolean;
  /** Custom row layout; omitted, the widget's compact row. */
  row?: (bm: ChatBookmark, parts: BookmarkRowParts) => JSX.Element;
}) {
  const { t } = useI18n();
  const navigate = useNavigate();

  onSettled(() => { void (loadChatBookmarks)(); });

  // A room on this hub opens in Messenger (/chat/:nick/:id). A room on
  // another hub opens in a chat window here, through the ChatFed proxy; if
  // its hub can't serve that, the window links there (logged in via zid).
  function openBookmark(bm: ChatBookmark) {
    let u: URL;
    try {
      u = new URL(bm.url, location.origin);
    } catch {
      return;
    }
    const room = u.pathname.match(/^\/chat\/([^/]+)\/(\d+)\/?$/);
    if (u.origin === location.origin && room) navigate(`/chat/${room[1]}/${room[2]}`);
    else if (u.origin === location.origin) navigate(u.pathname);
    else {
      markRemoteChatSeen(bm);
      const target = remoteRoomOf(bm);
      if (target) openRemoteChat(target, bm.title);
      else window.open(bm.visit_url || bm.url, "_blank", "noopener"); // not a chatroom url
    }
  }

  return (
    <div class="divide-y divide-rim max-h-[26rem] overflow-y-auto">
      <For each={props.filter ? bookmarks().filter(props.filter) : bookmarks()}>
        {(bm) => {
          const push = <PushToggle on={!!bm.push} set={(on) => setChatPush(bm.id, on)} />;
          const parts: BookmarkRowParts = {
            open: () => openBookmark(bm),
            remove: () => void removeChatBookmark(bm.id),
            unread: <UnreadDot bm={bm} />,
            push,
            room: localRoomOf(bm),
          };
          if (props.row) return props.row(bm, parts);
          return (
            <div class="flex items-center gap-2 px-3 py-2.5 hover:bg-elevated group transition-colors">
              <button
                class="flex-1 text-left text-xs text-txt truncate hover:text-accent transition-colors"
                onClick={parts.open}
              >
                {bm.title}
              </button>
              {parts.unread}
              {parts.push}
              <IconButton
                label={t("chat.unbookmark") as string}
                variant="danger"
                size="sm"
                class="opacity-100 md:opacity-0 md:group-hover:opacity-100 shrink-0"
                onClick={parts.remove}
              >
                <MdOutlineDelete class="w-3.5 h-3.5" />
              </IconButton>
            </div>
          );
        }}
      </For>
    </div>
  );
}

export default function BookmarkedRoomsWidget() {
  const { t } = useI18n();
  return (
    <Show when={isLocalUser()}>
      <WidgetShell
        icon={<MdOutlineBookmark_border class="w-4 h-4 text-accent" />}
        title={t("chat.bookmarked_rooms")}
        actions={!loading() && bookmarks().length > 0 ? <span class="text-xs text-muted tabular-nums">{bookmarks().length}</span> : undefined}
      >

        {/* Skeleton */}
        <Show when={loading()}>
          <div class="px-(--ws-px) py-3 space-y-2 animate-pulse">
            <For each={[1, 2, 3]}>{() => <div class="h-3 bg-elevated rounded w-4/5" />}</For>
          </div>
        </Show>

        {/* Empty */}
        <Show when={!loading() && bookmarks().length === 0}>
          <EmptyState size="sm" class="px-(--ws-px)">{t("chat.no_bookmarks")}</EmptyState>
        </Show>

        <BookmarkedRoomsList />
      </WidgetShell>
    </Show>
  );
}
