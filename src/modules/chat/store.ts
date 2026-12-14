// src/modules/chat/store.ts
import { createSignal, onCleanup, untrack } from "solid-js";
import { liveOpen, liveSignal, liveSubscribe, type LiveFrame } from "@utsukta/spa-core/lib/live";
import type { ChatRoom, ChatMessage, PresenceMember, ChatRoomAcl } from "./api";
import type { MimeType } from "@utsukta/spa-core/lib/mimetypes";
import { aclIsRestricted, type aclPayload } from "@/shared/editor/components/acl-mode";
import { queryClient } from "@utsukta/spa-core/lib/query-client";

// ChatRoomsListWidget / RoomCardWidget cache room lists by query.
const invalidateRoomQueries = () => {
  void queryClient.invalidateQueries({ queryKey: ["chat-rooms"] });
  void queryClient.invalidateQueries({ queryKey: ["chat-room"] });
};
import {
  fetchRooms,
  fetchMessages,
  sendMessage as apiSendMessage,
  joinRoom as apiJoin,
  leaveRoom as apiLeave,
  createRoom as apiCreate,
  dropRoom as apiDrop,
  updateRoom as apiUpdate,
} from "./api";

// ── Room list state (persists across navigation) ───────────────────────────────

const [rooms, setRooms] = createSignal<ChatRoom[]>([]);
const [roomsLoading, setRoomsLoading] = createSignal(false);
const [isOwner, setIsOwner] = createSignal(false);
const [chatroomsInstalled, setChatroomsInstalled] = createSignal(true);

export { rooms, roomsLoading, isOwner, chatroomsInstalled };

export async function loadRooms(nick: string): Promise<void> {
  if (roomsLoading()) return;
  setRoomsLoading(true);
  try {
    const data = await fetchRooms(nick);
    { setRooms(data.rooms);
      setIsOwner(data.is_owner);
      setChatroomsInstalled(data.chatrooms_installed); }
  } finally {
    setRoomsLoading(false);
  }
}

// ── Room sessions ─────────────────────────────────────────────────────────────

const LIVE_SAFETY_POLL_MS = 60_000;
const TYPING_SIGNAL_MS = 3_000; // send "typing" at most this often
const TYPING_SHOWN_MS = 5_000;  // show a typer this long after their last signal

/**
 * One joined room: its own messages, presence and 3 s poller, so several chat
 * windows can be open at once. Must be created under an owner (ChatWindow) —
 * leaving the room and stopping the poller hang off its cleanup.
 *
 * With the hub's live layer (lib/live) a new message or a join/leave arrives
 * as an event on `room:<id>` and polls at once; the 3 s poll then only runs
 * every minute, as a safety net. Typing indicators exist only while live.
 */
