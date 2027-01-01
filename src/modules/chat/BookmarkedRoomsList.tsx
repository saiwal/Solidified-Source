// src/modules/chat/BookmarkedRoomsList.tsx
import { For, Show, onSettled } from "solid-js";
import type { JSX } from "@solidjs/web";
import { openChat, openRemoteChat } from "@/shared/views/modal-host";
import { useNavigate } from "@solidjs/router";
import { useI18n } from "@utsukta/spa-core/i18n";
import {
  bookmarks,
  loadChatBookmarks,
  removeChatBookmark,
  remoteRoomOf,
  setChatPush,
  isRemoteBookmark,
  type ChatBookmark,
} from "./bookmarks";
import { MdOutlineDelete } from "solid-icons/md";
import PushToggle from "./PushToggle";
import RemoteHubIcon from "./RemoteHubIcon";
import { createQueryResource } from "@utsukta/spa-core/lib/createQueryResource";
import { fetchRooms } from "./api";
import { isChatUnread, isRemoteChatUnread, markRemoteChatSeen } from "./unread";
import { IconButton } from "@ui/Button";
import { ListRow } from "@ui/ListRow";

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

/** A room's name as a list row's title. */
export function RoomName(props: { name: string }) {
  return <span class="line-clamp-2 break-words font-medium" title={props.name}>{props.name}</span>;
}

/** What a custom row gets: the behaviour, with the layout left to the host. */
export interface BookmarkRowParts {
  open: () => void;
  remove: () => void;
  /** This hub's room behind the bookmark, or null for another hub's. */
  room: { nick: string; id: number } | null;
}

/**
 * The bookmark rows: open, unread dot, push toggle, unbookmark. The Chatrooms
 * widget shows them as they are; Messenger draws its own rows (`row`) as its
 * pinned rooms.
 */
export function BookmarkedRoomsList(props: {
  /** Which bookmarks to show — the host's search box. */
  filter?: (bm: ChatBookmark) => boolean;
  /** Custom row layout; omitted, the widget's row. */
  row?: (bm: ChatBookmark, parts: BookmarkRowParts) => JSX.Element;
}) {
  const { t } = useI18n();
  const navigate = useNavigate();

  onSettled(() => { void (loadChatBookmarks)(); });

  // Rooms open in a docked chat window (Messenger passes its own open). One on
  // another hub goes through the ChatFed proxy; if its hub can't serve that,
  // the window links there (logged in via zid).
  function openBookmark(bm: ChatBookmark) {
    let u: URL;
    try {
      u = new URL(bm.url, location.origin);
    } catch {
      return;
    }
    const room = localRoomOf(bm);
    if (room) openChat(room.nick, room.id, bm.title);
    else if (u.origin === location.origin) navigate(u.pathname);
    else {
      markRemoteChatSeen(bm);
      const target = remoteRoomOf(bm);
      if (target) openRemoteChat(target, bm.title);
      else window.open(bm.visit_url || bm.url, "_blank", "noopener"); // not a chatroom url
    }
  }

  return (
    <ul class="divide-y divide-rim max-h-[26rem] overflow-y-auto [--row-px:var(--ws-px)]">
      <For each={props.filter ? bookmarks().filter(props.filter) : bookmarks()}>
        {(bm) => {
          const parts: BookmarkRowParts = {
            open: () => openBookmark(bm),
            remove: () => void removeChatBookmark(bm.id),
            room: localRoomOf(bm),
          };
          if (props.row) return <li>{props.row(bm, parts)}</li>;
          return (
            <li>
              <ListRow
                title={<RoomName name={bm.title} />}
                onClick={parts.open}
                trailing={
                  <span class="flex h-5 items-center gap-2">
                    <UnreadDot bm={bm} />
                    <Show when={!parts.room}>
                      <RemoteHubIcon url={bm.url} />
                    </Show>
                  </span>
                }
                actions={
                  <>
                    <IconButton
                      label={t("chat.unbookmark") as string}
                      variant="danger"
                      size="sm"
                      onClick={parts.remove}
                    >
                      <MdOutlineDelete class="w-3.5 h-3.5" />
                    </IconButton>
                    <PushToggle on={!!bm.push} set={(on) => setChatPush(bm.id, on)} />
                  </>
                }
              />
            </li>
          );
        }}
      </For>
    </ul>
  );
}
