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
