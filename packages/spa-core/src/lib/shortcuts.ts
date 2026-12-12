// Keyboard shortcuts: keys from ../keymap.json (shared with the TUI, which
// generates its defaults from it), behaviour from whoever is on screen.
//
// Two ways an action gets done:
//  - a view calls useShortcuts("calendar", () => ({ "calendar.next": … }))
//    to bind its scope's actions while it is mounted; the accessor is
//    reactive, so leaving an action out unbinds it and drops its hint, and a
//    handler returning false declines the key;
//  - a control carries data-key="<action>" (several, space-separated). With
//    no handler, the key clicks the visible one: inside the focused list item
//    or post first, and — except for focus scopes (post, items), which only
//    act on what's focused — anywhere on the page outside a list item. That's
//    how post, item and page actions (like, edit, mark all read…) work
//    without each view wiring keys.
//
// Precedence follows keymap.json's scope levels — focus > view > player >
// shared > global — then the most recently mounted registration. Sequences
// ("g n") wait up to SEQ_MS for the second key. The user's own keys
// (Settings → Keyboard, pconfig spa/keymap) are laid over the defaults by
// bindings(). One document listener (installShortcuts) dispatches.
import { createSignal, onSettled, untrack } from "solid-js";
import keymap from "../keymap.json";
import { apiFetch } from "./fetch";
import { keyOk, LEVELS, normalizeKey, onPlatform, steps, type KeyBind, type ScopeDef } from "./keymap-rules";

export interface Binding extends KeyBind {
  hint?: string;
}

export const SCOPES = keymap.scopes as Record<string, ScopeDef>;

/** The web's defaults from keymap.json; what's live is bindings(). */
export const BINDINGS: readonly Binding[] = (keymap.bindings as unknown as Binding[])
  .filter((b) => onPlatform(b, "web"))
  .map((b) => ({ ...b, key: normalizeKey(b.key) }));

const levelOf = (scope: string) => LEVELS.indexOf(SCOPES[scope]?.level ?? "global");
const isChord = (key: string) => /(^|\+)(mod|alt)\+/.test(key);

export type Handler = (arg?: string) => boolean | void;
export type Handlers = Partial<Record<string, Handler>>;

interface Registration {
  scope: string;
  handlers: () => Handlers;
}

const [registrations, setRegistrations] = createSignal<Registration[]>([]);

/** Bind `scope`'s actions for as long as the calling component is mounted.
 * Registered in onSettled, like PageActions: a write during the router's
 * render transition could resurrect the outgoing page's entry. */
export function useShortcuts(scope: string, handlers: () => Handlers): void {
  const reg: Registration = { scope, handlers };
  onSettled(() => {
    setRegistrations((r) => [...r, reg]);
    return () => setRegistrations((r) => r.filter((x) => x !== reg));
  });
}

// ── The user's keys ─────────────────────────────────────────────────────────

/** pconfig spa/keymap: only what differs from the defaults. `enabled: false`
 * turns off the plain keys of the global, shared and focus scopes (j/k, c,
 * g n, a post's l…); chords (mod+k, mod+enter) and the keys of the player
 * and of pages (calendar, messenger…) stay. A key of "" turns that one
 * action off. The TUI applies the same keys. */
export interface KeymapPrefs {
  version: 1;
  enabled: boolean;
  keys: Record<string, string>;
}

const DEFAULT_PREFS: KeymapPrefs = { version: 1, enabled: true, keys: {} };
const LS_KEY = "hz-keymap";
const ACTIONS = new Set((keymap.bindings as { action: string }[]).map((b) => b.action));

// Tolerant: stored prefs outlive keymap changes, so unknown actions and bad
// keys are dropped, never thrown on; "shift+k" (v1 notation) reads as "K".
export function parseKeymapPrefs(raw: unknown): KeymapPrefs {
  let v = raw;
  if (typeof v === "string") {
    try { v = JSON.parse(v); } catch { return DEFAULT_PREFS; }
  }
  if (!v || typeof v !== "object") return DEFAULT_PREFS;
  const o = v as { enabled?: unknown; keys?: unknown };
  const keys: Record<string, string> = {};
  if (o.keys && typeof o.keys === "object") {
    for (const [a, k] of Object.entries(o.keys)) {
      if (ACTIONS.has(a) && typeof k === "string" && (k === "" || keyOk(k, "tui"))) keys[a] = normalizeKey(k);
    }
  }
  return { version: 1, enabled: o.enabled !== false, keys };
}

