/**
 * A co-editing session on a `doc:` topic: a Yjs document synced through the
 * live sidecar's room (packages/spa-live), bound to a source textarea. Loaded
 * lazily by `coedit.ts` once the sidecar has admitted us, so Yjs never reaches
 * a hub without co-editing. Protocol: src/docs/dev/en/3-data/live-protocol.md.
 *
 * The room is a shared draft: the hub stays the source of truth and people
 * still save through the normal endpoints.
 */
import * as Y from "yjs";
import * as sync from "y-protocols/sync";
import * as awp from "y-protocols/awareness";
import * as encoding from "lib0/encoding";
import * as decoding from "lib0/decoding";
import { createSignal, untrack } from "solid-js";
import { liveOnBinary, liveSendBinary, liveSubscribe, type LiveFrame } from "./live";
import { avatarHue } from "./avatar";
import { mapSelection, splice } from "./collab-text";

const LOCAL = Symbol("local");   // our own edits: the only ones undo tracks
const REMOTE = Symbol("remote"); // what the room sent
const SYNC = 0;
const AWARENESS = 1;
const QUERY_AWARENESS = 3;

export type Peer = { id: number; name: string; hue: number };

export type CollabSession = ReturnType<typeof joinDoc>;

/** `first`: the `doc` frame that admitted us (coedit.ts saw it before loading this). */
export function joinDoc(topic: string, me: { name: string; hash: string }, first: LiveFrame) {
  let doc = new Y.Doc();
  let aw = new awp.Awareness(doc);
  let gen = "";
  let undo: Y.UndoManager | null = null;
  const [text, setText] = createSignal<Y.Text | null>(null);
  const [synced, setSynced] = createSignal<Y.Doc | null>(null);
  const [write, setWrite] = createSignal(false);
  const [peers, setPeers] = createSignal<Peer[]>([]);
  const [hist, setHist] = createSignal(0);
  const bump = () => setHist((n) => n + 1);

  const send = (type: number, fill: (e: encoding.Encoder) => void) => {
    const e = encoding.createEncoder();
    encoding.writeVarUint(e, type);
    fill(e);
    liveSendBinary(topic, encoding.toUint8Array(e));
  };

  function wire() {
    const d = doc;
    const a = aw;
    d.on("update", (u: Uint8Array, origin: unknown) => {
      // Offline edits stay in the doc and go out with the next sync.
      if (origin !== REMOTE) send(SYNC, (e) => sync.writeUpdate(e, u));
    });
    a.on("update", ({ added, updated, removed }: Record<string, number[]>, origin: unknown) => {
      if (origin === "local")
        send(AWARENESS, (e) => encoding.writeVarUint8Array(e, awp.encodeAwarenessUpdate(a, [...added, ...updated, ...removed])));
    });
    a.on("change", () => {
      const list: Peer[] = [];
      a.getStates().forEach((s, id) => {
        if (id !== d.clientID && s?.user?.name) list.push({ id, name: s.user.name, hue: avatarHue(s.user.name) });
      });
      setPeers(list);
    });
    a.setLocalStateField("user", { name: me.name, hash: me.hash });
  }
  wire();

  // The room was opened anew (sidecar restart, or everyone gone past its
  // grace): our copy belongs to the old one and would merge in twice.
  function reset() {
    undo?.destroy();
    undo = null;
    setText(null);
    setSynced(null);
    aw.destroy();
    doc.destroy();
    doc = new Y.Doc();
    aw = new awp.Awareness(doc);
    wire();
  }

  function admitted(f: LiveFrame) {
    if (gen && f.data?.gen !== gen) reset();
    gen = f.data?.gen ?? "";
    setWrite(!!f.data?.write);
    send(SYNC, (e) => sync.writeSyncStep1(e, doc));
    send(AWARENESS, (e) => encoding.writeVarUint8Array(e, awp.encodeAwarenessUpdate(aw, [doc.clientID])));
    send(QUERY_AWARENESS, () => {});
  }

  const offBin = liveOnBinary(topic, (payload) => {
    const d = decoding.createDecoder(payload);
    const type = decoding.readVarUint(d);
    if (type === SYNC) {
      const e = encoding.createEncoder();
      encoding.writeVarUint(e, SYNC);
      const t = sync.readSyncMessage(d, e, doc, REMOTE);
      if (encoding.length(e) > 1) liveSendBinary(topic, encoding.toUint8Array(e));
      // The room's state has arrived: from now on the editor edits it.
      if (t === sync.messageYjsSyncStep2 && !untrack(text)) {
        const yt = doc.getText("body");
        undo = new Y.UndoManager(yt, { trackedOrigins: new Set([LOCAL]) });
        undo.on("stack-item-added", bump);
        undo.on("stack-item-popped", bump);
        setText(yt);
        setSynced(doc);
      }
    } else if (type === AWARENESS) {
      awp.applyAwarenessUpdate(aw, decoding.readVarUint8Array(d), REMOTE);
    }
  });
  const offEv = liveSubscribe(topic, (f) => { if (f.type === "doc") admitted(f); });
  admitted(first);

  return {
    /** Synced with the room: the editor now edits the shared text. */
    active: () => !!text(),
    writable: () => write(),
    peers,

    /** The synced Y.Doc (null until synced, and again after a reset), for other bindings. */
    ydoc: synced,
    /** Run our own change to the doc, so the room gets it and the remote echo is told apart. */
    edit: (fn: () => void) => untrack(synced)?.transact(fn, LOCAL),
    isRemote: (tr: Y.Transaction) => tr.origin === REMOTE,

    /**
     * The shared text drives the editor: its content now, then every change
     * from others (the caret carried through). Returns the unbind.
     */
    attach(el: () => HTMLTextAreaElement | undefined, setBody: (v: string) => void): () => void {
      const yt = untrack(text);
      if (!yt) return () => {};
      const obs = (ev: Y.YTextEvent, tr: Y.Transaction) => {
        if (tr.origin === LOCAL) return;
        const value = yt.toString();
        const ta = el();
        if (ta && ta.value !== value) {
          const [s, e] = mapSelection(ev.delta, ta.selectionStart, ta.selectionEnd);
          const focused = document.activeElement === ta;
          ta.value = value; // same string again from setBody: the caret stays (HTML spec)
          if (focused) ta.setSelectionRange(s, e);
        }
        setBody(value);
      };
      setBody(yt.toString());
      yt.observe(obs);
      return () => yt.unobserve(obs);
    },

    /** Our editor's body now reads `value`: put the difference into the shared text. */
    local(value: string) {
      const yt = untrack(text);
      if (!yt || !untrack(write)) return;
      const d = splice(yt.toString(), value);
      if (!d) return;
      doc.transact(() => {
        if (d.del) yt.delete(d.at, d.del);
        if (d.ins) yt.insert(d.at, d.ins);
      }, LOCAL);
    },

    // Undo only our own edits, never someone else's.
    undo: () => void undo?.undo(),
    redo: () => void undo?.redo(),
    canUndo: () => (hist(), !!undo?.canUndo()),
    canRedo: () => (hist(), !!undo?.canRedo()),

    close() {
      awp.removeAwarenessStates(aw, [doc.clientID], "local");
      offEv();
      offBin();
      undo?.destroy();
      aw.destroy();
      doc.destroy();
    },
  };
}
