// The live sidecar: one Bun process holding the hub's WebSockets, so PHP-FPM
// never holds a connection open. It knows nothing about Hubzilla: PHP signs a
// token naming the topics a client may join, PHP posts "topic X changed"
// events, and this process fans them out. Co-editing rooms (`doc:` topics)
// hold a Yjs document each, seeded from the hub. Its only dependencies are
// yjs/y-protocols/lib0, bundled by the theme build into one `server.js`
// (`bun spa-live/server.js`); in this repo `bun server.ts` runs it directly.
//
// Protocol: src/docs/dev/en/3-data/live-protocol.md (hubzilla-spa).
// Env: LIVE_SECRET (required, = the hub's config spa.live_secret), HUB_URL
// (for the heartbeat), LIVE_HOST (127.0.0.1), LIVE_PORT (7789).

import { createHmac, timingSafeEqual, randomUUID } from "node:crypto";
import type { Server, ServerWebSocket } from "bun";
import * as Y from "yjs";
import * as syncProtocol from "y-protocols/sync";
import * as awarenessProtocol from "y-protocols/awareness";
import * as encoding from "lib0/encoding";
import * as decoding from "lib0/decoding";

export const V = 1;
const MAX_SIGNAL = 4096;          // bytes of a client signal's data (typing, presence)
const SIGNALS_PER_SEC = 20;
const HEARTBEAT_MS = 30_000;
/** A co-editing room outlives its last member this long: a reload or a short drop keeps the draft. */
export const ROOM_GRACE_MS = 10 * 60_000;
const MSG_SYNC = 0;
const MSG_AWARENESS = 1;
/** y-websocket's "send me everyone's awareness" (a client that joined late). */
const MSG_QUERY_AWARENESS = 3;

type Claims = { v: number; sub: string; topics: string[]; w?: string[]; exp: number };
type Conn = {
  sub: string;
  topics: Set<string>;
  /** The `doc:` topics this observer may edit (claim `w`); the rest are read-only. */
  write: Set<string>;
  /** The `doc:` topics whose room this connection is in (seeded and synced). */
  docs: Set<string>;
  /** `room:` topics whose window is open here (a `{here}` signal) → online/away; the heartbeat reports them. */
  here: Map<string, "online" | "away">;
  win: number;
  count: number;
};
type WS = ServerWebSocket<Conn>;
type Room = {
  doc: Y.Doc;
  aw: awarenessProtocol.Awareness;
  /** A fresh id per room: a client whose copy came from an older room starts over. */
  gen: string;
  /** Members → the awareness client ids each controls (removed when it leaves). */
  conns: Map<WS, Set<number>>;
  ready: Promise<boolean>;
  drop?: ReturnType<typeof setTimeout>;
};

/** A binary frame: [uint16 topic length][topic][a y-protocols message]. */
export function binFrame(topic: string, payload: Uint8Array): Uint8Array {
  const t = new TextEncoder().encode(topic);
  const out = new Uint8Array(2 + t.length + payload.length);
  out[0] = t.length >> 8;
  out[1] = t.length & 255;
  out.set(t, 2);
  out.set(payload, 2 + t.length);
  return out;
}

export function readBin(buf: Uint8Array): { topic: string; payload: Uint8Array } | null {
  if (buf.length < 2) return null;
  const n = (buf[0] << 8) | buf[1];
  if (buf.length < 2 + n) return null;
  return { topic: new TextDecoder().decode(buf.subarray(2, 2 + n)), payload: buf.subarray(2 + n) };
}

export function sign(secret: string, s: string): string {
  return createHmac("sha256", secret).update(s).digest("hex");
}

