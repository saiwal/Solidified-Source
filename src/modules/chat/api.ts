// src/modules/chat/api.ts
import { apiFetch } from "@utsukta/spa-core/lib/fetch";
import { subscribeToPush } from "@utsukta/spa-core/lib/webPush";
import { queryClient } from "@utsukta/spa-core/lib/query-client";
import { notePush } from "./bookmarks";
import type { LiveGrant, LiveMint } from "@utsukta/spa-core/lib/live";
import { currentLocale, translate } from "@utsukta/spa-core/i18n";

export interface ChatRoom {
  id: number;
  name: string;
  expire: number;
  in_room: number;
  last_msg: string | null;
  /** Newest message by someone other than the viewer (unread dot). */
  last_other: string | null;
  is_owner: boolean;
  /** Web Push on for this room (the viewer's setting; local channels). */
  push?: boolean;
}

export interface ChatRoomListResponse {
  nick: string;
  rooms: ChatRoom[];
  is_owner: boolean;
  chatrooms_installed: boolean;
}

export interface ChatRoomDetail {
  id: number;
  name: string;
  expire: number;
  in_room: number;
  is_owner: boolean;
  nick: string;
}

export interface ChatMessage {
  id: number;
  body: string;
  created: string;
  author_name: string;
  author_avatar: string;
  author_url: string;
  author_hash: string;
  author_addr?: string;
  author_network?: string;
}

export interface PresenceMember {
  hash: string;
  name: string;
  avatar: string;
  url: string;
  addr?: string;
  network?: string;
  status: string;
}

export interface ChatRoomAcl {
  allow_cid: string[];
  allow_gid: string[];
  deny_cid:  string[];
  deny_gid:  string[];
}

export interface ChatMessagesResponse {
  messages: ChatMessage[];
  /** Absent when asked with `presence: false`. */
  presence?: PresenceMember[];
  viewer_hash: string;
  room_name: string;
  /** Visitor from another hub: their own hub's /rbmark link for this room. */
  bookmark_url?: string | null;
  room_expire?: number;
  is_room_owner?: boolean;
  room_acl?: ChatRoomAcl;
}

// ── Room list ─────────────────────────────────────────────────────────────────

export async function fetchRooms(nick: string): Promise<ChatRoomListResponse> {
  const res = await apiFetch(`/spa/chat/${nick}`);
  if (!res.ok) throw new Error(`${translate("ui.load_failed")} (${res.status})`);
  const json = await res.json();
  return json.data as ChatRoomListResponse;
}

export async function fetchRoomDetail(
  nick: string,
  roomId: number,
): Promise<ChatRoomDetail> {
  const res = await apiFetch(`/spa/chat/${nick}/${roomId}`);
  if (!res.ok) throw new Error(`${translate("ui.load_failed")} (${res.status})`);
  const json = await res.json();
  return json.data as ChatRoomDetail;
}

// ── Messages ──────────────────────────────────────────────────────────────────

export async function fetchMessages(
  nick: string,
  roomId: number,
  /** Messages after this chat id (exact; ids only grow). 0 = the latest `limit`. */
  afterId = 0,
  limit = 50,
  /** false = messages only (a live `chat` event; presence has its own event). */
  presence = true,
  /** Instead: the `limit` messages just before this chat id (scrollback). */
  beforeId = 0,
): Promise<ChatMessagesResponse> {
  const res = await apiFetch(`/spa/chat/${nick}/${roomId}/messages`, {
    method: "POST",
    body: JSON.stringify({ after_id: afterId || undefined, before_id: beforeId || undefined, limit, presence: presence ? undefined : false }),
  });
  if (!res.ok) throw new Error(`${translate("ui.load_failed")} (${res.status})`);
  const json = await res.json();
  return json.data as ChatMessagesResponse;
}

