// mxc:// media → object URL. Authenticated download (Matrix 1.11, bearer
// token) where the server supports it, legacy unauthenticated otherwise.
// Encrypted rooms send `file` (EncryptedFile) instead of `url`: checked
// against its SHA-256 and AES-CTR decrypted here, since the SDK doesn't.
import type { EncryptedFile } from "matrix-js-sdk/lib/@types/media.js";
import { createSignal } from "solid-js";
import { client, type sdk } from "./client";
import { decryptAttachment, encryptAttachment, safeType } from "./media-crypto";

export type MediaSource = { url?: string; file?: EncryptedFile };

// What the homeserver supports, per client: the next sign-in may be elsewhere.
type ServerInfo = { authMedia: Promise<boolean>; maxUpload: Promise<number | undefined> };
const servers = new WeakMap<sdk.MatrixClient, ServerInfo>();
function serverInfo(c: sdk.MatrixClient): ServerInfo {
  let s = servers.get(c);
  if (!s) {
    // Unknown (offline?): ask again next time.
    const authMedia = c.isVersionSupported("v1.11").catch(() => { servers.delete(c); return false; });
    s = { authMedia, maxUpload: authMedia.then((auth) => c.getMediaConfig(auth)).then((m) => m["m.upload.size"]).catch(() => undefined) };
    servers.set(c, s);
  }
  return s;
}

async function fetchMxc(mxc: string, thumb?: { w: number; h: number }): Promise<{ data: ArrayBuffer; type: string }> {
  const c = client();
  if (!c) throw new Error("not signed in");
  const auth = await serverInfo(c).authMedia;
  const url = c.mxcUrlToHttp(mxc, thumb?.w, thumb?.h, thumb ? "scale" : undefined, false, true, auth);
  if (!url) throw new Error("bad mxc url");
  const r = await fetch(url, auth ? { headers: { Authorization: `Bearer ${c.getAccessToken()}` } } : {});
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return { data: await r.arrayBuffer(), type: r.headers.get("Content-Type") ?? "" };
}

// ponytail: object URLs are never revoked — fine for a session's worth of
// media; add an LRU with URL.revokeObjectURL if long sessions grow memory.
const cache = new Map<string, Promise<string>>();

/** Object URL for an attachment (or a server-side thumbnail of an unencrypted one). */
export function mediaUrl(src: MediaSource, mimetype: string | undefined, thumb?: { w: number; h: number }): Promise<string> {
  const id = src.file?.url ?? src.url ?? "";
  if (!id.startsWith("mxc://")) return Promise.reject(new Error("no media"));
  const key = `${id}|${src.file ? "" : thumb ? `${thumb.w}x${thumb.h}` : ""}`;
  let p = cache.get(key);
  if (!p) {
    p = (async () => {
      if (src.file) {
        const data = await decryptAttachment(src.file, (await fetchMxc(src.file.url)).data);
        return URL.createObjectURL(new Blob([data], { type: safeType(mimetype) }));
      }
      // Thumbnails/avatars have no declared type: trust the server's, through the same allowlist.
      const r = await fetchMxc(id, thumb);
      return URL.createObjectURL(new Blob([r.data], { type: safeType(thumb ? r.type.split(";")[0] : mimetype ?? r.type.split(";")[0]) }));
    })();
    p.catch(() => cache.delete(key));
    cache.set(key, p);
  }
  return p;
}

// ── sending ───────────────────────────────────────────────────────────────────

const msgtypeFor = (mime: string) =>
  mime.startsWith("image/") ? "m.image" : mime.startsWith("video/") ? "m.video" : mime.startsWith("audio/") ? "m.audio" : "m.file";

/** Throws when a file is over the homeserver's limit — ask before downloading a hub file, too. */
export async function checkSize(name: string, size: number): Promise<void> {
  const c = client();
  const limit = c && await serverInfo(c).maxUpload;
  if (limit && size > limit) throw new Error(`${name}: ${(size / 1048576).toFixed(1)} MB > ${(limit / 1048576).toFixed(1)} MB`);
}

/**
 * Upload one file and post it to the room — encrypted first when the room is.
 * ponytail: no thumbnail is generated; viewers fall back to the full file
 * (ours does). Add one (canvas → JPEG) if large photos feel slow elsewhere.
 */
export async function sendAttachment(roomId: string, f: File, onProgress?: (fraction: number) => void): Promise<void> {
  const c = client();
  if (!c) throw new Error("not signed in");
  await checkSize(f.name, f.size);

  const mime = f.type || "application/octet-stream";
  const msgtype = msgtypeFor(mime);
  const info: Record<string, unknown> = { mimetype: mime, size: f.size };
  if (msgtype === "m.image") {
    try {
      const bmp = await createImageBitmap(f);
      info.w = bmp.width;
      info.h = bmp.height;
      bmp.close();
    } catch { /* undecodable here: send without dimensions */ }
  }

  const encrypted = !!c.getRoom(roomId)?.hasEncryptionStateEvent();
  const progressHandler = onProgress ? (p: { loaded: number; total: number }) => onProgress(p.total ? p.loaded / p.total : 0) : undefined;
  const content: Record<string, unknown> = { msgtype, body: f.name, filename: f.name, info };
  if (encrypted) {
    const enc = await encryptAttachment(await f.arrayBuffer());
    const up = await c.uploadContent(new Blob([enc.data]), { type: "application/octet-stream", includeFilename: false, progressHandler });
    content.file = { ...enc.file, url: up.content_uri };
  } else {
    const up = await c.uploadContent(f, { type: mime, name: f.name, progressHandler });
    content.url = up.content_uri;
  }
  await c.sendMessage(roomId, content as never);
}

// ── transfers ─────────────────────────────────────────────────────────────────

/** The upload in progress, shown in its room even if you left and came back. */
export type Transfer = { roomId: string; label: string; fraction: number };
const [transfer, setTransfer] = createSignal<Transfer | null>(null);
export { transfer };
let last: Promise<void> = Promise.resolve();

/** Run uploads one at a time, in order. A failed one is reported; the rest go on. */
export function enqueue(roomId: string, label: string, run: (onProgress: (fraction: number) => void) => Promise<unknown>, onError: (e: Error) => void): void {
  last = last.then(async () => {
    setTransfer({ roomId, label, fraction: 0 });
    try { await run((fraction) => setTransfer({ roomId, label, fraction })); }
    catch (e) { onError(e as Error); }
    finally { setTransfer(null); }
  });
}
