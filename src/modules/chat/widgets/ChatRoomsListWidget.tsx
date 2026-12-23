// src/modules/chat/widgets/ChatRoomsListWidget.tsx
// The page channel's chatrooms; a click joins the room in a hosted chat window
// (openChat), so it works from HQ or any sidebar without leaving the page.
// On your own pages your bookmarked rooms elsewhere (other channels, other
// hubs) follow, with the Bookmarked Rooms widget's dots and push toggles.
import { For, Show, onSettled } from "solid-js";
import { useI18n } from "@utsukta/spa-core/i18n";
import { createAsyncResource } from "@utsukta/spa-core/lib/createAsyncResource";
import AsyncBoundary from "@/shared/views/AsyncBoundary";
import { usePageNick } from "@utsukta/spa-core/store/site-config";
import { openChat } from "@/shared/views/modal-host";
import { MdFillPeople, MdOutlinePublic } from "solid-icons/md";
import { fetchRooms, setRoomPush } from "../api";
import PushToggle from "../PushToggle";
import { currentNick, isLocalUser } from "@utsukta/spa-core/store/auth-store";
import { bookmarks, loadChatBookmarks, type ChatBookmark } from "../bookmarks";
import { isChatUnread } from "../unread";
import { BookmarkedRoomsList, localRoomOf } from "./BookmarkedRoomsWidget";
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
    <div class="px-(--ws-px) pb-3 space-y-2 animate-pulse">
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
          <p class="px-(--ws-px) pb-4 text-xs text-muted text-center">{t("chat.no_chatrooms")}</p>
        </Show>

        <div class="divide-y divide-rim border-t border-rim empty:border-t-0 max-h-[26rem] overflow-y-auto">
          <For each={data()?.rooms}>
            {(room) => (
              <div class="flex items-center gap-1 pr-2 hover:bg-elevated transition-colors">
                <button
                  type="button"
                  onClick={() => openChat(nick(), room.id, room.name)}
                  class="flex-1 min-w-0 flex items-center gap-2 pl-(--ws-px) py-2.5 text-left"
                >
                  <span class="flex-1 min-w-0 text-sm text-txt line-clamp-2 break-words" title={room.name}>{room.name}</span>
                  <Show when={isChatUnread(nick(), room)}>
                    <span class="w-2 h-2 rounded-full bg-accent shrink-0" role="img" aria-label={t("chat.unread") as string} />
                  </Show>
                  <span class="flex items-center gap-1 shrink-0 text-xs text-muted tabular-nums">
                    <MdFillPeople class="text-sm" />
                    {room.in_room}
                  </span>
                </button>
                {/* Outside the row's button: a button can't hold another. */}
                <Show when={isLocalUser()}>
                  <PushToggle on={!!room.push} set={(on) => setRoomPush(nick(), room.id, on)} />
                </Show>
              </div>
            )}
          </For>
        </div>

        <Show when={hasElsewhere()}>
          <div class="border-t border-rim">
            <BookmarkedRoomsList
              filter={elsewhere}
              row={(bm, parts) => (
                <div class="flex items-center gap-1 pr-2 hover:bg-elevated transition-colors">
                  <button
                    type="button"
                    onClick={parts.open}
                    class="flex-1 min-w-0 flex items-center gap-2 pl-(--ws-px) py-2.5 text-left"
                  >
                    <span class="flex-1 min-w-0 text-sm text-txt line-clamp-2 break-words" title={bm.title}>{bm.title}</span>
                    {parts.unread}
                    <Show when={!parts.room}>
                      <MdOutlinePublic class="text-sm text-muted shrink-0" aria-hidden="true" />
                    </Show>
                  </button>
                  {parts.push}
                </div>
              )}
            />
          </div>
        </Show>
      </WidgetShell>
    </Show>
    </AsyncBoundary>
  );
}
