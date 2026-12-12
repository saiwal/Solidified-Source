// node --experimental-strip-types packages/spa-core/src/lib/keymap-rules.test.ts
import assert from "node:assert/strict";
import { browserKey, clash, keyOk, normalizeKey, terminalKey, userChordOk, userKeyOk, type ScopeDef } from "./keymap-rules.ts";

const scopes: Record<string, ScopeDef> = {
  global: { level: "global", tui: "global" }, list: { level: "shared", tui: "list" }, tabs: { level: "shared", tui: "tabs" },
  player: { level: "player", tui: "player" }, post: { level: "focus", tui: "post" }, items: { level: "focus", tui: "items" },
  calendar: { level: "view", tui: "calendar" }, messenger: { level: "view", tui: "matrix" },
};
const b = (action: string, key: string, scope: string, more = {}) => ({ action, key, scope, ...more });

assert.equal(normalizeKey("shift+k"), "K");
assert.equal(normalizeKey("ctrl+s"), "mod+s");
assert.equal(normalizeKey("g shift+n"), "g N");
assert.ok(keyOk("g n") && keyOk("G") && keyOk("1-9") && keyOk("mod+k"));
assert.ok(!keyOk("g mod+n") && !keyOk("a b c") && !keyOk("pagedown") && keyOk("pagedown", "tui"));
assert.ok(browserKey("/") && browserKey("mod+s") && browserKey("tab") && browserKey("f5") && !browserKey("mod+k") && !browserKey("g n"));
assert.ok(terminalKey("mod+i") && !terminalKey("mod+k"));
assert.ok(userKeyOk("x") && userKeyOk("g x") && !userKeyOk("mod+x") && !userKeyOk("escape") && !userKeyOk("/"));
assert.ok(userChordOk("mod+s") && userChordOk("alt+enter") && !userChordOk("x") && !userChordOk("mod+w") && !userChordOk("mod+i") && !userChordOk("g mod+x"));

// same scope, same key
assert.ok(clash(b("a", "x", "post"), b("b", "x", "post"), scopes));
// same action never clashes
assert.equal(clash(b("a", "x", "post"), b("a", "x", "items"), scopes), null);
// focus vs focus, view vs view, focus vs view: one at a time / focus wins
assert.equal(clash(b("a", "d", "post"), b("b", "d", "items"), scopes), null);
assert.equal(clash(b("a", "r", "post"), b("b", "r", "messenger"), scopes), null);
// shared scopes are live together
assert.ok(clash(b("a", "[", "tabs"), b("b", "[", "list"), scopes));
// taking a global/shared/player key needs shadows
assert.ok(clash(b("a", "x", "post"), b("b", "x", "player"), scopes));
assert.ok(clash(b("a", "[", "calendar"), b("b", "[", "tabs"), scopes));
assert.equal(clash(b("a", "[", "calendar", { shadows: ["b"] }), b("b", "[", "tabs"), scopes), null);
// ranges and prefixes
assert.ok(clash(b("a", "3", "post"), b("b", "1-9", "global"), scopes));
assert.ok(clash(b("a", "g", "list"), b("b", "g n", "global"), scopes));
assert.equal(clash(b("a", "g g", "list"), b("b", "g n", "global"), scopes), null);
// tui extras only collide on the tui
assert.ok(clash(b("a", "q", "post", { tui: ["down"] }), b("b", "j", "list", { tui: ["down"] }), scopes)?.includes("(tui)"));
// a platform-limited binding only collides where it exists
assert.equal(clash(b("a", "x", "global", { platforms: ["tui"] }), b("b", "x", "global", { platforms: ["web"] }), scopes), null);
console.log("keymap-rules ok");
