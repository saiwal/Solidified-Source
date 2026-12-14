/**
 * The live layer's client: one WebSocket per tab to the hub's optional Bun
 * sidecar (packages/spa-live). On a hub without it, the token request answers
 * null and nothing here does anything: callers keep their polling.
 * Protocol: src/docs/dev/en/3-data/live-protocol.md.
 *
 *   const off = liveSubscribe(`room:${id}`, (f) => { if (f.type === "chat") refetch(); });
 *   liveOpen()               // reactive: true while the socket is up (poll slower then)
 *   liveSignal(topic, data)  // ephemeral to the topic's other members (typing, presence)
 *   liveOnBinary / liveSendBinary  // a `doc:` topic's Yjs messages (lib/collab.ts)
 *
 * Events carry ids, never content: fetch the change through /spa/* as usual.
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
type Grant = { url: string; v: number; token: string; topics: string[] };

const V = 1;
const OFF_RETRY_MS = 5 * 60_000; // hub has no live layer: ask again this much later
const MAX_BACKOFF_MS = 60_000;

const [liveOpen, setLiveOpen] = createSignal(false);
export { liveOpen };

const handlers = new Map<string, Set<Handler>>();
const binHandlers = new Map<string, Set<(payload: Uint8Array) => void>>();
const joined = new Set<string>(); // topics the sidecar has us in
const seen = new Set<string>();   // delivery is at-least-once: drop repeats by id
let ws: WebSocket | null = null;
let connecting = false;
let retries = 0;
let timer: ReturnType<typeof setTimeout> | undefined;

/** null = this hub has no live layer (or we may not use it); undefined = try again. */
async function mint(topics: string[]): Promise<Grant | null | undefined> {
  try {
    const res = await apiFetch("/spa/live/token", { method: "POST", body: JSON.stringify({ topics }) }, false);
    if (res.status === 401 || res.status === 404) return null;
    if (!res.ok) return undefined;
    const g = (await res.json())?.data as Grant | null;
    return g && g.v === V ? g : null;
  } catch {
    return undefined; // offline
  }
}

function later(ms: number) {
  clearTimeout(timer);
  timer = setTimeout(() => { if (handlers.size) void connect(); }, ms);
}

async function connect() {
  if (connecting || ws) return;
  connecting = true;
  const g = await mint([...handlers.keys()]);
  connecting = false;
  if (g === null) return later(OFF_RETRY_MS);
  if (!g) return later(Math.min(1000 * 2 ** retries++, MAX_BACKOFF_MS));

  const sock = new WebSocket(`${g.url}?token=${encodeURIComponent(g.token)}`);
  sock.binaryType = "arraybuffer";
  ws = sock;
  sock.onopen = () => {
    retries = 0;
    g.topics.forEach((t) => joined.add(t));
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
export function liveOnBinary(topic: string, handler: (payload: Uint8Array) => void): () => void {
  let set = binHandlers.get(topic);
  if (!set) binHandlers.set(topic, (set = new Set()));
  set.add(handler);
  return () => {
    set.delete(handler);
    if (!set.size && binHandlers.get(topic) === set) binHandlers.delete(topic);
  };
}

/** Send a binary message on a joined topic. False when not live. */
export function liveSendBinary(topic: string, payload: Uint8Array): boolean {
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
export function liveSubscribe(topic: string, handler: Handler): () => void {
  let set = handlers.get(topic);
  if (!set) handlers.set(topic, (set = new Set()));
  set.add(handler);
  if (ws?.readyState === WebSocket.OPEN && !joined.has(topic)) void join([topic]);
  else if (!ws) void connect();

  return () => {
    set.delete(handler);
    if (set.size || handlers.get(topic) !== set) return;
    handlers.delete(topic);
    if (joined.delete(topic) && ws?.readyState === WebSocket.OPEN)
      ws.send(JSON.stringify({ type: "unsub", topic }));
  };
}

/** Send an ephemeral signal to a joined topic's other members. False when not live. */
export function liveSignal(topic: string, data: unknown): boolean {
  if (!ws || ws.readyState !== WebSocket.OPEN || !joined.has(topic)) return false;
  ws.send(JSON.stringify({ type: "signal", topic, data }));
  return true;
}

/**
 * The local viewer's own topic: DMs (`dm`), notifications (`notify`), messages
 * in rooms they own (`chat`), ChatFed notices (`chat_remote`). A no-op for
 * visitors, whose own topic lives on their home hub.
 */
export function liveSubscribeUser(handler: Handler): () => void {
  // Read once: the hash doesn't change within a session.
  const hash = untrack(currentHash);
  return hash ? liveSubscribe(`user:${hash}`, handler) : () => {};
}