function sigOk(secret: string, payload: string, sig: string): boolean {
  const a = Buffer.from(sign(secret, payload));
  const b = Buffer.from(sig);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** A token minted by PHP's Live::token(): `<base64url json>.<hex hmac>`. */
export function readToken(secret: string, token: string, now = Date.now() / 1000): Claims | null {
  const [p, sig] = token.split(".");
  if (!p || !sig || !sigOk(secret, p, sig)) return null;
  try {
    const c = JSON.parse(Buffer.from(p, "base64url").toString());
    if (c.v !== V || typeof c.sub !== "string" || !Array.isArray(c.topics) || !(c.exp > now)) return null;
    return c;
  } catch {
    return null;
  }
}

const frame = (type: string, rest: Record<string, unknown> = {}) =>
  JSON.stringify({ v: V, type, id: randomUUID(), ...rest });

export function start(opts: {
  secret: string;
  host?: string;
  port?: number;
  hub?: string;
  /** A doc's current source, or null; default: ask the hub (`POST /spa/live/seed`). */
  seed?: (topic: string) => Promise<string | null>;
  graceMs?: number;
}) {
  const { secret } = opts;
  const grace = opts.graceMs ?? ROOM_GRACE_MS;
  const rooms = new Map<string, Room>();
  const socks = new Set<WS>();

  async function seedFromHub(topic: string): Promise<string | null> {
    if (!opts.hub) return null;
    const body = JSON.stringify({ ts: Math.floor(Date.now() / 1000), topic });
    try {
      const res = await fetch(`${opts.hub.replace(/\/$/, "")}/spa/live/seed`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Live-Sig": sign(secret, body) },
        body,
      });
      if (!res.ok) return null;
      const t = (await res.json())?.data?.text;
      return typeof t === "string" ? t : null;
    } catch {
      return null;
    }
  }
  const seed = opts.seed ?? seedFromHub;

  // ── Co-editing rooms ───────────────────────────────────────────────────
  // The hub stays the source of truth: a room is a shared draft that people
  // still save through the normal endpoints. Seeded here, never by a client —
  // two first joiners each inserting the body would merge into two copies.

  function openRoom(topic: string): Room {
    const doc = new Y.Doc();
    const aw = new awarenessProtocol.Awareness(doc);
    aw.setLocalState(null); // the server itself is nobody
    const room: Room = {
      doc,
      aw,
      gen: randomUUID(),
      conns: new Map(),
      ready: seed(topic).then((text) => {
        if (text === null) return false;
        doc.getText("body").insert(0, text);
        return true;
      }),
    };
    void room.ready.then((ok) => { if (!ok && rooms.get(topic) === room) rooms.delete(topic); });
    doc.on("update", (update: Uint8Array, origin: unknown) => {
      const e = encoding.createEncoder();
      encoding.writeVarUint(e, MSG_SYNC);
      syncProtocol.writeUpdate(e, update);
      const f = binFrame(topic, encoding.toUint8Array(e));
      // Everyone else in the room (Bun's ws.publish skips the sender).
      if (origin && room.conns.has(origin as WS)) (origin as WS).publish(topic, f);
      else server.publish(topic, f);
    });
    aw.on("update", ({ added, updated, removed }: { added: number[]; updated: number[]; removed: number[] }, origin: unknown) => {
      const mine = room.conns.get(origin as WS);
      if (mine) { added.forEach((id) => mine.add(id)); removed.forEach((id) => mine.delete(id)); }
      const changed = [...added, ...updated, ...removed];
      const e = encoding.createEncoder();
      encoding.writeVarUint(e, MSG_AWARENESS);
      encoding.writeVarUint8Array(e, awarenessProtocol.encodeAwarenessUpdate(aw, changed));
      server.publish(topic, binFrame(topic, encoding.toUint8Array(e)));
    });
    rooms.set(topic, room);
    return room;
  }

  async function joinDoc(ws: WS, topic: string) {
    const room = rooms.get(topic) ?? openRoom(topic);
    clearTimeout(room.drop);
    room.conns.set(ws, room.conns.get(ws) ?? new Set());
    const ok = await room.ready;
    if (!ws.data.topics.has(topic) || ws.readyState !== 1) return; // left meanwhile
    if (!ok) {
      room.conns.delete(ws);
      ws.data.topics.delete(topic);
      return ws.send(frame("error", { topic, data: { message: "document unavailable" } }));
    }
    ws.data.docs.add(topic);
    ws.subscribe(topic);
    ws.send(frame("doc", { topic, data: { gen: room.gen, write: ws.data.write.has(topic) } }));
    const e = encoding.createEncoder();
    encoding.writeVarUint(e, MSG_SYNC);
    syncProtocol.writeSyncStep1(e, room.doc);
    ws.send(binFrame(topic, encoding.toUint8Array(e)));
    const states = [...room.aw.getStates().keys()];
    if (states.length) {
      const a = encoding.createEncoder();
      encoding.writeVarUint(a, MSG_AWARENESS);
      encoding.writeVarUint8Array(a, awarenessProtocol.encodeAwarenessUpdate(room.aw, states));
      ws.send(binFrame(topic, encoding.toUint8Array(a)));
    }
  }

  function leaveDoc(ws: WS, topic: string) {
    ws.data.docs.delete(topic);
    const room = rooms.get(topic);
    const ids = room?.conns.get(ws);
    if (!room || !ids) return;
    room.conns.delete(ws);
    if (ids.size) awarenessProtocol.removeAwarenessStates(room.aw, [...ids], null);
    if (!room.conns.size)
      room.drop = setTimeout(() => {
        if (room.conns.size || rooms.get(topic) !== room) return;
        rooms.delete(topic);
        room.doc.destroy();
      }, grace);
  }

  function join(ws: WS, t: string) {
    ws.data.topics.add(t);
    if (t.startsWith("doc:")) void joinDoc(ws, t);
    else ws.subscribe(t);
  }

  function onBinary(ws: WS, raw: Uint8Array) {
    const m = readBin(raw);
    if (!m || !ws.data.docs.has(m.topic)) return;
    const room = rooms.get(m.topic);
    if (!room) return;
    const d = decoding.createDecoder(m.payload);
    try {
      const type = decoding.readVarUint(d);
      if (type === MSG_SYNC) {
        // Read-only members may ask (step 1) but never change the document.
        if (decoding.peekVarUint(d) !== syncProtocol.messageYjsSyncStep1 && !ws.data.write.has(m.topic)) return;
        const e = encoding.createEncoder();
        encoding.writeVarUint(e, MSG_SYNC);
        syncProtocol.readSyncMessage(d, e, room.doc, ws);
        if (encoding.length(e) > 1) ws.send(binFrame(m.topic, encoding.toUint8Array(e)));
      } else if (type === MSG_AWARENESS) {
        awarenessProtocol.applyAwarenessUpdate(room.aw, decoding.readVarUint8Array(d), ws);
      } else if (type === MSG_QUERY_AWARENESS) {
        const states = [...room.aw.getStates().keys()];
        if (!states.length) return;
        const e = encoding.createEncoder();
        encoding.writeVarUint(e, MSG_AWARENESS);
        encoding.writeVarUint8Array(e, awarenessProtocol.encodeAwarenessUpdate(room.aw, states));
        ws.send(binFrame(m.topic, encoding.toUint8Array(e)));
      }
    } catch {
      ws.send(frame("error", { topic: m.topic, data: { message: "bad document message" } }));
    }
  }

  async function publish(req: Request, srv: Server): Promise<Response> {
    const raw = await req.text();
    if (!sigOk(secret, raw, req.headers.get("x-live-sig") ?? "")) return new Response("bad signature", { status: 403 });
    let e: { ts?: number; topic?: string; type?: string; id?: string; data?: unknown };
    try { e = JSON.parse(raw); } catch { return new Response("bad json", { status: 400 }); }
    if (Math.abs(Date.now() / 1000 - Number(e.ts)) > 60) return new Response("stale", { status: 403 });
    if (typeof e.topic !== "string" || typeof e.type !== "string") return new Response("topic and type required", { status: 400 });
    srv.publish(e.topic, JSON.stringify({ v: V, type: e.type, id: e.id || randomUUID(), topic: e.topic, data: e.data ?? {} }));
    return new Response(null, { status: 204 });
  }

  function onMessage(ws: WS, raw: string | Buffer) {
    if (typeof raw !== "string") return onBinary(ws, new Uint8Array(raw));
    let m: { type?: string; token?: string; topic?: string; data?: unknown };
    try { m = JSON.parse(String(raw)); } catch { return ws.send(frame("error", { message: "bad json" })); }

    if (m.type === "sub") {
      // More topics on the same socket: a fresh token for the same observer.
      const c = readToken(secret, m.token ?? "");
      if (!c || c.sub !== ws.data.sub) return ws.send(frame("error", { message: "bad token" }));
      for (const t of c.w ?? []) ws.data.write.add(t);
      for (const t of c.topics) if (!ws.data.topics.has(t)) join(ws, t);
      return ws.send(frame("subscribed", { topics: c.topics }));
    }
    if (m.type === "unsub" && typeof m.topic === "string") {
      ws.data.topics.delete(m.topic);
      ws.data.here.delete(m.topic);
      if (m.topic.startsWith("doc:")) leaveDoc(ws, m.topic);
      return ws.unsubscribe(m.topic);
    }
    if (m.type === "signal" && typeof m.topic === "string") {
      // Ephemeral client-to-client (typing, presence): only on a joined
      // topic, small, rate-limited; `from` is the token's observer, never the client's say-so.
      if (!ws.data.topics.has(m.topic)) return ws.send(frame("error", { message: "not subscribed" }));
      const data = JSON.stringify(m.data ?? {});
      if (data.length > MAX_SIGNAL) return ws.send(frame("error", { message: "signal too large" }));
      const sec = Math.floor(Date.now() / 1000);
      if (ws.data.win !== sec) { ws.data.win = sec; ws.data.count = 0; }
      if (++ws.data.count > SIGNALS_PER_SEC) return;
      // Chat presence is for the hub, not the room: kept for the heartbeat, never fanned out.
      const d = m.data as { here?: unknown; away?: unknown } | null;
      if (m.topic.startsWith("room:") && d && typeof d === "object" && "here" in d) {
        if (d.here) ws.data.here.set(m.topic, d.away ? "away" : "online");
        else ws.data.here.delete(m.topic);
        return;
      }
      // Bun's ws.publish skips the sender.
      return void ws.publish(m.topic, frame("signal", { topic: m.topic, from: ws.data.sub, data: m.data ?? {} }));
    }
    ws.send(frame("error", { message: "unknown frame" }));
  }

  const server = Bun.serve<Conn, never>({
    hostname: opts.host ?? "127.0.0.1",
    port: opts.port ?? 7789,
    fetch(req, srv) {
      const url = new URL(req.url);
      if (url.pathname === "/publish" && req.method === "POST") return publish(req, srv);
      if (url.pathname === "/health") return Response.json({ v: V, conns: srv.pendingWebSockets });
      // Anything else is a WebSocket (the web server maps /live here).
      const c = readToken(secret, url.searchParams.get("token") ?? "");
      if (!c) return new Response("bad token", { status: 401 });
      const data: Conn = { sub: c.sub, topics: new Set(), write: new Set(c.w ?? []), docs: new Set(), here: new Map(), win: 0, count: 0 };
      if (srv.upgrade(req, { data: Object.assign(data, { initial: c.topics }) })) return undefined;
      return new Response("websocket upgrade required", { status: 426 });
    },
    websocket: {
      // A pasted page arrives as one document update.
      maxPayloadLength: 1024 * 1024,
      // A client that can't keep up is dropped rather than buffered without end.
      backpressureLimit: 1024 * 1024,
      closeOnBackpressureLimit: true,
      idleTimeout: 120,
      open(ws) {
        const initial = (ws.data as Conn & { initial: string[] }).initial;
        socks.add(ws);
        ws.send(frame("hello", { topics: initial }));
        for (const t of initial) join(ws, t);
      },
      message: onMessage,
      close(ws) {
        socks.delete(ws);
        // Rooms still seeding included: leaveDoc goes by membership.
        for (const t of ws.data.topics) if (t.startsWith("doc:")) leaveDoc(ws, t);
      },
    },
  });

  // Tell the hub we're up; it advertises the live layer only while these arrive.
  let timer: ReturnType<typeof setInterval> | undefined;
  if (opts.hub) {
    const hub = opts.hub.replace(/\/$/, "");
    let failing = false;
    let beats = 0;
    const beat = async () => {
      // Sockets per observer, so Admin → Live can show who is connected from where.
      const subs: Record<string, number> = {};
      for (const ws of socks) subs[ws.data.sub] = (subs[ws.data.sub] ?? 0) + 1;
      // The first beat after a start goes before clients have reconnected: an
      // empty `rooms` then would empty every room on the hub.
      const rooms = beats++ ? hereRooms() : undefined;
      const body = JSON.stringify({ ts: Math.floor(Date.now() / 1000), conns: server.pendingWebSockets, subs, rooms });
      try {
        const res = await fetch(`${hub}/spa/live/heartbeat`, {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-Live-Sig": sign(secret, body) },
          body,
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        // Observers the hub now blocks (site or channel): their open sockets go.
        dropSubs((await res.json().catch(() => null))?.data?.drop);
        if (failing) console.log("heartbeat ok again");
        failing = false;
      } catch (err) {
        if (!failing) console.error(`heartbeat to ${hub} failed: ${(err as Error).message}`);
        failing = true;
      }
    };
    void beat();
    timer = setInterval(beat, HEARTBEAT_MS);
  }

  /** Who has which chat room open: {<room id>: {<observer>: online|away}}, online if any of their sockets is. */
  function hereRooms() {
    const out: Record<string, Record<string, "online" | "away">> = {};
    for (const ws of socks)
      for (const [topic, status] of ws.data.here) {
        const room = (out[topic.slice(5)] ??= {});
        if (room[ws.data.sub] !== "online") room[ws.data.sub] = status;
      }
    return out;
  }

  /** Close every socket of these observers (blocked on the hub since they connected). */
  function dropSubs(drop: unknown) {
    if (!Array.isArray(drop) || !drop.length) return;
    const gone = new Set(drop);
    for (const ws of socks) if (gone.has(ws.data.sub)) ws.close(4003, "blocked");
  }

  return {
    server,
    rooms,
    dropSubs,
    hereRooms,
    stop: () => {
      clearInterval(timer);
      for (const r of rooms.values()) { clearTimeout(r.drop); r.doc.destroy(); }
      rooms.clear();
      server.stop(true);
    },
  };
}

if (import.meta.main) {
  const secret = process.env.LIVE_SECRET ?? "";
  if (!secret) {
    console.error("LIVE_SECRET is required (the hub's config spa.live_secret, shown in Admin → Live)");
    process.exit(1);
  }
  if (!process.env.HUB_URL) console.warn("HUB_URL is not set: no heartbeat, so the hub won't advertise live features");
  const { server } = start({
    secret,
    host: process.env.LIVE_HOST,
    port: process.env.LIVE_PORT ? Number(process.env.LIVE_PORT) : undefined,
    hub: process.env.HUB_URL,
  });
  console.log(`spa-live v${V} listening on ${server.hostname}:${server.port}`);
}
