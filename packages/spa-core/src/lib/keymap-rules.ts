// What a keymap key may be and when two bindings collide — shared by
// scripts/check-keymap.mjs (the default map), Settings → Keyboard (a user's
// own keys) and, by its generator, the TUI. Pure, no imports: the check
// script loads it with type stripping.
//
// Notation (keymap.json's $comment has the full story): "j", "G" (shift+g),
// "?", "enter", "mod+k", "1-9", and a space between the keys of a sequence:
// "g n".

export type Platform = "web" | "tui";
export type Level = "focus" | "view" | "player" | "shared" | "global";

export interface KeyBind {
  action: string;
  key: string;
  scope: string;
  tui?: string[];
  platforms?: Platform[];
  shadows?: string[];
}

export interface ScopeDef {
  level: Level;
  tui: string;
  text?: boolean;
}

/** Most specific first: a binding in an earlier level wins over a later one. */
export const LEVELS: readonly Level[] = ["focus", "view", "player", "shared", "global"];

const WEB_NAMED = new Set(["enter", "escape", "space", "tab", "up", "down", "left", "right"]);
const TUI_NAMED = new Set([
  ...WEB_NAMED, "backtab", "backspace", "delete", "insert", "home", "end", "pageup", "pagedown",
  ...Array.from({ length: 24 }, (_, i) => `f${i + 1}`),
]);
const MODS = ["mod", "ctrl", "alt", "shift"];

/** "shift+k" → "K", "ctrl+x" → "mod+x": one spelling per key. */
export function normalizeKey(k: string): string {
  return k.split(" ").filter(Boolean).map((step) => {
    const parts = step.split("+");
    // "+" itself, alone or after modifiers ("shift++")
    if (step.endsWith("++") || step === "+") { parts.pop(); parts[parts.length - 1] = "+"; }
    const key = parts.pop()!;
    const mods = parts.map((m) => (m === "ctrl" ? "mod" : m));
    if (mods.includes("shift") && /^[a-z]$/.test(key)) {
      return [...mods.filter((m) => m !== "shift"), key.toUpperCase()].join("+");
    }
    return [...mods, key].join("+");
  }).join(" ");
}

/** The steps of a key: "g n" → ["g", "n"]. */
export const steps = (k: string): string[] => k.split(" ").filter(Boolean);

function stepOk(step: string, platform: Platform): boolean {
  const parts = step.split("+");
  if (step.endsWith("++") || step === "+") { parts.pop(); parts[parts.length - 1] = "+"; }
  const key = parts.pop()!;
  if (!parts.every((m) => MODS.includes(m))) return false;
  const named = platform === "tui" ? TUI_NAMED : WEB_NAMED;
  return /^\d-\d$/.test(key) || named.has(key) || [...key].length === 1;
}

/** Valid notation for `platform`. Sequences are plain keys only, no ranges. */
export function keyOk(k: string, platform: Platform = "web"): boolean {
  const s = steps(k);
  if (!s.length || s.length > 2) return false;
  if (!s.every((x) => stepOk(x, platform))) return false;
  return s.length === 1 || s.every((x) => !x.includes("+") || x === "+") && !s.some((x) => /\d-\d/.test(x));
}

/** Every key a binding step can match, so "1-9" collides with "3". */
export function keysOf(k: string): string[] {
  const m = /^(.*?)(\d)-(\d)$/.exec(k);
  if (!m) return [k];
  const out: string[] = [];
  for (let d = +m[2]; d <= +m[3]; d++) out.push(m[1] + d);
  return out;
}

// Keys browsers already use: Firefox's quick find (/ and '), scrolling and
// focus (space, arrows, tab — with shift they extend a selection or step
// back), and every mod+/alt+ chord (browser commands: find, tabs, history,
// address bar…).
const RESERVED = new Set(["/", "'", "space", "tab", "up", "down", "left", "right"]);
// Kept on purpose: the command palette's key, as in most web apps (it does
// shadow the browser's search-box shortcut), and send in a composer.
const ALLOWED = new Set(["mod+k", "mod+enter"]);

export function browserKey(k: string): boolean {
  return steps(k).some((step) => {
    if (ALLOWED.has(step)) return false;
    const parts = step.split("+");
    const key = parts[parts.length - 1];
    return RESERVED.has(key) || !WEB_NAMED.has(key) && key.length > 1 && !/^\d-\d$/.test(key)
      || parts.includes("mod") || parts.includes("alt");
  });
}

// Ctrl chords a terminal sends as another key: ctrl+i is Tab, ctrl+m Enter,
// ctrl+h Backspace, ctrl+[ Escape. mod+enter needs the keyboard-enhancement
// protocol, so the TUI also binds a fallback (composer.send has ctrl+s).
const TERMINAL_ALIASED = new Set(["mod+i", "mod+m", "mod+h", "mod+["]);

export function terminalKey(k: string): boolean {
  return steps(k).some((s) => TERMINAL_ALIASED.has(s));
}