function readCache(): KeymapPrefs {
  try { return parseKeymapPrefs(localStorage.getItem(LS_KEY)); } catch { return DEFAULT_PREFS; }
}
function writeCache(p: KeymapPrefs | null): void {
  try {
    if (p) localStorage.setItem(LS_KEY, JSON.stringify(p));
    else localStorage.removeItem(LS_KEY);
  } catch {
    // private mode — cache is best-effort
  }
}

const [prefs, setPrefs] = createSignal<KeymapPrefs>(typeof localStorage === "undefined" ? DEFAULT_PREFS : readCache());
export const keymapPrefs = prefs;

/** Boot: the local user's saved prefs, or undefined (visitor / none) for defaults. */
export function initKeymapPrefs(raw: unknown): void {
  const p = raw ? parseKeymapPrefs(raw) : DEFAULT_PREFS;
  setPrefs(p);
  writeCache(raw ? p : null);
}

const isDefault = (p: KeymapPrefs) => p.enabled && Object.keys(p.keys).length === 0;

/** Optimistic save; rolls back and resolves false on failure. */
export async function saveKeymapPrefs(next: KeymapPrefs): Promise<boolean> {
  const prev = untrack(prefs);
  const clear = isDefault(next);
  setPrefs(next);
  writeCache(clear ? null : next);
  try {
    const res = await apiFetch("/spa/keymap", { method: "POST", body: JSON.stringify({ keymap: clear ? null : next }) });
    if (!res.ok) throw new Error(`keymap save failed: ${res.status}`);
    return true;
  } catch {
    setPrefs(prev);
    writeCache(isDefault(prev) ? null : prev);
    return false;
  }
}

/** Whether the "single-key shortcuts" switch governs this binding. */
export function switchable(b: Binding): boolean {
  return SCOPES[b.scope]?.level !== "view" && SCOPES[b.scope]?.level !== "player" && !isChord(steps(b.key)[0] ?? "");
}

/** The live bindings: defaults with the user's keys laid over them. */
export function bindings(): Binding[] {
  const p = prefs();
  const out: Binding[] = [];
  for (const b of BINDINGS) {
    const key = p.keys[b.action] ?? b.key;
    if (!key) continue;
    const live = key === b.key ? b : { ...b, key };
    if (!p.enabled && switchable(live)) continue;
    out.push(live);
  }
  return out;
}

// ── Key presses ─────────────────────────────────────────────────────────────

const NAMED: Record<string, string> = {
  " ": "space", Enter: "enter", Escape: "escape", Tab: "tab",
  ArrowLeft: "left", ArrowRight: "right", ArrowUp: "up", ArrowDown: "down",
};
const MODIFIER_ONLY = new Set(["Shift", "Control", "Alt", "Meta", "AltGraph", "CapsLock", "Dead"]);

/** A keydown in keymap notation: "j", "G", "?", "shift+enter", "mod+k".
 * Shift is in the character for letters and symbols ("?" not "shift+/").
 * AltGr and macOS Option type characters ([ on a German layout), so a
 * character they produce counts as itself, not as a chord. */
export function eventKey(e: KeyboardEvent): string {
  const named = NAMED[e.key];
  const char = !named && [...e.key].length === 1;
  const typedByAlt = char && !/^[a-z0-9]$/i.test(e.key)
    && (e.getModifierState?.("AltGraph") || (e.altKey && !e.ctrlKey && !e.metaKey));
  const mods: string[] = [];
  if (!typedByAlt) {
    if (e.ctrlKey || e.metaKey) mods.push("mod");
    if (e.altKey) mods.push("alt");
  }
  let key = named ?? (char ? e.key : e.key.toLowerCase());
  if (/^[a-z]$/i.test(key)) {
    // e.shiftKey, not the case: caps lock types "J" without meaning shift+j
    if (e.shiftKey && !mods.length) key = key.toUpperCase();
    else {
      key = key.toLowerCase();
      if (e.shiftKey) mods.push("shift");
    }
  } else if (named && e.shiftKey) mods.push("shift");
  return [...mods, key].join("+");
}

