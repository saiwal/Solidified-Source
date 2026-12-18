// bun test packages/spa-live — starts the sidecar on a free port and drives it
// the way PHP and the clients do.
import { expect, test } from "bun:test";
import { readToken, sign, start, V } from "./server";

const SECRET = "test-secret";

// The same format as PHP's Live::token().
function token(claims: Record<string, unknown>, secret = SECRET): string {
  const p = Buffer.from(JSON.stringify(claims)).toString("base64url");
  return `${p}.${sign(secret, p)}`;
}
const exp = () => Math.floor(Date.now() / 1000) + 60;

function connect(port: number, t: string): Promise<{ ws: WebSocket; frames: any[] }> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/live?token=${t}`);
    const frames: any[] = [];
    ws.onmessage = (e) => frames.push(JSON.parse(String(e.data)));
    ws.onopen = () => resolve({ ws, frames });
    ws.onerror = () => reject(new Error("refused"));
  });
}
const until = async (f: () => boolean) => { for (let i = 0; i < 50 && !f(); i++) await Bun.sleep(10); };

async function publish(port: number, e: Record<string, unknown>, secret = SECRET) {
  const body = JSON.stringify({ ts: Math.floor(Date.now() / 1000), ...e });
  return fetch(`http://127.0.0.1:${port}/publish`, { method: "POST", body, headers: { "X-Live-Sig": sign(secret, body) } });
}

test("token checks", () => {
  expect(readToken(SECRET, token({ v: V, sub: "a", topics: [], exp: exp() }))?.sub).toBe("a");
  expect(readToken(SECRET, token({ v: V, sub: "a", topics: [], exp: exp() }, "other"))).toBeNull();
  expect(readToken(SECRET, token({ v: V, sub: "a", topics: [], exp: 1 }))).toBeNull();
  expect(readToken(SECRET, token({ v: 99, sub: "a", topics: [], exp: exp() }))).toBeNull();
  expect(readToken(SECRET, "garbage")).toBeNull();
});

test("publish, subscribe, signal", async () => {
  const { server, stop } = start({ secret: SECRET, port: 0 });
  const port = server.port!;
  try {
    await expect(connect(port, token({ v: V, sub: "a", topics: [], exp: 1 }))).rejects.toThrow();

    const a = await connect(port, token({ v: V, sub: "a", topics: ["room:1"], exp: exp() }));
    const b = await connect(port, token({ v: V, sub: "b", topics: ["room:1"], exp: exp() }));
    await until(() => a.frames.length > 0 && b.frames.length > 0);
    expect(a.frames[0]).toMatchObject({ v: V, type: "hello", topics: ["room:1"] });

    // PHP's publish reaches every subscriber; a forged one is refused.
    expect((await publish(port, { topic: "room:1", type: "chat", id: "e1", data: { last: 7 } })).status).toBe(204);
    expect((await publish(port, { topic: "room:1", type: "chat" }, "forged")).status).toBe(403);
    expect((await publish(port, { topic: "room:1", type: "chat", ts: 1 })).status).toBe(403);
    await until(() => b.frames.length > 1);
    expect(b.frames[1]).toMatchObject({ type: "chat", id: "e1", topic: "room:1", data: { last: 7 } });

    // A signal reaches the others, not the sender, and carries the token's identity.
    a.ws.send(JSON.stringify({ type: "signal", topic: "room:1", data: { typing: true } }));
    await until(() => b.frames.length > 2);
    expect(b.frames[2]).toMatchObject({ type: "signal", from: "a", data: { typing: true } });
    expect(a.frames.some((f) => f.type === "signal")).toBe(false);

    // No signalling into a topic you haven't joined, and no joining with someone else's token.
    a.ws.send(JSON.stringify({ type: "signal", topic: "user:b", data: {} }));
    a.ws.send(JSON.stringify({ type: "sub", token: token({ v: V, sub: "b", topics: ["user:b"], exp: exp() }) }));
    await until(() => a.frames.filter((f) => f.type === "error").length >= 2);
    expect(a.frames.filter((f) => f.type === "error").map((f) => f.message)).toEqual(["not subscribed", "bad token"]);

    // Adding a topic with a fresh token for the same observer.
    a.ws.send(JSON.stringify({ type: "sub", token: token({ v: V, sub: "a", topics: ["user:a"], exp: exp() }) }));
    await until(() => a.frames.some((f) => f.type === "subscribed"));
    await publish(port, { topic: "user:a", type: "notify" });
    await until(() => a.frames.some((f) => f.type === "notify"));
    expect(b.frames.some((f) => f.type === "notify")).toBe(false);

    a.ws.close(); b.ws.close();
  } finally {
    stop();
  }
});

