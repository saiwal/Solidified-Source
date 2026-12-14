/**
 * Co-editing an Excalidraw scene file (`doc:file:<nick>:<b64url path>`)
 * through a live session (`useLiveDoc`, lib/collab.ts). Everyone loads the
 * saved file first; the room then carries what changed since:
 *
 * - Y.Map `elements`: id → the element, newest version wins. Excalidraw's own
 *   `reconcileElements` merges it into the canvas, so deletions (tombstones
 *   with a higher version) and z-order (fractional `index`) come along.
 * - Y.Map `files`: id → `{mimeType, path}` for images pasted while live. The
 *   paster uploads the image beside the scene in the cloud; the others fetch
 *   it from there. The room never holds image data.
 *
 * The room is a shared draft, like wiki pages: Save writes the scene file.
 */
import { CaptureUpdateAction, reconcileElements } from "@excalidraw/excalidraw";
import type { CollabSession } from "@utsukta/spa-core/lib/coedit";
import { davDirPath, davPath, parentPath, uploadFile } from "@/modules/files/api";
import { imagePath, newer, trustedImage, type Versioned } from "./scene-merge";

type RoomFile = { mimeType: string; path: string };

const dataUrl = (b: Blob) =>
  new Promise<string>((ok, fail) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result));
    r.onerror = () => fail(r.error);
    r.readAsDataURL(b);
  });

/**
 * Binds the canvas (Excalidraw's imperative API) to a synced session's doc.
 * `doc`/`writable` come from the caller's tracked read (the session's signals). Returns the unbind.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- see ExcalidrawCanvas
export function bindScene(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  sess: CollabSession, doc: NonNullable<ReturnType<CollabSession["ydoc"]>>, writable: boolean, api: any,
  nick: string, scenePath: string,
): () => void {
  const els = doc.getMap<Versioned>("elements");
  const files = doc.getMap<RoomFile>("files");
  let applying = false;
  // Images the canvas already has (from the saved file) or is uploading.
  const known = new Set(Object.keys(api.getFiles()));

  const applyRoom = () => {
    if (!els.size) return;
    // Copies: Excalidraw mutates elements in place, and the room's must stay as sent.
    const remote = [...els.values()].map((e) => structuredClone(e));
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const merged = reconcileElements(api.getSceneElementsIncludingDeleted(), remote as any, api.getAppState());
    applying = true;
    try {
      // NEVER: others' strokes stay out of our own undo history.
      api.updateScene({ elements: merged, captureUpdate: CaptureUpdateAction.NEVER });
    } finally {
      applying = false;
    }
  };

  const fetchFile = async (id: string, f: RoomFile) => {
    if (!trustedImage(scenePath, id, f)) return;
    known.add(id);
    try {
      const res = await fetch(davPath(nick, f.path), { credentials: "include" });
      if (!res.ok) return;
      api.addFiles([{ id, mimeType: f.mimeType, dataURL: await dataUrl(await res.blob()), created: Date.now() }]);
    } catch {
      known.delete(id); // try again on the next change
    }
  };

  const pushLocal = () => {
    if (applying || !writable) return;
    const out = newer(api.getSceneElementsIncludingDeleted() as Versioned[], els);
    // Copies, or the next in-place change would already be "in the room" and never sent.
    if (out.length) sess.edit(() => out.forEach((e) => els.set(e.id, structuredClone(e))));
    // A pasted image: upload it beside the scene, then tell the room where.
    for (const [id, f] of Object.entries(api.getFiles() as Record<string, { mimeType: string; dataURL: string }>)) {
      if (known.has(id) || files.has(id)) continue;
      known.add(id);
      const path = imagePath(scenePath, id, f.mimeType);
      void (async () => {
        const blob = await (await fetch(f.dataURL)).blob();
        await uploadFile(davDirPath(nick, parentPath(path)), new File([blob], path.split("/").pop()!, { type: f.mimeType }));
        sess.edit(() => files.set(id, { mimeType: f.mimeType, path }));
      })().catch(() => known.delete(id));
    }
  };

  // First in an empty room: the scene as we loaded it becomes the room's.
  if (!els.size && writable) pushLocal();
  applyRoom();
  files.forEach((f, id) => { if (!known.has(id)) void fetchFile(id, f); });
  if (!writable) api.updateScene({ appState: { viewModeEnabled: true } });

  const onEls = (ev: { transaction: Parameters<CollabSession["isRemote"]>[0] }) => { if (sess.isRemote(ev.transaction)) applyRoom(); };
  const onFiles = (ev: { transaction: Parameters<CollabSession["isRemote"]>[0]; keysChanged: Set<string> }) => {
    if (!sess.isRemote(ev.transaction)) return;
    ev.keysChanged.forEach((id) => {
      const f = files.get(id);
      if (f && !known.has(id)) void fetchFile(id, f);
    });
  };
  els.observe(onEls);
  files.observe(onFiles);
  // ponytail: every pointer move with a changed version goes out (Yjs batches
  // nothing); throttle here if big scenes feel slow.
  const offChange = api.onChange(pushLocal);
  return () => {
    els.unobserve(onEls);
    files.unobserve(onFiles);
    offChange();
  };
}