/** Whether `pressed` fits one step `spec`; a digit range ("1-9") yields the
 * digit, anything else true. */
export function matchKey(spec: string, pressed: string): string | boolean {
  const range = /^(\d)-(\d)$/.exec(spec);
  if (range) return /^\d$/.test(pressed) && pressed >= range[1] && pressed <= range[2] ? pressed : false;
  return spec === pressed;
}

/** For a component's own key handling (a composer's send): does this keydown
 * trigger `action`, with the user's keys? */
export function isAction(e: KeyboardEvent, action: string): boolean {
  const pressed = eventKey(e);
  return untrack(bindings).some((b) => b.action === action && steps(b.key).length === 1 && matchKey(b.key, pressed) !== false);
}

// A plain key never fires while you type, under a modal dialog (composer,
// post detail…: only :modal, since MobileMenu's favorites sheet is an
// always-mounted role="dialog"), or — for enter — on a focused control,
// whose own activation that is. Chords (mod+k, mod+enter) fire anywhere.
function plainKeyBlocked(e: KeyboardEvent, step: string): boolean {
  if (isChord(step)) return false;
  const el = e.target as HTMLElement | null;
  if (el?.closest("input, textarea, select, [contenteditable]:not([contenteditable='false'])")) return true;
  if (step === "enter" && el?.closest("button, a[href], summary, [role=button]")) return true;
  return !!document.querySelector("dialog:modal");
}

// ── Controls marked with data-key ───────────────────────────────────────────

const ITEM = ".hz-post, .hz-item, .hz-row, [role=row][tabindex]";
const shown = (el: Element) =>
  el.getClientRects().length > 0 && !el.closest("[inert], [aria-hidden='true']") && !(el as HTMLButtonElement).disabled;

/** The control that does `b` here, if any: inside the focused list item or
 * post; else — unless a focus-scope key (post, items) has an item focused,
 * which only ever acts on it — the first one on the page outside any list
 * item (a page's own article, "mark all read"). Never a row you didn't
 * focus. */
export function actionEl(b: Binding): HTMLElement | null {
  const sel = `[data-key~="${b.action}"]`;
  const item = (document.activeElement as HTMLElement | null)?.closest(ITEM);
  const own = item && ([item, ...item.querySelectorAll(sel)].find((el) => el.matches(sel) && shown(el)) as HTMLElement | undefined);
  const focusScope = SCOPES[b.scope]?.level === "focus";
  if (own || (item && focusScope)) return own || null;
  // With nothing focused, a focus-scope key acts on the page's own content
  // only (its article, its ⋯), never the header's or a sidebar's controls.
  const root = focusScope ? document.getElementById("main-content") : document;
  return [...(root?.querySelectorAll<HTMLElement>(sel) ?? [])].find((el) => shown(el) && !el.parentElement?.closest(ITEM)) ?? null;
}

// The hint line reads the page through actionEl, which no signal tracks:
// focus moves and clicks (navigation, opening things) re-read it.
const [domTick, setDomTick] = createSignal(0);
let tickQueued = false;
function bumpHints() {
  if (tickQueued) return;
  tickQueued = true;
  requestAnimationFrame(() => { tickQueued = false; setDomTick((n) => n + 1); });
}

// ── Dispatch ────────────────────────────────────────────────────────────────

const SEQ_MS = 1500;
const [pending, setPending] = createSignal("");
/** The first key of a sequence typed so far ("g"), or "". */
export const pendingKey = pending;
let pendingTimer: ReturnType<typeof setTimeout> | undefined;
function setPendingFor(step: string) {
  clearTimeout(pendingTimer);
  setPending(step);
  if (step) pendingTimer = setTimeout(() => setPending(""), SEQ_MS);
}