// ── Co-editing rooms ────────────────────────────────────────────────────
import * as Y from "yjs";
import * as syncProtocol from "y-protocols/sync";
import * as awarenessProtocol from "y-protocols/awareness";
import * as encoding from "lib0/encoding";
import * as decoding from "lib0/decoding";
import { binFrame, readBin } from "./server";

/** A client as lib/collab.ts runs one: a Y.Doc synced over the socket. */
function docClient(port: number, t: string, topic: string) {
  const doc = new Y.Doc();
  const aw = new awarenessProtocol.Awareness(doc);
  const json: any[] = [];
  const ws = new WebSocket(`ws://127.0.0.1:${port}/live?token=${t}`);
  ws.binaryType = "arraybuffer";
  const send = (type: number, write: (e: encoding.Encoder) => void) => {
    const e = encoding.createEncoder();
    encoding.writeVarUint(e, type);
    write(e);
    ws.send(binFrame(topic, encoding.toUint8Array(e)));
  };
  doc.on("update", (u: Uint8Array, origin: unknown) => {
    if (origin !== "remote" && ws.readyState === 1) send(0, (e) => syncProtocol.writeUpdate(e, u));
  });
  ws.onmessage = (ev) => {
    if (typeof ev.data === "string") {
      const f = JSON.parse(ev.data);
      json.push(f);
      if (f.type === "doc") send(0, (e) => syncProtocol.writeSyncStep1(e, doc));
      return;
    }
    const m = readBin(new Uint8Array(ev.data as ArrayBuffer))!;
    const d = decoding.createDecoder(m.payload);
    const type = decoding.readVarUint(d);
    if (type === 0) {
      const e = encoding.createEncoder();
      encoding.writeVarUint(e, 0);
      syncProtocol.readSyncMessage(d, e, doc, "remote");
      if (encoding.length(e) > 1) ws.send(binFrame(topic, encoding.toUint8Array(e)));
    } else awarenessProtocol.applyAwarenessUpdate(aw, decoding.readVarUint8Array(d), "remote");
  };
  const opened = new Promise<void>((r) => (ws.onopen = () => r()));
  return { doc, aw, json, ws, opened, text: () => doc.getText("body").toString(),
    announce: (state: object) => { aw.setLocalState(state); send(1, (e) => encoding.writeVarUint8Array(e, awarenessProtocol.encodeAwarenessUpdate(aw, [doc.clientID]))); } };
}

test("doc rooms: seeded once, synced, read-only enforced", async () => {
  let seeds = 0;
  const { server, rooms, stop } = start({
    secret: SECRET, port: 0, graceMs: 50,
    seed: async (t) => (seeds++, t === "doc:note:x" ? "hello" : null),
  });
  const port = server.port!;
  const T = "doc:note:x";
  try {
    const a = docClient(port, token({ v: V, sub: "a", topics: [T], w: [T], exp: exp() }), T);
    const b = docClient(port, token({ v: V, sub: "b", topics: [T], w: [T], exp: exp() }), T);
    const r = docClient(port, token({ v: V, sub: "r", topics: [T], exp: exp() }), T);
    await until(() => [a, b, r].every((c) => c.text() === "hello"));
    expect([a.text(), b.text(), r.text()]).toEqual(["hello", "hello", "hello"]);
    expect(seeds).toBe(1);
    expect(a.json.find((f) => f.type === "doc")).toMatchObject({ topic: T, data: { write: true } });
    expect(r.json.find((f) => f.type === "doc")?.data.write).toBe(false);

    // Concurrent edits merge everywhere.
    a.doc.getText("body").insert(5, " world");
    b.doc.getText("body").insert(0, ">> ");
    await until(() => [a, b, r].every((c) => c.text() === ">> hello world"));
    expect(r.text()).toBe(">> hello world");

    // A read-only member's edit stays local.
    r.doc.getText("body").insert(0, "HACK ");
    await Bun.sleep(100);
    expect(a.text()).toBe(">> hello world");

    // Awareness (who's here) reaches the others.
    a.announce({ user: { name: "Amy" } });
    await until(() => [...b.aw.getStates().values()].some((s: any) => s.user?.name === "Amy"));
    expect([...b.aw.getStates().values()].some((s: any) => s.user?.name === "Amy")).toBe(true);

    // Leaving drops one's presence; a rejoin within the grace gets the same room.
    const gen = a.json.find((f) => f.type === "doc").data.gen;
    a.ws.close();
    await until(() => ![...b.aw.getStates().values()].some((s: any) => s.user?.name === "Amy"));
    expect([...b.aw.getStates().values()].some((s: any) => s.user?.name === "Amy")).toBe(false);
    const a2 = docClient(port, token({ v: V, sub: "a", topics: [T], w: [T], exp: exp() }), T);
    await until(() => a2.text() === ">> hello world");
    expect(a2.json.find((f) => f.type === "doc").data.gen).toBe(gen);

    // Everyone gone: the room closes after the grace; a doc the hub doesn't know is refused.
    for (const c of [b, r, a2]) c.ws.close();
    await until(() => rooms.size === 0);
    expect(rooms.size).toBe(0);
    const n = docClient(port, token({ v: V, sub: "a", topics: ["doc:note:gone"], w: [], exp: exp() }), "doc:note:gone");
    await until(() => n.json.some((f) => f.type === "error"));
    expect(n.json.find((f) => f.type === "error")).toMatchObject({ topic: "doc:note:gone" });
  } finally {
    stop();
  }
});