export async function sendMessage(
  nick: string,
  roomId: number,
  body: string,
  mimetype = "text/bbcode",
): Promise<ChatMessage | null> {
  const res = await apiFetch(`/spa/chat/${nick}/${roomId}/send`, {
    method: "POST",
    body: JSON.stringify({ body, mimetype }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => null);
    throw new Error(err?.error?.message ?? `${translate("editor.submit_failed")} (${res.status})`);
  }
  // The stored message (hubs before it was returned: null, so the caller polls).
  return (await res.json().catch(() => null))?.data?.message ?? null;
}

/**
 * Web Push for a room here (bookmarked or not). Registers this device for push
 * first, as setChatPush does. False when the browser can't push or the hub refused.
 */
export async function setRoomPush(nick: string, roomId: number, on: boolean): Promise<boolean> {
  if (on && !(await subscribeToPush())) return false;
  const res = await apiFetch(`/spa/chat/${nick}/${roomId}/push`, { method: "POST", body: JSON.stringify({ push: on }) });
  if (!res.ok) return false;
  notePush(nick, roomId, on);
  void queryClient.invalidateQueries({ queryKey: ["chat-rooms", nick] });
  return true;
}

// ── Presence ──────────────────────────────────────────────────────────────────

export type ChatStatus = "online" | "away";

/** Resolves to the status the hub entered us with (the saved one; older hubs: undefined). */
export async function joinRoom(nick: string, roomId: number): Promise<ChatStatus | undefined> {
  const res = await apiFetch(`/spa/chat/${nick}/${roomId}/join`, {
    method: "POST",
    body: JSON.stringify({}),
  });
  return (await res.json().catch(() => null))?.data?.status;
}

/** Own presence status, saved on the hub and applied to every room we're in. */
export async function setChatStatus(nick: string, status: ChatStatus): Promise<void> {
  const res = await apiFetch(`/spa/chat/${nick}/status`, {
    method: "POST",
    body: JSON.stringify({ status }),
  });
  if (!res.ok) throw new Error(`${translate("ui.err_save")} (${res.status})`);
}

export async function leaveRoom(nick: string, roomId: number): Promise<void> {
  await apiFetch(`/spa/chat/${nick}/${roomId}/leave`, {
    method: "POST",
    body: JSON.stringify({}),
    keepalive: true, // also sent from pagehide, where a plain fetch is dropped
  });
}

// ── Room management ───────────────────────────────────────────────────────────

/** "Chat with Ada and Ben", in the app's language. */
export const roomNameFor = (names: string[]) =>
  translate("chat.room_with", { names: new Intl.ListFormat(currentLocale()).format(names) });

/** The private post that tells someone about a room opened for them. */
export const roomInviteBody = (url: string) =>
  `${translate("chat.started_message")} [url=${url}]${translate("chat.join_here")}[/url]`;

export async function createRoom(
  nick: string,
  opts: {
    name: string;
    expire: number;
    visibility: RoomVisibility;
    allow_cid?: string[];
    allow_gid?: string[];
    deny_cid?: string[];
    deny_gid?: string[];
  },
): Promise<{ id: number; name: string; visibility: string }> {
  const res = await apiFetch(`/spa/chat/${nick}/new`, {
    method: "POST",
    body: JSON.stringify(opts),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => null);
    throw new Error(err?.error?.message ?? `${translate("ui.err_save")} (${res.status})`);
  }
  const json = await res.json();
  return json.data;
}

export async function updateRoom(
  nick: string,
  roomId: number,
  opts: {
    expire?: number;
    name?: string;
    visibility?: RoomVisibility;
    allow_cid?: string[];
    allow_gid?: string[];
    deny_cid?: string[];
    deny_gid?: string[];
  },
): Promise<{ id: number; name: string; expire: number; room_acl: ChatRoomAcl }> {
  const res = await apiFetch(`/spa/chat/${nick}/${roomId}/update`, {
    method: "POST",
    body: JSON.stringify(opts),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => null);
    throw new Error(err?.error?.message ?? `${translate("ui.err_save")} (${res.status})`);
  }
  const json = await res.json();
  return json.data;
}

export async function dropRoom(nick: string, roomId: number): Promise<void> {
  const res = await apiFetch(`/spa/chat/${nick}/${roomId}/drop`, {
    method: "POST",
    body: JSON.stringify({}),
  });
  if (!res.ok) throw new Error(`${translate("ui.err_delete")} (${res.status})`);
}

// ── ACL options ───────────────────────────────────────────────────────────────

export interface AclGroup {
  id: number;
  hash: string;
  name: string;
}

export interface AclConnection {
  hash: string;
  name: string;
  avatar: string;
  url: string;
  addr: string;
}

export interface AclOptions {
  default_group: string;
  groups: AclGroup[];
  connections: AclConnection[];
}

export type RoomVisibility = 'public' | 'connections' | 'private' | 'custom';

export async function fetchAclOptions(nick: string): Promise<AclOptions> {
  const res = await apiFetch(`/spa/chat/${nick}/acl-options`);
  if (!res.ok) throw new Error(`${translate("ui.load_failed")} (${res.status})`);
  const json = await res.json();
  return json.data as AclOptions;
}

// ── Rooms on another hub (through this hub's ChatFed proxy) ──────────────────

/** A room on another hub, opened here: its URL, and where to visit it instead. */
export interface RemoteRoom {
  url: string;
  visitUrl: string;
}

/**
 * One call to a remote room: this hub signs it as you and relays the room's
 * hub's answer (`POST /spa/chatfed/proxy`). Throws on failure — a hub
 * without spa-core answers 502, and the window then links there instead.
 */
async function proxy<T>(url: string, action: string, extra: Record<string, unknown> = {}, init: RequestInit = {}): Promise<T> {
  const res = await apiFetch("/spa/chatfed/proxy", {
    method: "POST",
    body: JSON.stringify({ room_url: url, action, ...extra }),
    ...init,
  });
  if (!res.ok) {
    const err = await res.json().catch(() => null);
    throw new Error(err?.error?.message ?? `${translate("ui.load_failed")} (${res.status})`);
  }
  return (await res.json())?.data as T;
}

/** What a room session calls: this hub's chat API, or the proxy for a remote room. */
export function chatApi(nick: string, roomId: number, remote?: RemoteRoom) {
  if (!remote) return {
    messages: (afterId: number, limit: number, presence: boolean) => fetchMessages(nick, roomId, afterId, limit, presence),
    earlier: (beforeId: number, limit: number) => fetchMessages(nick, roomId, 0, limit, false, beforeId),
    send: (body: string, mimetype: string) => sendMessage(nick, roomId, body, mimetype),
    join: () => joinRoom(nick, roomId),
    leave: () => leaveRoom(nick, roomId),
  };
  const url = remote.url;
  return {
    messages: (afterId: number, limit: number, presence: boolean) =>
      proxy<ChatMessagesResponse>(url, "messages", { after_id: afterId || undefined, limit, presence: presence ? undefined : false }),
    earlier: (beforeId: number, limit: number) =>
      proxy<ChatMessagesResponse>(url, "messages", { before_id: beforeId, limit, presence: false }),
    send: async (body: string, mimetype: string) =>
      (await proxy<{ message?: ChatMessage | null }>(url, "send", { body, mimetype }))?.message ?? null,
    join: async (): Promise<ChatStatus | undefined> => { await proxy<void>(url, "join"); return undefined; },
    leave: () => proxy<void>(url, "leave", {}, { keepalive: true }), // also from pagehide
  };
}

/** A live token for a remote room's own sidecar, minted there and fetched through the proxy. */
export const remoteLiveMint = (url: string): LiveMint => async () => {
  try {
    return (await proxy<LiveGrant | null>(url, "token")) ?? null;
  } catch (e) {
    // 5xx / no SPA there: as "no live layer" (poll, ask again later); offline: retry sooner.
    return navigator.onLine ? null : undefined;
  }
};
