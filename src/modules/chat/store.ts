// src/modules/chat/store.ts
import { createEffect, createSignal, onCleanup, untrack } from "solid-js";
import * as ownLive from "@utsukta/spa-core/lib/live";
import { createLiveClient, type LiveFrame } from "@utsukta/spa-core/lib/live";
import { chatApi, remoteLiveMint, type ChatRoomListResponse, type ChatRoom, type ChatMessage, type PresenceMember, type ChatRoomAcl, type RemoteRoom, type ChatStatus } from "./api";
import { markChatSeen, markRemoteChatSeenAt } from "./unread";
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
  createRoom as apiCreate,
  dropRoom as apiDrop,
  updateRoom as apiUpdate,
  setChatStatus,
} from "./api";
import { currentNick } from "@utsukta/spa-core/store/auth-store";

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

/** Our chosen presence status, one per tab: every open room's heartbeat follows it.
 *  Seeded by a local join (the hub's saved pconfig spa/chat_status). */
const [myStatus, setMyStatus] = createSignal<ChatStatus>("online");
export { myStatus };
export async function chooseChatStatus(status: ChatStatus): Promise<void> {
  await setChatStatus(currentNick(), status);
  setMyStatus(status);
}

const LIVE_SAFETY_POLL_MS = 60_000;
const PAGE = 50;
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
 * So does `{here, away}`: the sidecar reports the open window in its
 * heartbeat, which keeps our presence (and away status, from the tab's
 * visibility) on the hub and removes it when the socket goes — a killed tab
 * or a phone that never fired pagehide included.
 *
 * `remote`: a room on another hub. Every call goes through this hub's ChatFed
 * proxy (signed as you), and live events come from *that* hub's sidecar over
 * a socket of its own. `nick` is then `<nick>@<host>`, which keeps its drafts,
 * alerts and window apart from a same-numbered room here.
 */