test("heartbeat reports observers; the hub's drop list closes their sockets", async () => {
  let seen: any = null;
  const hub = Bun.serve({
    port: 0,
    async fetch(req) {
      seen = await req.json();
      return Response.json({ data: { ok: true, drop: ["spam"] } });
    },
  });
  const { server, stop, dropSubs } = start({ secret: SECRET, port: 0 });
  try {
    const port = server.port!;
    const s1 = await connect(port, token({ v: V, sub: "spam", topics: [], exp: exp() }));
    const s2 = await connect(port, token({ v: V, sub: "spam", topics: [], exp: exp() }));
    const ok = await connect(port, token({ v: V, sub: "fine", topics: [], exp: exp() }));
    let closed = 0;
    s1.ws.onclose = s2.ws.onclose = () => closed++;
    dropSubs(["spam"]);
    await until(() => closed === 2);
    expect(closed).toBe(2);
    expect(ok.ws.readyState).toBe(WebSocket.OPEN);
    ok.ws.close();
  } finally {
    stop();
  }

  // The heartbeat itself: counts per observer, and the reply's drop list is applied.
  const live = start({ secret: SECRET, port: 0, hub: `http://127.0.0.1:${hub.port}` });
  try {
    await until(() => seen !== null);
    expect(seen.subs).toEqual({});
  } finally {
    live.stop();
    hub.stop(true);
  }
});

test("chat `here` signals are kept for the heartbeat, not fanned out", async () => {
  const { server, stop, hereRooms } = start({ secret: SECRET, port: 0 });
  try {
    const port = server.port!;
    const a1 = await connect(port, token({ v: V, sub: "a", topics: ["room:1"], exp: exp() }));
    const a2 = await connect(port, token({ v: V, sub: "a", topics: ["room:1"], exp: exp() }));
    const b = await connect(port, token({ v: V, sub: "b", topics: ["room:1", "room:2"], exp: exp() }));
    a1.ws.send(JSON.stringify({ type: "signal", topic: "room:1", data: { here: true, away: true } }));
    a2.ws.send(JSON.stringify({ type: "signal", topic: "room:1", data: { here: true } }));
    b.ws.send(JSON.stringify({ type: "signal", topic: "room:2", data: { here: true, away: true } }));
    await until(() => Object.keys(hereRooms()).length === 2);
    // Online on any socket wins; the room's others never see the signal.
    expect(hereRooms()).toEqual({ "1": { a: "online" }, "2": { b: "away" } });
    expect(b.frames.some((f) => f.type === "signal")).toBe(false);

    // here:false, an unsub and a closed socket each take it away.
    a2.ws.close();
    b.ws.send(JSON.stringify({ type: "unsub", topic: "room:2" }));
    await until(() => !hereRooms()["2"] && hereRooms()["1"]?.a === "away");
    expect(hereRooms()).toEqual({ "1": { a: "away" } });
    a1.ws.send(JSON.stringify({ type: "signal", topic: "room:1", data: { here: false } }));
    await until(() => !Object.keys(hereRooms()).length);
    expect(hereRooms()).toEqual({});
    a1.ws.close();
    b.ws.close();
  } finally {
    stop();
  }
});
