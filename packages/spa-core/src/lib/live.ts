/**
 * The live layer's client: one WebSocket per tab to the hub's optional Bun
 * sidecar (packages/spa-live). On a hub without it, the token request answers
 * null and nothing here does anything: callers keep their polling.
 * Protocol: src/docs/dev/en/3-data/live-protocol.md.
 *
 *   const off = liveSubscribe(`room:${id}`, (f) => { if (f.type === "chat") refetch(); });
 *   liveOpen()               // reactive: true while the socket is up (poll slower then)
 *   liveSignal(topic, data)  // ephemeral to the topic's other members (typing)
 *   liveSticky(topic, data)  // a signal re-sent on every (re)join, e.g. chat `{here}`
 *   liveOnBinary / liveSendBinary  // a `doc:` topic's Yjs messages (lib/collab.ts)
 *
 * Events carry ids, never content: fetch the change through /spa/* as usual.
 *
 * `createLiveClient(mint)` makes another such client against a different
 * sidecar — a chat room on another hub, whose token comes through this hub's
 * ChatFed proxy (chat/remoteRoom.ts).
 */
import { createSignal, untrack } from "solid-js";
import { apiFetch } from "./fetch";
import { currentHash } from "../store/auth-store";

export type LiveFrame = {
  v: number;
  type: string;
  id: string;
  topic?: string;
  /** On a `signal`: the sender's xchan hash, set by the sidecar from its token. */
  from?: string;
  data?: any;
};
type Handler = (f: LiveFrame) => void;
export type LiveGrant = { url: string; v: number; token: string; topics: string[] };
/** A token for these topics: null = no live layer (or not for us); undefined = try again. */
export type LiveMint = (topics: string[]) => Promise<LiveGrant | null | undefined>;

export const LIVE_V = 1;
const OFF_RETRY_MS = 5 * 60_000; // hub has no live layer: ask again this much later
const MAX_BACKOFF_MS = 60_000;

