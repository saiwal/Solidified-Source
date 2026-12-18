// src/modules/messenger/RoomPane.tsx
// A chatroom inline in Messenger: its own room session (joins on mount, leaves
// on unmount) around the same ChatRoomPane the chat window uses.
import { useNavigate } from "@solidjs/router";
import { useI18n } from "@utsukta/spa-core/i18n";
import { MdFillChat, MdOutlineDelete, MdOutlineLogout } from "solid-icons/md";
import { toast } from "@utsukta/spa-core/store/toast";
import { createRoomSession, deleteChatRoom } from "@/modules/chat/store";
import type { RemoteRoom } from "@/modules/chat/api";
import PageActions from "@/shared/views/layout/PageActions";
import ChatRoomPane from "@/modules/chat/views/ChatRoomPane";
import { BackButton } from "./DmPane";

/** `remote`: a room on another hub (nick = `<nick>@<host>`), through the ChatFed proxy. */
export default function RoomPane(props: { back: string; nick: string; roomId: number; remote?: RemoteRoom; /** Until the room names itself (a remote one's bookmark title). */ title?: string }) {
  const { t } = useI18n();
  const navigate = useNavigate();
  const room = createRoomSession(props.nick, props.roomId, props.remote);
  async function drop() {
    if (!confirm(`${t("chat.delete_room")}: ${room.name()}?`)) return;
    try {
      await deleteChatRoom(props.nick, props.roomId);
      navigate(props.back, { replace: true });
    } catch (e) {
      toast.error((e as Error).message);
    }
  }
  return (
    <div class="flex flex-col flex-1 min-h-0">
      {/* Bookmark and notify stay in the pane's own toolbar — their icons
          carry state. */}
      <PageActions mobileOnly label={room.name() || undefined} actions={[
        { label: t("chat.leave"), icon: MdOutlineLogout, onClick: () => navigate(props.back) },
        { label: t("chat.delete_room"), icon: MdOutlineDelete, onClick: () => void drop(), show: room.isOwner() },
      ]} />
      {/* One row: name on the toolbar's left (the people button carries the online count). */}
      <ChatRoomPane nick={props.nick} roomId={props.roomId} room={room} onClose={() => navigate(props.back)} lead={<>
        <BackButton href={props.back} />
        <div class="hz-msgr-badge hidden sm:flex w-7 h-7 rounded-full bg-accent-muted text-accent items-center justify-center shrink-0">
          <MdFillChat size={15} />
        </div>
        <p class="hz-msgr-title text-sm font-medium text-txt truncate min-w-[3.5rem]">{room.name() || props.title || t("chat.chatroom")}</p>
      </>} />
    </div>
  );
}
