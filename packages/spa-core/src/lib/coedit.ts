/**
 * Co-editing for a composer, when the hub offers it: `useCoEdit(() => topic)`
 * gives RichEditor a `collab` binding. It subscribes to the `doc:` topic, and
 * only once the live sidecar admits us (a `doc` frame) loads Yjs
 * (`collab.ts`) — a hub without the live layer, with co-editing switched off,
 * or a doc we may not join never downloads it, and the editor stays as it is.
 *
 * Topics (Handlers/Live.php): `doc:wiki:<nick>:<wiki resource_id>:<b64url page>`,
 * `doc:note:<b64url mid>`, `doc:file:<nick>:<b64url .excalidraw path>`.
 */
import { createEffect, createSignal, untrack } from "solid-js";
import { liveSubscribe, type LiveFrame } from "./live";
import type { CollabSession, Peer } from "./collab";
import { currentHash, currentNick } from "../store/auth-store";
import { useNavViewer } from "../store/nav-store";

export type { CollabSession, Peer };

/** What RichEditor needs; inert until a session is synced. */
export type CoEdit = {
  active: () => boolean;
  writable: () => boolean;
  peers: () => Peer[];
  attach: (el: () => HTMLTextAreaElement | undefined, setBody: (v: string) => void) => () => void;
  local: (value: string) => void;
  undo: () => void;
  redo: () => void;
  canUndo: () => boolean;
  canRedo: () => boolean;
};

/** base64url, as the topics carry names and mids (which hold `:` and `/`). */
export function b64u(s: string): string {
  const bytes = new TextEncoder().encode(s);
  let bin = "";
  bytes.forEach((b) => (bin += String.fromCharCode(b)));
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/**
 * The live session for a `doc:` topic, or null (no live layer, not admitted,
 * not yet loaded). `topic` null = none. Text editors use `useCoEdit`; other
 * bindings (the Excalidraw scene) read `ydoc()` off this.
 */
export function useLiveDoc(topic: () => string | null) {
  const [s, setS] = createSignal<CollabSession | null>(null);
  const viewer = useNavViewer();
  // Shown to the others in the doc (awareness): the display name, else the nick.
  const me = () => ({ name: viewer()?.name || currentNick(), hash: currentHash() });

  createEffect(topic, (t) => {
    if (!t) return;
    let dead = false;
    let sess: CollabSession | undefined;
    let loading = false;
    const who = untrack(me);
    const off = liveSubscribe(t, (f: LiveFrame) => {
      if (f.type !== "doc" || loading) return;
      loading = true;
      void import("./collab").then((m) => {
        if (dead) return;
        sess = m.joinDoc(t, who, f);
        // Only now: the session holds its own subscription, so the room isn't left.
        off();
        setS(sess);
      });
    });
    return () => {
      dead = true;
      off();
      sess?.close();
      setS(null);
    };
  });
  return s;
}

/** Call in a composer: `topic` null = no co-editing (a new item, say). */
export function useCoEdit(topic: () => string | null): CoEdit {
  const s = useLiveDoc(topic);

  return {
    active: () => s()?.active() ?? false,
    writable: () => s()?.writable() ?? false,
    peers: () => s()?.peers() ?? [],
    attach: (el, setBody) => untrack(s)?.attach(el, setBody) ?? (() => {}),
    local: (v) => untrack(s)?.local(v),
    undo: () => untrack(s)?.undo(),
    redo: () => untrack(s)?.redo(),
    canUndo: () => s()?.canUndo() ?? false,
    canRedo: () => s()?.canRedo() ?? false,
  };
}