export function createLiveClient(mint: LiveMint, opts: {
  /** Close the socket once nothing is subscribed (a client per remote room). */
  closeWhenIdle?: boolean;
} = {}) {
  const [liveOpen, setLiveOpen] = createSignal(false);

  const handlers = new Map<string, Set<Handler>>();
  const binHandlers = new Map<string, Set<(payload: Uint8Array) => void>>();
  const joined = new Set<string>(); // topics the sidecar has us in
  const seen = new Set<string>();   // delivery is at-least-once: drop repeats by id
  const sticky = new Map<string, unknown>(); // liveSticky: topic → signal to repeat on join
  let ws: WebSocket | null = null;
  let connecting = false;
  let retries = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;

  function later(ms: number) {
    clearTimeout(timer);
    timer = setTimeout(() => { if (handlers.size) void connect(); }, ms);
  }

  async function connect() {
    if (connecting || ws) return;
    connecting = true;
    const g = await mint([...handlers.keys()]);
    connecting = false;
    if (!handlers.size) return; // everyone left while the token was in flight
    // An unknown protocol version counts as no live layer: keep polling.
    if (g === null || (g && g.v !== LIVE_V)) return later(OFF_RETRY_MS);
    if (!g) return later(Math.min(1000 * 2 ** retries++, MAX_BACKOFF_MS));

    const sock = new WebSocket(`${g.url}?token=${encodeURIComponent(g.token)}`);
    sock.binaryType = "arraybuffer";
    ws = sock;
    sock.onopen = () => {
      retries = 0;
      g.topics.forEach((t) => joined.add(t));
      g.topics.forEach(resendSticky);
      setLiveOpen(true);
      // Topics subscribed while the token was in flight.
      const missing = [...handlers.keys()].filter((t) => !joined.has(t));
      if (missing.length) void join(missing);
    };
    sock.onmessage = (e) => (typeof e.data === "string" ? dispatch(e.data) : dispatchBinary(new Uint8Array(e.data)));
    sock.onclose = () => {
      if (ws !== sock) return;
      ws = null;
      joined.clear();
      setLiveOpen(false);
      later(Math.min(1000 * 2 ** retries++, MAX_BACKOFF_MS));
    };
  }

  async function join(topics: string[]) {
    const g = await mint(topics);
    if (!g || !ws || ws.readyState !== WebSocket.OPEN) return;
    g.topics.forEach((t) => joined.add(t));
    ws.send(JSON.stringify({ type: "sub", token: g.token }));
    g.topics.forEach(resendSticky);
  }

  function resendSticky(topic: string) {
    if (sticky.has(topic)) liveSignal(topic, sticky.get(topic));
  }

  function dispatch(raw: string) {
    let f: LiveFrame;
    try { f = JSON.parse(raw); } catch { return; }
    if (seen.has(f.id)) return;
    seen.add(f.id);
    if (seen.size > 500) seen.delete(seen.values().next().value!);
    if (f.type === "error") console.debug("[live]", f.data ?? f);
    if (f.topic) handlers.get(f.topic)?.forEach((h) => h(f));
  }

  // Binary frames: [uint16 topic length][topic][payload] (packages/spa-live binFrame).
  function dispatchBinary(buf: Uint8Array) {
    if (buf.length < 2) return;
    const n = (buf[0] << 8) | buf[1];
    const topic = new TextDecoder().decode(buf.subarray(2, 2 + n));
    binHandlers.get(topic)?.forEach((h) => h(buf.subarray(2 + n)));
  }

  /** A joined `doc:` topic's binary messages (Yjs sync/awareness). Returns the off. */
  function liveOnBinary(topic: string, handler: (payload: Uint8Array) => void): () => void {
    let set = binHandlers.get(topic);
    if (!set) binHandlers.set(topic, (set = new Set()));
    set.add(handler);
    return () => {
      set.delete(handler);
      if (!set.size && binHandlers.get(topic) === set) binHandlers.delete(topic);
    };
  }

  /** Send a binary message on a joined topic. False when not live. */
  function liveSendBinary(topic: string, payload: Uint8Array): boolean {
    if (!ws || ws.readyState !== WebSocket.OPEN || !joined.has(topic)) return false;
    const t = new TextEncoder().encode(topic);
    const out = new Uint8Array(2 + t.length + payload.length);
    out[0] = t.length >> 8;
    out[1] = t.length & 255;
    out.set(t, 2);
    out.set(payload, 2 + t.length);
    ws.send(out);
    return true;
  }

  /** Receive a topic's events while subscribed. Returns the unsubscribe — return it from an effect. */
  function liveSubscribe(topic: string, handler: Handler): () => void {
    let set = handlers.get(topic);
    if (!set) handlers.set(topic, (set = new Set()));
    set.add(handler);
    if (ws?.readyState === WebSocket.OPEN && !joined.has(topic)) void join([topic]);
    else if (!ws) void connect();

    return () => {
      set.delete(handler);
      if (set.size || handlers.get(topic) !== set) return;
      handlers.delete(topic);
      sticky.delete(topic);
      if (joined.delete(topic) && ws?.readyState === WebSocket.OPEN)
        ws.send(JSON.stringify({ type: "unsub", topic }));
      if (opts.closeWhenIdle && !handlers.size) {
        clearTimeout(timer);
        const sock = ws;
        ws = null; // before close(): its onclose then neither resets state nor reconnects
        joined.clear();
        setLiveOpen(false);
        sock?.close();
      }
    };
  }

  /** Is the socket up and the sidecar sending us `topic`? False for a topic the token refused. */
  function liveJoined(topic: string): boolean {
    return ws?.readyState === WebSocket.OPEN && joined.has(topic);
  }

  /** Send an ephemeral signal to a joined topic's other members. False when not live. */
  function liveSignal(topic: string, data: unknown): boolean {
    if (!ws || ws.readyState !== WebSocket.OPEN || !joined.has(topic)) return false;
    ws.send(JSON.stringify({ type: "signal", topic, data }));
    return true;
  }

  /**
   * A signal that holds while it's set: sent now if joined, and again whenever
   * the topic is (re)joined — the sidecar forgets a socket's signals when it
   * drops. `undefined` clears it (send the "off" signal yourself first).
   * Cleared too when the topic's last handler unsubscribes.
   */
  function liveSticky(topic: string, data: unknown): void {
    if (data === undefined) return void sticky.delete(topic);
    sticky.set(topic, data);
    liveSignal(topic, data);
  }

  return { liveOpen, liveJoined, liveSubscribe, liveSignal, liveSticky, liveOnBinary, liveSendBinary };
}

export type LiveClient = ReturnType<typeof createLiveClient>;

// ── This hub's sidecar ──

const own = createLiveClient(async (topics) => {
  try {
    const res = await apiFetch("/spa/live/token", { method: "POST", body: JSON.stringify({ topics }) }, false);
    if (res.status === 401 || res.status === 404) return null;
    if (!res.ok) return undefined;
    return ((await res.json())?.data as LiveGrant | null) ?? null;
  } catch {
    return undefined; // offline
  }
});

export const { liveOpen, liveJoined, liveSubscribe, liveSignal, liveSticky, liveOnBinary, liveSendBinary } = own;

/**
 * The local viewer's own topic: DMs (`dm`), notifications (`notify`), messages
 * in rooms they own (`chat`), ChatFed notices (`chat_remote`). A no-op for
 * visitors, whose own topic lives on their home hub.
 */
export function liveSubscribeUser(handler: Handler): () => void {
  // Read once: the hash doesn't change within a session.
  const hash = untrack(currentHash);
  return hash ? own.liveSubscribe(`user:${hash}`, handler) : () => {};
}

/** liveJoined for the viewer's own topic: false for visitors and until it's joined. */
export function liveJoinedUser(): boolean {
  const hash = untrack(currentHash);
  return !!hash && own.liveJoined(`user:${hash}`);
}
