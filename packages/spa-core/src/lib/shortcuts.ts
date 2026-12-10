// Keyboard shortcuts: keys from ../keymap.json (shared with other clients),
// behaviour from whoever is on screen. A view calls
//   useShortcuts("calendar", () => ({ "calendar.next": () => …, … }))
// to bind its scope's actions while it is mounted; the handlers accessor is
// reactive, so leaving an action out (nothing playing, not logged in) unbinds
// it and drops its hint. One document listener (installShortcuts) dispatches.
// A handler returning false declines the key, and the search goes on.
import { createSignal, onSettled, untrack } from "solid-js";
import keymap from "../keymap.json";

export interface Binding {
  action: string;
  key: string;
  scope: string;
  hint: string;
}

export const BINDINGS: readonly Binding[] = keymap.bindings;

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

const NAMED: Record<string, string> = {
  " ": "space", Enter: "enter", Escape: "escape",
  ArrowLeft: "left", ArrowRight: "right", ArrowUp: "up", ArrowDown: "down",
};

/** A keydown in keymap notation: "j", "?", "shift+right", "mod+k". Shift is
 * named only where it isn't already in the character (letters, named keys):
 * "?" is "?", not "shift+/". */
export function eventKey(e: KeyboardEvent): string {
  const named = NAMED[e.key];
  const key = named ?? e.key.toLowerCase();
  const mods: string[] = [];
  if (e.ctrlKey || e.metaKey) mods.push("mod");
  if (e.altKey) mods.push("alt");
  if (e.shiftKey && (named || /^[a-z]$/i.test(e.key))) mods.push("shift");
  return [...mods, key].join("+");
}

/** Whether `pressed` fits binding key `spec`; a digit range ("1-9") yields
 * the digit, anything else true. */
export function matchKey(spec: string, pressed: string): string | boolean {
  const range = /^(\d)-(\d)$/.exec(spec);
  if (range) return /^\d$/.test(pressed) && pressed >= range[1] && pressed <= range[2] ? pressed : false;
  return spec === pressed;
}

const hasModifier = (spec: string) => /(^|\+)(mod|alt)\+/.test(spec);

// A plain key never fires while you type, under a modal dialog (composer,
// post detail…: only :modal, since MobileMenu's favorites sheet is an
// always-mounted role="dialog"), or — for enter/space — on a focused control,
// whose own activation that is. Modifier chords (mod+k) fire anywhere.
function plainKeyBlocked(e: KeyboardEvent, spec: string): boolean {
  const el = e.target as HTMLElement | null;
  if (el?.closest("input, textarea, select, [contenteditable]:not([contenteditable='false'])")) return true;
  if ((spec === "enter" || spec === "space") && el?.closest("button, a[href], summary, [role=button]")) return true;
  return !!document.querySelector("dialog:modal");
}

// A DOM listener, outside any reactive scope: the registry and the handler
// accessors are read once per key press, on purpose.
function dispatch(e: KeyboardEvent): void {
  untrack(() => dispatchKey(e));
}

function dispatchKey(e: KeyboardEvent): void {
  if (e.defaultPrevented) return;
  const pressed = eventKey(e);
  // Innermost (last mounted) first, so a view can claim a key from global.
  const regs = [...registrations()].reverse();
  for (const reg of regs) {
    const handlers = reg.handlers();
    for (const b of BINDINGS) {
      if (b.scope !== reg.scope || !handlers[b.action]) continue;
      const m = matchKey(b.key, pressed);
      if (m === false) continue;
      if (!hasModifier(b.key) && plainKeyBlocked(e, b.key)) continue;
      if (handlers[b.action]!(typeof m === "string" ? m : undefined) === false) continue;
      e.preventDefault();
      return;
    }
  }
}

/** Install the one document listener. Returns its remover. */
export function installShortcuts(): () => void {
  document.addEventListener("keydown", dispatch);
  return () => document.removeEventListener("keydown", dispatch);
}

/** The bound keys on screen now, for a hint line: keymap order, bindings
 * that share a hint merged ("j/k"). `keys` are in keymap notation. */
export function activeHints(): { keys: string[]; hint: string }[] {
  const bound = new Set<string>();
  for (const reg of registrations()) {
    const handlers = reg.handlers();
    for (const [action, fn] of Object.entries(handlers)) if (fn) bound.add(`${reg.scope} ${action}`);
  }
  const out: { keys: string[]; hint: string }[] = [];
  for (const b of BINDINGS) {
    if (!bound.has(`${b.scope} ${b.action}`)) continue;
    const last = out[out.length - 1];
    if (last?.hint === b.hint) last.keys.push(b.key);
    else out.push({ keys: [b.key], hint: b.hint });
  }
  return out;
}

const SHOWN: Record<string, string> = { left: "←", right: "→", up: "↑", down: "↓", mod: "ctrl" };

/** A key for display: "shift+right" → "shift+→", "mod+k" → "ctrl+k". */
export function keyLabel(spec: string): string {
  return spec.split("+").map((p) => SHOWN[p] ?? p).join("+");
}