export function createRoomSession(nick: string, roomId: number) {
  const [messages, setMessages] = createSignal<ChatMessage[]>([]);
  const [presence, setPresence] = createSignal<PresenceMember[]>([]);
  const [loading, setLoading] = createSignal(true);
  const [viewerHash, setViewerHash] = createSignal("");
  const [name, setName] = createSignal("");
  const [bookmarkUrl, setBookmarkUrl] = createSignal<string | null>(null);
  const [expire, setExpire] = createSignal(0);
  const [isOwner, setIsOwner] = createSignal(false);
  const [acl, setAcl] = createSignal<ChatRoomAcl | null>(null);

  // Typers by hash → until when they show. Live only: signals from the room's other members.
  const [typers, setTypers] = createSignal<Record<string, number>>({});

  let lastId = 0;
  let lastPoll = 0;
  let lastTypingSent = 0;
  let timer: ReturnType<typeof setInterval> | undefined;
  let disposed = false;
  const topic = `room:${roomId}`;

  async function poll(): Promise<void> {
    lastPoll = Date.now();
    try {
      const data = await fetchMessages(nick, roomId, lastId, 50);
      if (disposed) return;
      { if (data.messages.length > 0) {
          setMessages((prev) => {
            const existingIds = new Set(prev.map((m) => m.id));
            const next = [...prev, ...data.messages.filter((m) => !existingIds.has(m.id))];
            // Cap at 200 messages
            return next.length > 200 ? next.slice(next.length - 200) : next;
          });
          lastId = Math.max(lastId, data.messages[data.messages.length - 1].id);
        }
        setPresence(data.presence); }
    } catch {
      // silently retry
    }
  }

  void (async () => {
    try {
      await apiJoin(nick, roomId);
      const data = await fetchMessages(nick, roomId, 0, 50);
      if (disposed) return;
      { setMessages(data.messages);
        setPresence(data.presence);
        if (data.viewer_hash)           setViewerHash(data.viewer_hash);
        if (data.room_name)             setName(data.room_name);
        if (data.bookmark_url)          setBookmarkUrl(data.bookmark_url);
        if (data.room_expire != null)   setExpire(data.room_expire);
        if (data.is_room_owner != null) setIsOwner(data.is_room_owner);
        if (data.room_acl)              setAcl(data.room_acl);
        if (data.messages.length > 0)
          lastId = data.messages[data.messages.length - 1].id; }
    } catch {
      // fall through to polling — the next tick may succeed
    } finally {
      setLoading(false);
    }
    // The window can close while the join is still in flight.
    // Read in a timer, outside any computation: untracked on purpose.
    if (!disposed) timer = setInterval(() => {
      if (untrack(liveOpen) && Date.now() - lastPoll < LIVE_SAFETY_POLL_MS) return;
      void poll();
    }, 3000);
  })();

  function onLive(f: LiveFrame) {
    if (f.type === "chat" || f.type === "presence") return void poll();
    if (f.type === "signal" && f.from && f.from !== untrack(viewerHash) && f.data?.typing !== undefined) {
      setTypers((prev) => {
        const next = { ...prev };
        if (f.data.typing) next[f.from!] = Date.now() + TYPING_SHOWN_MS;
        else delete next[f.from!];
        return next;
      });
      // Expire it even if no "stopped" signal arrives.
      setTimeout(() => setTypers((prev) => {
        const next = { ...prev };
        for (const [h, until] of Object.entries(next)) if (until <= Date.now()) delete next[h];
        return next;
      }), TYPING_SHOWN_MS + 100);
    }
  }
  const offLive = liveSubscribe(topic, onLive);

  // Closing the tab never runs onCleanup, and a stale presence row makes the
  // owner's hub skip this viewer's ChatFed notices until Cron clears it.
  // pagehide also fires on entering the bfcache, so rejoin if we come back.
  const onPageHide = () => void apiLeave(nick, roomId).catch(() => {});
  const onPageShow = (e: PageTransitionEvent) => {
    if (e.persisted && !disposed) void apiJoin(nick, roomId).catch(() => {});
  };
  window.addEventListener("pagehide", onPageHide);
  window.addEventListener("pageshow", onPageShow);

  onCleanup(() => {
    disposed = true;
    offLive();
    clearInterval(timer);
    window.removeEventListener("pagehide", onPageHide);
    window.removeEventListener("pageshow", onPageShow);
    apiLeave(nick, roomId).catch(() => {}); // best-effort
  });

  return {
    nick,
    roomId,
    messages,
    presence,
    loading,
    viewerHash,
    name,
    bookmarkUrl,
    expire,
    isOwner,
    acl,
    /** Names of the members typing now (live only). */
    typing: () => {
      const t = typers();
      return presence().filter((p) => t[p.hash]).map((p) => p.name);
    },
    /** Call on composer input: tells the room "typing", at most every 3 s. */
    typed() {
      if (Date.now() - lastTypingSent < TYPING_SIGNAL_MS) return;
      if (liveSignal(topic, { typing: true })) lastTypingSent = Date.now();
    },
    /** Throws on failure, so the composer store can surface it. */
    async send(body: string, mimetype: MimeType = "text/bbcode"): Promise<void> {
      lastTypingSent = 0;
      liveSignal(topic, { typing: false });
      await apiSendMessage(nick, roomId, body, mimetype);
      // Poll right away so the message appears without waiting for the interval
      await poll();
    },
    /** Rewrite who may see/join the room — AclPicker state as aclPayload(). */
    async setVisibility(p: ReturnType<typeof aclPayload>): Promise<void> {
      const { scope, ...lists } = p;
      const result = await apiUpdate(nick, roomId, { ...lists, visibility: scope ?? (aclIsRestricted(lists) ? "custom" : "public") });
      setAcl(result.room_acl);
    },
    async setExpire(minutes: number): Promise<void> {
      const result = await apiUpdate(nick, roomId, { expire: minutes });
      setExpire(result.expire);
      setRooms((prev) => prev.map((r) => r.id === roomId ? { ...r, expire: result.expire } : r));
    },
  };
}

export type RoomSession = ReturnType<typeof createRoomSession>;

// ── Room management ───────────────────────────────────────────────────────────

export async function createChatRoom(
  nick: string,
  opts: {
    name: string;
    expire: number;
    visibility: import('./api').RoomVisibility;
    allow_cid?: string[];
    allow_gid?: string[];
    deny_cid?: string[];
    deny_gid?: string[];
  },
): Promise<{ id: number; name: string }> {
  const room = await apiCreate(nick, opts);
  invalidateRoomQueries();
  await loadRooms(nick);
  return room;
}

export async function deleteChatRoom(
  nick: string,
  roomId: number,
): Promise<void> {
  await apiDrop(nick, roomId);
  invalidateRoomQueries();
  setRooms((prev) => prev.filter((r) => r.id !== roomId));
}
