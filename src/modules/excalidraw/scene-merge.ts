// Pure part of scene co-editing (scene-collab.ts), checkable alone:
// node --experimental-strip-types src/modules/excalidraw/scene-merge.test.ts

export type Versioned = { id: string; version: number };

/** Our elements the room doesn't have yet, or has an older version of. */
export function newer<T extends Versioned>(els: readonly T[], room: { get(id: string): Versioned | undefined }): T[] {
  return els.filter((e) => e.version > (room.get(e.id)?.version ?? -1));
}

/** Where a pasted image goes: beside the scene, named after it. */
export function imagePath(scenePath: string, fileId: string, mimeType: string): string {
  const base = scenePath.replace(/\.excalidraw$/i, "");
  const ext = (mimeType.split("/")[1] ?? "bin").replace("svg+xml", "svg").replace("jpeg", "jpg");
  return `${base}-${fileId.slice(0, 8)}.${ext}`;
}
