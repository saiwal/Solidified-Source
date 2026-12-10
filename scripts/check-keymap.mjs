// Checks packages/spa-core/src/keymap.json, the keyboard map other clients
// mirror: action ids unique, each key in a known notation, no key bound twice
// where its scopes can be live together (global overlaps every scope), and
// every hint an existing key of the en locale, and never a key the browser
// already uses. `npm run check:keymap`.
import { readFileSync } from "node:fs";

const root = new URL("../packages/spa-core/src/", import.meta.url);
const { bindings } = JSON.parse(readFileSync(new URL("keymap.json", root), "utf8"));
const errors = [];

const NAMED = new Set(["enter", "space", "escape", "left", "right", "up", "down"]);
const keyOk = (k) => {
  const parts = k.split("+");
  const key = parts.pop();
  if (!parts.every((m) => ["mod", "alt", "shift"].includes(m))) return false;
  return /^\d-\d$/.test(key) || NAMED.has(key) || (key.length === 1 && key === key.toLowerCase());
};
// Every key a binding can match, so "1-9" collides with "3".
const keysOf = (k) => {
  const m = /^(.*?)(\d)-(\d)$/.exec(k);
  if (!m) return [k];
  const out = [];
  for (let d = +m[2]; d <= +m[3]; d++) out.push(m[1] + d);
  return out;
};

// Keys browsers already use: Firefox's quick find (/ and '), scrolling
// (space, arrows — with shift they extend a selection), and every mod+/alt+
// chord (browser commands: find, tabs, history, address bar…).
const RESERVED = new Set(["/", "'", "space", "left", "right", "up", "down"]);
// Kept on purpose: the command palette's key, as in most web apps; it does
// shadow the browser's search-box shortcut.
const ALLOWED = new Set(["mod+k"]);
const browserKey = (k) => {
  if (ALLOWED.has(k)) return false;
  const parts = k.split("+");
  return RESERVED.has(parts[parts.length - 1]) || parts.includes("mod") || parts.includes("alt");
};

const seen = new Map();
const actions = new Set();
for (const b of bindings) {
  for (const f of ["action", "key", "scope", "hint"]) if (typeof b[f] !== "string" || !b[f]) errors.push(`${JSON.stringify(b)}: missing ${f}`);
  if (actions.has(b.action)) errors.push(`duplicate action ${b.action}`);
  actions.add(b.action);
  if (!keyOk(b.key)) errors.push(`${b.action}: bad key notation "${b.key}"`);
  if (browserKey(b.key)) errors.push(`${b.action}: "${b.key}" is a browser key`);
  for (const k of keysOf(b.key)) {
    for (const other of seen.get(k) ?? []) {
      if (other.scope === b.scope || other.scope === "global" || b.scope === "global") {
        errors.push(`"${k}" bound twice: ${other.action} (${other.scope}) and ${b.action} (${b.scope})`);
      }
    }
    seen.set(k, [...(seen.get(k) ?? []), b]);
  }
  const [ns, key] = b.hint.split(".");
  let src = "";
  try { src = readFileSync(new URL(`i18n/locales/en/${ns}.ts`, root), "utf8"); } catch { /* reported below */ }
  if (!new RegExp(`^\\s*${key}\\s*:`, "m").test(src)) errors.push(`${b.action}: hint ${b.hint} not in the en locale`);
}

if (errors.length) {
  console.error(errors.join("\n"));
  process.exit(1);
}
console.log(`keymap ok: ${bindings.length} bindings, ${new Set(bindings.map((b) => b.scope)).size} scopes`);
