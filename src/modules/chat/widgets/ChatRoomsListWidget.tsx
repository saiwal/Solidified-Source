// src/modules/chat/widgets/ChatRoomsListWidget.tsx
// The page channel's chatrooms; a click joins the room in a hosted chat window
// (openChat), so it works from HQ or any sidebar without leaving the page.
// On your own pages your bookmarked rooms elsewhere (other channels, other
// hubs) follow (BookmarkedRoomsList).
import { For, Show, onSettled } from "solid-js";
import { useI18n } from "@utsukta/spa-core/i18n";
import { createAsyncResource } from "@utsukta/spa-core/lib/createAsyncResource";
import AsyncBoundary from "@/shared/views/AsyncBoundary";
import { usePageNick } from "@utsukta/spa-core/store/site-config";
import { openChat } from "@/shared/views/modal-host";
import { MdFillPeople } from "solid-icons/md";
import { fetchRooms, setRoomPush } from "../api";
import PushToggle from "../PushToggle";
import { currentNick, isLocalUser } from "@utsukta/spa-core/store/auth-store";
import { bookmarks, loadChatBookmarks, type ChatBookmark } from "../bookmarks";
import { isChatUnread } from "../unread";
import { BookmarkedRoomsList, RoomName, localRoomOf } from "../BookmarkedRoomsList";
import { EmptyState } from "@ui/EmptyState";
import { ListRow } from "@ui/ListRow";
import { WidgetShell } from "@ui/WidgetShell";

export default function ChatRoomsListWidget() {
  const { t } = useI18n();
  const nick = usePageNick();
  const [data] = createAsyncResource("chat-rooms", () => nick() || null, fetchRooms);

  onSettled(() => { void loadChatBookmarks(); });
  // Your own rooms are already in the list above.
  const elsewhere = (bm: ChatBookmark) => localRoomOf(bm)?.nick !== nick();
  const hasElsewhere = () => isLocalUser() && nick() === currentNick() && bookmarks().some(elsewhere);

  const skeleton = () => (
    <div class="px-(--ws-px) py-3 space-y-2 animate-pulse">
      <For each={[1, 2, 3]}>{() => <div class="h-3 bg-elevated rounded w-4/5" />}</For>
    </div>
  );

  return (
    // Hidden where the channel has no chatrooms app (or the fetch failed).
    <AsyncBoundary quiet fallback={<WidgetShell title={t("chat.chatrooms")}>{skeleton()}</WidgetShell>}>
    <Show when={data()?.chatrooms_installed !== false}>
      <WidgetShell
        title={t("chat.chatrooms")}
        actions={
          <a href={`/chat/${nick()}`} class="text-xs text-muted hover:text-accent transition-colors">
            {t("widgets.view_all")}
          </a>
        }
      >
        <Show when={data() && data()!.rooms.length === 0 && !hasElsewhere()}>
          <EmptyState size="sm" class="px-(--ws-px)">{t("chat.no_chatrooms")}</EmptyState>
        </Show>

        <ul class="divide-y divide-rim max-h-[26rem] overflow-y-auto [--row-px:var(--ws-px)]">
          <For each={data()?.rooms}>
            {(room) => (
              <li>
                <ListRow
                  title={<RoomName name={room.name} />}
                  onClick={() => openChat(nick(), room.id, room.name)}
                  trailing={
                    <span class="flex h-5 items-center gap-2 text-xs text-muted tabular-nums">
                      <Show when={isChatUnread(nick(), room)}>
                        <span class="w-2 h-2 rounded-full bg-accent shrink-0" role="img" aria-label={t("chat.unread") as string} />
                      </Show>
                      <span class="flex items-center gap-1">
                        <MdFillPeople class="text-sm" />
                        {room.in_room}
                      </span>
                    </span>
                  }
                  actions={isLocalUser() && <PushToggle on={!!room.push} set={(on) => setRoomPush(nick(), room.id, on)} />}
                />
              </li>
            )}
          </For>
        </ul>

        <Show when={hasElsewhere()}>
          <div class={data()?.rooms.length ? "border-t border-rim" : undefined}>
            <BookmarkedRoomsList filter={elsewhere} />
          </div>
        </Show>
      </WidgetShell>
    </Show>
    </AsyncBoundary>
  );
}