/** Run the first of `cands` something here can do. True when one ran. */
function run(cands: Binding[], step: (b: Binding) => string, pressed: string): boolean {
  const regs = registrations();
  const recency = (scope: string) => regs.findLastIndex((r) => r.scope === scope);
  const sorted = [...cands].sort((a, b) => levelOf(a.scope) - levelOf(b.scope) || recency(b.scope) - recency(a.scope));
  for (const b of sorted) {
    const m = matchKey(step(b), pressed);
    const arg = typeof m === "string" ? m : undefined;
    for (const reg of [...regs].reverse()) {
      if (reg.scope !== b.scope) continue;
      const h = reg.handlers()[b.action];
      if (h && h(arg) !== false) return true;
    }
    const el = actionEl(b);
    if (el) {
      // A field marked with data-key (the new-task box) takes the focus.
      if (el.matches("input, textarea, select, [contenteditable]")) el.focus();
      else el.click();
      return true;
    }
  }
  return false;
}

/** Something on screen can do `b` now: a registered handler or a control. */
function available(b: Binding): boolean {
  return registrations().some((r) => r.scope === b.scope && !!r.handlers()[b.action]) || !!actionEl(b);
}

// A DOM listener, outside any reactive scope: the registry and the handler
// accessors are read once per key press, on purpose.
function dispatch(e: KeyboardEvent): void {
  untrack(() => dispatchKey(e));
}

function dispatchKey(e: KeyboardEvent): void {
  if (e.defaultPrevented || e.isComposing || MODIFIER_ONLY.has(e.key)) return;
  const pressed = eventKey(e);
  const live = bindings();
  const first = pending();
  setPendingFor("");

  if (first) {
    // The second key of a sequence: swallowed whatever it does, so a typo
    // after "g" doesn't fire a single-key action.
    e.preventDefault();
    const cands = live.filter((b) => {
      const s = steps(b.key);
      return s.length === 2 && s[0] === first && matchKey(s[1], pressed) !== false;
    });
    run(cands, (b) => steps(b.key)[1], pressed);
    return;
  }

  if (plainKeyBlocked(e, pressed)) return;
  const starts = live.filter((b) => {
    const s = steps(b.key);
    return s.length === 2 && s[0] === pressed;
  });
  if (starts.some(available)) {
    e.preventDefault();
    setPendingFor(pressed);
    return;
  }
  const cands = live.filter((b) => steps(b.key).length === 1 && matchKey(b.key, pressed) !== false);
  if (run(cands, (b) => b.key, pressed)) e.preventDefault();
}

/** Install the one document listener (and the hint refresh). Returns its remover. */
export function installShortcuts(): () => void {
  document.addEventListener("keydown", dispatch);
  document.addEventListener("focusin", bumpHints);
  document.addEventListener("click", bumpHints);
  return () => {
    document.removeEventListener("keydown", dispatch);
    document.removeEventListener("focusin", bumpHints);
    document.removeEventListener("click", bumpHints);
  };
}

// ── Hints ───────────────────────────────────────────────────────────────────

/** The bound keys on screen now, for a hint line: keymap order, bindings
 * that share a hint merged ("j/k"), a sequence group shown by its first key
 * ("g …"). While a sequence is pending: what can follow it. */
export function activeHints(): { keys: string[]; hint: string }[] {
  void domTick();
  const first = pending();
  const out: { keys: string[]; hint: string }[] = [];
  for (const b of bindings()) {
    if (!b.hint || !available(b)) continue;
    const s = steps(b.key);
    if (first && (s.length !== 2 || s[0] !== first)) continue;
    const key = first ? s[1] : s.length === 2 ? `${s[0]} …` : b.key;
    const last = out[out.length - 1];
    if (last?.hint === b.hint) {
      if (!last.keys.includes(key)) last.keys.push(key);
    } else out.push({ keys: [key], hint: b.hint });
  }
  return out;
}

/** While a sequence waits: each second key that does something here. */
export function nextKeys(): { key: string; action: string }[] {
  void domTick();
  const first = pending();
  if (!first) return [];
  return bindings()
    .filter((b) => steps(b.key)[0] === first && steps(b.key).length === 2 && available(b))
    .map((b) => ({ key: steps(b.key)[1], action: b.action }));
}

const SHOWN: Record<string, string> = { left: "←", right: "→", up: "↑", down: "↓", mod: "ctrl" };

/** A key for display: "shift+right" → "shift+→", "mod+k" → "ctrl+k", "g n" stays. */
export function keyLabel(spec: string): string {
  return spec.split(" ").map((s) => (s === "+" ? s : s.split("+").map((p) => SHOWN[p] ?? p).join("+"))).join(" ");
}