export function createRoomSession(nick: string, roomId: number, remote?: RemoteRoom) {
  const api = chatApi(nick, roomId, remote);
  const { liveOpen, liveSignal, liveSticky, liveSubscribe } = remote
    ? createLiveClient(remoteLiveMint(remote.url), { closeWhenIdle: true })
    : ownLive;
  const [messages, setMessages] = createSignal<ChatMessage[]>([]);
  const [presence, setPresenceSignal] = createSignal<PresenceMember[]>([]);
  // Room lists cache the member count (in_room); keep it in step with what this window sees.
  const setPresence = (p: PresenceMember[]) => {
    setPresenceSignal(p);
    if (!remote) queryClient.setQueryData<ChatRoomListResponse>(["chat-rooms", nick], (d) =>
      d && { ...d, rooms: d.rooms.map((r) => (r.id === roomId && r.in_room !== p.length ? { ...r, in_room: p.length } : r)) });
  };
  const [loading, setLoading] = createSignal(true);
  const [viewerHash, setViewerHash] = createSignal("");
  const [name, setName] = createSignal("");
  const [bookmarkUrl, setBookmarkUrl] = createSignal<string | null>(null);
  const [expire, setExpire] = createSignal(0);
  const [isOwner, setIsOwner] = createSignal(false);
  const [acl, setAcl] = createSignal<ChatRoomAcl | null>(null);
  /** A remote room that couldn't be opened from here (its hub has no SPA chat, or refused). */
  const [failed, setFailed] = createSignal(false);

  // Typers by hash → until when they show. Live only: signals from the room's other members.
  const [typers, setTypers] = createSignal<Record<string, number>>({});

  /** The room has messages older than the first one here. */
  const [hasEarlier, setHasEarlier] = createSignal(false);
  const [loadingEarlier, setLoadingEarlier] = createSignal(false);
  let fetchingEarlier = false; // the guard: a signal isn't readable back until the flush
  // ponytail: no cap once history is open (trimming would drop what's being
  // read); it lasts until the window closes. Windowing if rooms get that long.
  let cap = 200;

  let lastId = 0;
  let lastPoll = 0;
  let lastTypingSent = 0;
  let timer: ReturnType<typeof setInterval> | undefined;
  let disposed = false;
  const topic = `room:${roomId}`;

  /**
   * `fetched: false` for our own just-sent message: it doesn't advance the
   * poll cursor, since someone else's message with a lower id may not be
   * fetched yet (ids are global, so a gap can't be seen). The room's `chat`
   * event then fetches both; sorting puts them in order.
   */
  function append(msgs: ChatMessage[], fetched = true) {
    if (!msgs.length) return;
    let trimmed = false;
    setMessages((prev) => {
      const existingIds = new Set(prev.map((m) => m.id));
      const fresh = msgs.filter((m) => !existingIds.has(m.id));
      if (!fresh.length) return prev;
      const next = [...prev, ...fresh].sort((a, b) => a.id - b.id);
      trimmed = next.length > cap;
      return trimmed ? next.slice(next.length - cap) : next;
    });
    if (trimmed) setHasEarlier(true);
    if (fetched) lastId = Math.max(lastId, msgs[msgs.length - 1].id);
  }

  /**
   * Prepend the page before the first message. `commit` wraps the list update,
   * so the view can hold its scroll position across it. Throws on failure.
   */
  async function loadEarlier(commit: (update: () => void) => void): Promise<void> {
    const first = untrack(messages)[0]?.id;
    if (fetchingEarlier || !first || !untrack(hasEarlier)) return;
    fetchingEarlier = true;
    cap = Infinity;
    setLoadingEarlier(true);
    try {
      const page = (await api.earlier(first, PAGE)).messages;
      if (disposed) return;
      // A remote hub without `before_id` answers with its latest page: nothing older in it.
      const older = page.filter((m) => m.id < first);
      commit(() => {
        setMessages((prev) => [...older, ...prev]);
        setHasEarlier(older.length === PAGE);
        setLoadingEarlier(false);
      });
    } finally {
      fetchingEarlier = false;
      setLoadingEarlier(false);
    }
  }

  /** `withPresence: false` for a live `chat` event: presence changes come as their own event. */
  async function poll(withPresence = true): Promise<void> {
    if (withPresence) lastPoll = Date.now();
    try {
      const data = await api.messages(lastId, PAGE, withPresence);
      if (disposed) return;
      append(data.messages);
      if (data.presence) setPresence(data.presence);
    } catch {
      // silently retry
    }
  }

  void (async () => {
    let unreachable = false; // not failed(): a write isn't readable back until the flush
    try {
      const st = await api.join();
      if (st) setMyStatus(st);
      const data = await api.messages(0, PAGE, true);
      if (disposed) return;
      { setMessages(data.messages);
        setHasEarlier(data.messages.length === PAGE);
        setPresence(data.presence ?? []);
        if (data.viewer_hash)           setViewerHash(data.viewer_hash);
        if (data.room_name)             setName(data.room_name);
        if (data.bookmark_url)          setBookmarkUrl(data.bookmark_url);
        if (data.room_expire != null)   setExpire(data.room_expire);
        if (data.is_room_owner != null) setIsOwner(data.is_room_owner);
        if (data.room_acl)              setAcl(data.room_acl);
        if (data.messages.length > 0)
          lastId = data.messages[data.messages.length - 1].id; }
    } catch {
      // A local room falls through to polling — the next tick may succeed. A
      // remote one stops here: the window offers to open it on its own hub.
      if (remote) setFailed((unreachable = true));
    } finally {
      setLoading(false);
    }
    if (unreachable) return;
    // The window can close while the join is still in flight.
    // Read in a timer, outside any computation: untracked on purpose.
    if (!disposed) timer = setInterval(() => {
      if (untrack(liveOpen) && Date.now() - lastPoll < LIVE_SAFETY_POLL_MS) return;
      void poll();
    }, 3000);
  })();

  function onLive(f: LiveFrame) {
    if (f.type === "chat") return void poll(false);
    if (f.type === "presence") return void poll();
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
  // Away when the tab is hidden, or when we chose away (then visibility can't flip it back).
  const here = () => liveSticky(topic, { here: true, away: document.visibilityState !== "visible" || untrack(myStatus) === "away" });
  createEffect(myStatus, () => { here(); });
  document.addEventListener("visibilitychange", here);

  // Closing the tab never runs onCleanup, and a stale presence row makes the
  // owner's hub skip this viewer's ChatFed notices until Cron clears it.
  // pagehide also fires on entering the bfcache, so rejoin if we come back.
  const onPageHide = () => void api.leave().catch(() => {});
  const onPageShow = (e: PageTransitionEvent) => {
    if (e.persisted && !disposed) void api.join().catch(() => {});
  };
  window.addEventListener("pagehide", onPageHide);
  window.addEventListener("pageshow", onPageShow);

  onCleanup(() => {
    disposed = true;
    document.removeEventListener("visibilitychange", here);
    // Another subscriber (the unread badge) may keep the topic joined: say we left.
    liveSignal(topic, { here: false });
    liveSticky(topic, undefined);
    offLive();
    clearInterval(timer);
    window.removeEventListener("pagehide", onPageHide);
    window.removeEventListener("pageshow", onPageShow);
    api.leave().catch(() => {}); // best-effort
  });

  return {
    nick,
    roomId,
    remote,
    failed,
    /** Remember the newest message seen (the unread dot compares against it). */
    markSeen(created: string) {
      if (remote) markRemoteChatSeenAt(remote.url, created);
      else markChatSeen(nick, roomId, created);
    },
    messages,
    hasEarlier,
    loadingEarlier,
    loadEarlier,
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
      const mine = await api.send(body, mimetype);
      // Shown at once; an older hub doesn't return it, so poll there.
      if (mine && !disposed) append([mine], false);
      else await poll();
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