/** A key a user may pick in Settings → Keyboard: one or two plain keys, no
 * chords, no browser key, not escape (it cancels the capture). */
export function userKeyOk(k: string): boolean {
  return keyOk(k) && !browserKey(k) && !steps(k).some((s) => /(^|\+)(mod|alt)\+/.test(s) || /\d-\d/.test(s) || s === "escape");
}

// Chords the browser acts on before the page sees them (close/new tab or
// window, quit, tab switching), or that Settings' own capture needs.
const UNCATCHABLE = new Set(["mod+w", "mod+t", "mod+n", "mod+q", "mod+tab", "mod+shift+tab", "mod+escape", "alt+escape", "alt+tab", "alt+f4"]);

/** A chord a user may give an action whose default is a chord (composer
 * send, palette): one step with mod/alt, the browser can't swallow it and
 * a terminal sends it as itself. */
export function userChordOk(k: string): boolean {
  const s = steps(k);
  return s.length === 1 && keyOk(k) && /(^|\+)(mod|alt)\+/.test(s[0]) && !UNCATCHABLE.has(s[0]) && !terminalKey(k);
}

export const onPlatform = (b: KeyBind, p: Platform) => !b.platforms || b.platforms.includes(p);

/** The keys `b` answers to on `p`, normalised. */
export function keysOn(b: KeyBind, p: Platform): string[] {
  if (!onPlatform(b, p) || !b.key) return [];
  return [b.key, ...(p === "tui" ? b.tui ?? [] : [])].map(normalizeKey);
}

// Two keys that one press sequence can't tell apart: equal (ranges
// expanded), or one is the start of the other ("g" vs "g n").
function overlap(a: string, b: string): boolean {
  const sa = steps(a), sb = steps(b);
  const n = Math.min(sa.length, sb.length);
  for (let i = 0; i < n; i++) {
    const ka = keysOf(sa[i]);
    if (!keysOf(sb[i]).some((k) => ka.includes(k))) return false;
  }
  return true;
}

/** Why `a` and `b` can't both stand, or null. Same action never collides
 * (one meaning). Same scope always does. Across scopes the more specific
 * wins: focus and view scopes are each one-at-a-time (a focused thing, a
 * page) and may overlap each other freely, but taking a key from the
 * player, a shared or the global scope must be declared in `shadows`, and
 * shared scopes (list, tabs, reader) are live together, so never overlap. */
export function clash(a: KeyBind, b: KeyBind, scopes: Record<string, ScopeDef>): string | null {
  if (a.action === b.action) return null;
  for (const p of ["web", "tui"] as const) {
    const hit = keysOn(a, p).find((ka) => keysOn(b, p).some((kb) => overlap(ka, kb)));
    if (!hit) continue;
    const why = `"${hit}" (${p}): ${a.action} (${a.scope}) and ${b.action} (${b.scope})`;
    if (a.scope === b.scope) return why;
    const la = LEVELS.indexOf(scopes[a.scope]?.level ?? "global");
    const lb = LEVELS.indexOf(scopes[b.scope]?.level ?? "global");
    if (la === lb) {
      if (LEVELS[la] === "focus" || LEVELS[la] === "view") continue;
      return why;
    }
    const [hi, lo] = la < lb ? [a, b] : [b, a];
    const loLevel = LEVELS[Math.max(la, lb)];
    if (loLevel === "view") continue; // focus over view
    if (!hi.shadows?.includes(lo.action)) return `${why} — ${hi.action} must list ${lo.action} in shadows`;
  }
  return null;
}

/** Every problem with a whole map: notation, browser and terminal keys, clashes. */
export function mapErrors(bindings: KeyBind[], scopes: Record<string, ScopeDef>): string[] {
  const errors: string[] = [];
  const seen = new Set<string>();
  bindings.forEach((b, i) => {
    const id = `${b.action} (${b.scope})`;
    if (seen.has(id)) errors.push(`duplicate ${id}`);
    seen.add(id);
    if (!scopes[b.scope]) errors.push(`${id}: unknown scope`);
    if (onPlatform(b, "web")) {
      if (!keyOk(b.key, "web")) errors.push(`${id}: bad web key "${b.key}"`);
      else if (browserKey(b.key)) errors.push(`${id}: "${b.key}" is a browser key`);
    }
    for (const k of onPlatform(b, "tui") ? [b.key, ...(b.tui ?? [])] : []) {
      if (!keyOk(k, "tui")) errors.push(`${id}: bad tui key "${k}"`);
      else if (terminalKey(normalizeKey(k))) errors.push(`${id}: "${k}" reaches a terminal as another key`);
    }
    if (b.tui && !onPlatform(b, "tui")) errors.push(`${id}: tui keys on a web-only binding`);
    for (const other of bindings.slice(0, i)) {
      const c = clash(other, b, scopes);
      if (c) errors.push(c);
    }
  });
  return errors;
}
