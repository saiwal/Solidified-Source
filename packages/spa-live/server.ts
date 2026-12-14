// The live sidecar: one Bun process holding the hub's WebSockets, so PHP-FPM
// never holds a connection open. It knows nothing about Hubzilla: PHP signs a
// token naming the topics a client may join, PHP posts "topic X changed"
// events, and this process fans them out. No dependencies — `bun server.ts`.
//
// Protocol: src/docs/dev/en/3-data/live-protocol.md (hubzilla-spa).
// Env: LIVE_SECRET (required, = the hub's config spa.live_secret), HUB_URL
// (for the heartbeat), LIVE_HOST (127.0.0.1), LIVE_PORT (7789).

import { createHmac, timingSafeEqual, randomUUID } from "node:crypto";
import type { Server, ServerWebSocket } from "bun";

export const V = 1;
const MAX_SIGNAL = 4096;          // bytes of a client signal's data (typing, presence)
const SIGNALS_PER_SEC = 20;
const HEARTBEAT_MS = 30_000;

type Claims = { v: number; sub: string; topics: string[]; exp: number };
type Conn = { sub: string; topics: Set<string>; win: number; count: number };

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

export function start(opts: { secret: string; host?: string; port?: number; hub?: string }) {
  const { secret } = opts;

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

  function onMessage(ws: ServerWebSocket<Conn>, raw: string | Buffer) {
    let m: { type?: string; token?: string; topic?: string; data?: unknown };
    try { m = JSON.parse(String(raw)); } catch { return ws.send(frame("error", { message: "bad json" })); }

    if (m.type === "sub") {
      // More topics on the same socket: a fresh token for the same observer.
      const c = readToken(secret, m.token ?? "");
      if (!c || c.sub !== ws.data.sub) return ws.send(frame("error", { message: "bad token" }));
      for (const t of c.topics) { ws.data.topics.add(t); ws.subscribe(t); }
      return ws.send(frame("subscribed", { topics: c.topics }));
    }
    if (m.type === "unsub" && typeof m.topic === "string") {
      ws.data.topics.delete(m.topic);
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
      if (srv.upgrade(req, { data: { sub: c.sub, topics: new Set(c.topics), win: 0, count: 0 } })) return undefined;
      return new Response("websocket upgrade required", { status: 426 });
    },
    websocket: {
      maxPayloadLength: 64 * 1024,
      // A client that can't keep up is dropped rather than buffered without end.
      backpressureLimit: 1024 * 1024,
      closeOnBackpressureLimit: true,
      idleTimeout: 120,
      open(ws) {
        for (const t of ws.data.topics) ws.subscribe(t);
        ws.send(frame("hello", { topics: [...ws.data.topics] }));
      },
      message: onMessage,
    },
  });

  // Tell the hub we're up; it advertises the live layer only while these arrive.
  let timer: ReturnType<typeof setInterval> | undefined;
  if (opts.hub) {
    const hub = opts.hub.replace(/\/$/, "");
    let failing = false;
    const beat = async () => {
      const body = JSON.stringify({ ts: Math.floor(Date.now() / 1000), conns: server.pendingWebSockets });
      try {
        const res = await fetch(`${hub}/spa/live/heartbeat`, {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-Live-Sig": sign(secret, body) },
          body,
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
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

  return { server, stop: () => { clearInterval(timer); server.stop(true); } };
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
