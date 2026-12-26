import { davPath } from "@/shared/lib/shareLinks";
import { apiFetch } from "@utsukta/spa-core/lib/fetch";
import { translate } from "@utsukta/spa-core/i18n";

// ── Types ─────────────────────────────────────────────────────────────────────

export interface FileAcl {
  allow_gid: string[];
  allow_cid: string[];
  deny_gid:  string[];
  deny_cid:  string[];
  /**
   * Explicit audience. When set, the arrays above are ignored:
   * "private" = the owning channel only, "contacts" = the channel's default
   * ACL, "public" = no ACL at all. Sent for every non-custom picker mode —
   * leaving it off would make "connections" indistinguishable from "public"
   * (both send empty arrays), which silently unshares the file.
   */
  scope?: "private" | "contacts" | "public";
}

export interface FileMeta {
  id:           number;
  hash:         string;
  filename:     string;
  filetype:     string;
  filesize:     number;
  folder:       string;  // parent folder hash ('' = root)
  display_path: string;  // path within cloud, e.g. "Documents/report.pdf"
  is_dir:       boolean;
  is_photo:     boolean;
  created:      string;
  edited:       string;
  revision:     number;
  /** Owner, or a non-folder this viewer uploaded — core's WebDAV delete rule. */
  can_delete:   boolean;
  acl:          FileAcl;
  /** Downscaled /photo URL for photos, in folder listings only. */
  thumb?:       string | null;
}

/** Site config for the `wopi` addon (Collabora office editing). */
export interface WopiConfig {
  url: string;
  /** Mime types the WOPI client can open, or null when the hub hasn't cached
   *  the discovery list yet — treat null as "unknown, let the user try". */
  types: string[] | null;
}

/** Whether a file can be handed to the WOPI client. */
export function wopiEditable(wopi: WopiConfig | null, f: FileMeta): boolean {
  return !!wopi && !f.is_dir && (wopi.types === null || wopi.types.includes(f.filetype));
}

// ── Theme API ─────────────────────────────────────────────────────────────────

/** List the contents of a folder by its hash ('' = root). */
export async function listFolder(nick: string, folderHash: string): Promise<FileMeta[]> {
  const url = folderHash
    ? `/spa/files/${nick}/folder/${encodeURIComponent(folderHash)}`
    : `/spa/files/${nick}`;
  const res = await apiFetch(url);
  if (!res.ok) throw new Error(`${translate("ui.load_failed")} (${res.status})`);
  const json = await res.json();
  return json.data ?? [];
}

// Same as listFolder, but also surfaces whether the viewer holds write_storage
// on this channel (any observer with the ACL grant, not just the owner) —
// used to gate edit UI (upload, rename, delete, etc).
export async function listFolderMeta(
  nick: string,
  folderHash: string,
): Promise<{ items: FileMeta[]; canWrite: boolean; defaultAcl: FileAcl; wopi: WopiConfig | null }> {
  const url = folderHash
    ? `/spa/files/${nick}/folder/${encodeURIComponent(folderHash)}`
    : `/spa/files/${nick}`;
  const res = await apiFetch(url);
  if (!res.ok) throw new Error(`${translate("ui.load_failed")} (${res.status})`);
  const json = await res.json();
  return {
    items: json.data ?? [],
    canWrite: !!json.meta?.can_write,
    // What scope "contacts" writes for this channel — attach has no
    // public_policy column, so it is the only way to read "Connections" back.
    defaultAcl: json.meta?.default_acl
      ?? { allow_cid: [], allow_gid: [], deny_cid: [], deny_gid: [] },
    wopi: json.meta?.wopi ?? null,
  };
}

/** Name search across a folder's whole subtree ('' = entire cloud); needs ≥2 chars. */
export async function searchFiles(nick: string, q: string, folderHash: string): Promise<FileMeta[]> {
  // `term`, never `q`: Hubzilla routes on ?q=<path>, so a `q` param hijacks the request.
  const qs = new URLSearchParams({ term: q, folder: folderHash });
  const res = await apiFetch(`/spa/files/${nick}/search?${qs}`);
  if (!res.ok) throw new Error(`${translate("ui.load_failed")} (${res.status})`);
  return (await res.json()).data ?? [];
}

/** Decoded pathname of a same-origin /cloud/ URL, else null. */
export function cloudKey(url: string, origin = location.origin): string | null {
  try {
    const u = new URL(url, origin);
    if (u.origin !== origin) return null;
    const path = u.pathname.split("/").map(decodeURIComponent).join("/").replace(/\/+$/, "");
    return path === "/cloud" || path.startsWith("/cloud/") ? path : null;
  } catch {
    return null;
  }
}

/** Parent folder of an item's display path ("a/b/c.txt" → "a/b"). */
export const parentPath = (displayPath: string) => displayPath.split("/").slice(0, -1).join("/");

// A search hit plus the folders above it, rebuilt from display paths. Only
// hits carry `file`; intermediate folders are known by path alone.
export interface PNode { name: string; path: string; file?: FileMeta; children: PNode[] }

export function pruneTree(hits: FileMeta[]): PNode[] {
  const root: PNode = { name: "", path: "", children: [] };
  const byPath = new Map<string, PNode>([["", root]]);
  const nodeAt = (path: string): PNode => {
    let n = byPath.get(path);
    if (!n) {
      const cut = path.lastIndexOf("/");
      n = { name: path.slice(cut + 1), path, children: [] };
      nodeAt(cut < 0 ? "" : path.slice(0, cut)).children.push(n);
      byPath.set(path, n);
    }
    return n;
  };
  for (const f of hits) nodeAt(f.display_path).file = f;
  const sort = (n: PNode) => {
    const isDir = (x: PNode) => !x.file || x.file.is_dir;
    n.children.sort((a, b) => isDir(a) !== isDir(b) ? (isDir(a) ? -1 : 1) : a.name.localeCompare(b.name));
    n.children.forEach(sort);
  };
  sort(root);
  return root.children;
}

/**
 * Map an <AclPicker> selection ("{type}:{xid}" keys) onto the FileAcl shape the
 * permissions endpoint expects. Shared by the files permissions panel and the
 * Excalidraw save dialog.
 */
export function aclFromPickerKeys(
  mode: "public" | "connections" | "me" | "custom",
  allowKeys: Iterable<string>,
  denyKeys: Iterable<string>,
): Partial<FileAcl> {
  const allow_cid: string[] = [], allow_gid: string[] = [];
  const deny_cid:  string[] = [], deny_gid:  string[] = [];
  if (mode === "custom") {
    const split = (keys: Iterable<string>, cid: string[], gid: string[]) => {
      for (const key of keys) {
        const [type, ...rest] = key.split(":");
        const xid = rest.join(":");
        if (type === "c") cid.push(xid);
        else if (type === "g") gid.push(xid);
      }
    };
    split(allowKeys, allow_cid, allow_gid);
    split(denyKeys, deny_cid, deny_gid);
  }
  const scope = ({
    me:          "private",
    connections: "contacts",
    public:      "public",
    custom:      undefined,
  } as const)[mode];
  return { allow_cid, allow_gid, deny_cid, deny_gid, scope };
}

/** Update ACL for a file or folder. group_allow / contact_allow are arrays of hashes. */
export async function updatePermissions(
  nick: string,
  hash: string,
  acl: Partial<FileAcl>,
  recurse = false
): Promise<FileMeta> {
  const res = await apiFetch(`/spa/files/${nick}/permissions`, {
    method: "POST",
    body: JSON.stringify({
      hash,
      recurse,
      scope:         acl.scope,
      group_allow:   acl.allow_gid ?? [],
      contact_allow: acl.allow_cid ?? [],
      group_deny:    acl.deny_gid  ?? [],
      contact_deny:  acl.deny_cid  ?? [],
    }),
  });
  if (!res.ok) throw new Error(`${translate("ui.err_save")} (${res.status})`);
  const json = await res.json();
  return json.data;
}

/** One item's metadata — used for the open folder, which no listing contains. */
export async function fetchFileMeta(nick: string, hash: string): Promise<FileMeta> {
  const res = await apiFetch(`/spa/files/${nick}/meta/${encodeURIComponent(hash)}`);
  if (!res.ok) throw new Error(`${translate("ui.load_failed")} (${res.status})`);
  return (await res.json()).data;
}

/**
 * Download items, one request each — deliberately not the selection-zip route,
 * which builds the whole archive on disk before streaming, so a big selection
 * burns disk and can hit the PHP timeout. A folder arrives as its own zip, tree
 * intact. Staggered because browsers drop programmatic downloads fired in one tick.
 */
export function downloadItems(nick: string, items: FileMeta[]): void {
  items.forEach((item, i) => {
    setTimeout(() => {
      const a = document.createElement("a");
      a.href = downloadUrl(nick, item.hash);
      a.download = item.is_dir ? `${item.filename}.zip` : item.filename;
      document.body.append(a);
      a.click();
      a.remove();
    }, i * 300);
  });
}

/** URL that streams a file, or zips-and-streams a folder. Use as an <a href download>. */
export function downloadUrl(nick: string, hash: string): string {
  return `/spa/files/${nick}/download/${encodeURIComponent(hash)}`;
}

/** Rename a file or folder in place. */
export async function renameItem(nick: string, hash: string, filename: string): Promise<FileMeta> {
  const res = await apiFetch(`/spa/files/${nick}/rename`, {
    method: "POST",
    body: JSON.stringify({ hash, filename }),
  });
  if (!res.ok) throw new Error(`${translate("ui.err_rename")} (${res.status})`);
  const json = await res.json();
  return json.data;
}

/** Move a file or folder into another folder ('' = root). */
export async function moveItem(nick: string, hash: string, folder: string): Promise<FileMeta> {
  const res = await apiFetch(`/spa/files/${nick}/move`, {
    method: "POST",
    body: JSON.stringify({ hash, folder }),
  });
  if (!res.ok) throw new Error(`${translate("ui.err_save")} (${res.status})`);
  const json = await res.json();
  return json.data;
}

/** Copy a file or folder into another folder ('' = root). Returns the new copy's metadata. */
export async function copyItem(nick: string, hash: string, folder: string): Promise<FileMeta> {
  const res = await apiFetch(`/spa/files/${nick}/copy`, {
    method: "POST",
    body: JSON.stringify({ hash, folder }),
  });
  if (!res.ok) throw new Error(`${translate("ui.err_save")} (${res.status})`);
  const json = await res.json();
  return json.data;
}

/** List category terms attached to a file or folder. */
export async function getCategories(nick: string, hash: string): Promise<string[]> {
  const res = await apiFetch(`/spa/files/${nick}/categories/${encodeURIComponent(hash)}`);
  if (!res.ok) throw new Error(`${translate("ui.load_failed")} (${res.status})`);
  const json = await res.json();
  return json.data?.categories ?? [];
}

/** Replace category terms for a file or folder. */
export async function setCategories(nick: string, hash: string, categories: string[]): Promise<string[]> {
  const res = await apiFetch(`/spa/files/${nick}/categories`, {
    method: "POST",
    body: JSON.stringify({ hash, categories }),
  });
  if (!res.ok) throw new Error(`${translate("ui.err_save")} (${res.status})`);
  const json = await res.json();
  return json.data?.categories ?? [];
}

/** Every category in the channel's cloud, with how many visible items carry it. */
export async function listCategoryCounts(nick: string): Promise<{ name: string; count: number }[]> {
  const res = await apiFetch(`/spa/files/${nick}/categories`);
  if (!res.ok) throw new Error(`${translate("ui.load_failed")} (${res.status})`);
  return (await res.json()).data ?? [];
}

/** Items carrying a category anywhere under a folder's subtree ('' = entire cloud). */
export async function filesInCategory(nick: string, cat: string, folderHash: string): Promise<FileMeta[]> {
  const qs = new URLSearchParams({ cat, folder: folderHash });
  const res = await apiFetch(`/spa/files/${nick}/search?${qs}`);
  if (!res.ok) throw new Error(`${translate("ui.load_failed")} (${res.status})`);
  return (await res.json()).data ?? [];
}

// ── wall_upload / wall_attach (post-attachment upload) ────────────────────────

export interface WallUploadResult {
  resource_id: string;
  src: string;   // relative photo URL, e.g. /photo/HASH-1
  body: string;  // original BBCode body from server
}

export interface WallAttachResult {
  hash: string;         // attach table hash (= photo resource_id for images)
  revision: number;     // 0 for photos, actual revision for files
  isPhoto: boolean;
  src?: string;         // media URL: photo from [zmg=URL], video/audio from [video]/[audio] tag
  message: string;      // full BBCode from server
}

function xhrRaw(url: string, file: File, onProgress?: (pct: number) => void): Promise<string> {
  return new Promise((resolve, reject) => {
    const fd = new FormData();
    fd.append("userfile", file, file.name);
    const xhr = new XMLHttpRequest();
    xhr.open("POST", url);
    xhr.withCredentials = true;
    if (onProgress)
      xhr.upload.onprogress = (e) => {
        if (e.lengthComputable) onProgress(Math.round((e.loaded / e.total) * 100));
      };
    xhr.onload = () => {
      if (xhr.status < 300) resolve(xhr.responseText);
      else reject(new Error(`${translate("ui.err_upload")} (${xhr.status})`));
    };
    xhr.onerror = () => reject(new Error(translate("ui.err_network")));
    xhr.send(fd);
  });
}

/**
 * Upload a photo via wall_upload.
 * Core responds with plain-text BBCode:
 *   \n\n[zrl=.../photos/nick/image/HASH][zmg=URL]filename[/zmg][/zrl]\n\n
 */
export async function wallUpload(
  nick: string,
  file: File,
  onProgress?: (pct: number) => void,
): Promise<WallUploadResult> {
  const body = (await xhrRaw(`/wall_upload/${encodeURIComponent(nick)}`, file, onProgress)).trim();
  if (!body) throw new Error(translate("ui.err_upload"));

  const hashMatch = body.match(/\/image\/([a-f0-9-]+)/i);
  if (!hashMatch) throw new Error(translate("ui.err_upload"));
  const resource_id = hashMatch[1];

  // Prefer the explicit [zmg=URL] value; fall back to constructing /photo/HASH-1
  const zmgMatch = body.match(/\[zmg=([^\]]+)\]/i);
  const src = zmgMatch ? zmgMatch[1] : `/photo/${resource_id}-1`;

  return { resource_id, src, body };
}

/**
 * Upload any file (image or non-image) via wall_attach.
 *
 * Core always responds with JSON: {"message": "...bbcode..."}
 *
 * For images (is_photo): message = [zrl=.../image/HASH][zmg=URL]filename[/zmg][/zrl]
 *   — hash extracted from /image/HASH, photo URL from [zmg=URL]
 *
 * For files: message = (optional audio/video bbcode)[attachment]hash,revision[/attachment]
 *   — hash and revision extracted from [attachment] tag
 *
 * wall_attach sets flags=1 on the attach record so Hubzilla's item_store()
 * automatically corrects permissions to match the post ACL when the post is submitted.
 * wall_upload does NOT create an attach record, so permissions never get fixed — always use wall_attach.
 */
export async function wallAttach(
  nick: string,
  file: File,
  onProgress?: (pct: number) => void,
): Promise<WallAttachResult> {
  const text = await xhrRaw(`/wall_attach/${encodeURIComponent(nick)}`, file, onProgress);
  let json: { message?: string };
  try { json = JSON.parse(text); }
  catch { throw new Error(translate("ui.err_upload")); }

  const message = json.message ?? "";
  if (!message) throw new Error(translate("ui.err_upload"));

  // Photo response: [zrl=.../photos/nick/image/HASH][zmg=URL]filename[/zmg][/zrl]
  const photoHashMatch = message.match(/\/image\/([a-f0-9-]+)/i);
  if (photoHashMatch) {
    const hash = photoHashMatch[1];
    const zmgMatch = message.match(/\[zmg=([^\]]+)\]/i);
    const src = zmgMatch ? zmgMatch[1] : undefined;
    return { hash, revision: 0, isPhoto: true, src, message };
  }

  // File response: [attachment]hash,revision[/attachment]
  // May be preceded by [zvideo]/[video] or [zaudio]/[audio] for media files.
  const attachMatch = message.match(/\[attachment\]([^,\]]+),(\d+)/i);
  if (!attachMatch) throw new Error(translate("ui.err_upload"));
  const mediaMatch = message.match(/\[z?(?:video|audio)\](.*?)\[\/z?(?:video|audio)\]/i);
  const src = mediaMatch ? mediaMatch[1].trim() : undefined;
  return { hash: attachMatch[1], revision: parseInt(attachMatch[2], 10), isPhoto: false, src, message };
}

// ── WebDAV helpers (upload, delete, mkdir) ────────────────────────────────────

/** Build the WebDAV path for a file/folder from its display_path. */
export { davPath };

/** Build the WebDAV directory path for the current folder. */
export function davDirPath(nick: string, folderDisplayPath: string): string {
  return folderDisplayPath
    ? `/cloud/${nick}/${folderDisplayPath.split("/").map(encodeURIComponent).join("/")}/`
    : `/cloud/${nick}/`;
}

// SabreDAV error responses are a small XML doc with a <s:message> element
// carrying the thrown exception's message (e.g. a quota-exceeded notice) —
// always present regardless of the server's debugExceptions setting.
function parseDavErrorMessage(xml: string): string | null {
  const match = xml.match(/<s:message>([\s\S]*?)<\/s:message>/);
  if (!match) return null;
  const ta = document.createElement("textarea");
  ta.innerHTML = match[1];
  return ta.value.trim() || null;
}

/** `ifNew`: fail rather than replace a file of that name. The server decides
 *  what counts as the same name — its database may ignore case and accents. */
export async function uploadFile(
  dirPath: string,
  file: File,
  onProgress?: (pct: number) => void,
  ifNew = false,
): Promise<void> {
  const url = dirPath.endsWith("/") ? dirPath : dirPath + "/";
  await new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url + encodeURIComponent(file.name));
    xhr.withCredentials = true;
    xhr.setRequestHeader("Content-Type", file.type || "application/octet-stream");
    if (ifNew) xhr.setRequestHeader("If-None-Match", "*");
    if (onProgress)
      xhr.upload.onprogress = (e) => {
        if (e.lengthComputable) onProgress(Math.round((e.loaded / e.total) * 100));
      };
    xhr.onload = () => {
      // 201 new / 204 overwrite. /cloud answers a DAV error with an HTML page
      // and 200 (core's Cloud::DAVException), so 200 is a failure here.
      if (xhr.status === 201 || xhr.status === 204) { resolve(); return; }
      const msg = parseDavErrorMessage(xhr.responseText) ?? `${translate("ui.err_upload")} (${xhr.status})`;
      reject(new Error(msg));
    };
    xhr.onerror = () => reject(new Error(translate("ui.err_network")));
    xhr.send(file);
  });
}

// Not WebDAV: core's /cloud never lets a non-owner delete, and answers its
// errors with an HTML page and HTTP 200 (see Files.php deleteItem).
export async function deleteItem(nick: string, hash: string): Promise<void> {
  const res = await apiFetch(`/spa/files/${nick}/delete`, {
    method: "POST",
    body: JSON.stringify({ hash }),
  }, false);
  if (!res.ok) {
    const msg = (await res.json().catch(() => null))?.error?.message;
    throw new Error(msg ?? `${translate("ui.err_delete")} (${res.status})`);
  }
}

export async function createFolder(dirPath: string, name: string): Promise<void> {
  const base = dirPath.endsWith("/") ? dirPath : dirPath + "/";
  const res  = await fetch(base + encodeURIComponent(name), {
    method: "MKCOL",
    credentials: "include",
  });
  // 201 only: see uploadFile on /cloud's 200 error page.
  if (res.status !== 201) throw new Error(`${translate("ui.err_save")} (${res.status})`);
}

/** After a visitor's upload/mkdir: add them to its ACL so they can see it
 *  (Files.php claimItems). Best effort — the upload itself succeeded. */
export async function claimItems(nick: string, folderHash: string, names: string[]): Promise<void> {
  await apiFetch(`/spa/files/${nick}/claim`, {
    method: "POST",
    body: JSON.stringify({ folder: folderHash, names }),
  }, false).catch(() => undefined);
}

// ── URL ⇄ folder path ─────────────────────────────────────────────────────────
//
// The folder path in the URL (/cloud/:nick/tmp/folder%202) is the source of
// truth for which folder the file list shows — that is what a shared link, a
// post attachment and the address bar all carry.

/** One breadcrumb frame: a folder, by hash, on the way down from the root. */
export interface FolderFrame {
  hash: string;
  displayPath: string;
  label: string;
}

/** Decoded folder segments of a cloud URL: "/cloud/sk/tmp/folder%202" → ["tmp", "folder 2"] */
export function cloudPathSegments(pathname: string, nick: string): string[] {
  const parts = pathname.split("/").filter(Boolean).map(decodeURIComponent);
  if (parts[0] !== "cloud" || parts[1] !== nick) return [];
  return parts.slice(2);
}

/** Inverse of the above — "" (root) gives "/cloud/:nick". */
export function cloudPath(nick: string, displayPath: string): string {
  return displayPath ? davPath(nick, displayPath) : `/cloud/${nick}`;
}

/**
 * Walk root → leaf turning display-path segments into folder frames (the file
 * list keys off folder *hashes*, which only a listing can supply).
 *
 * Stops at the first segment that isn't a folder, so a URL naming a file opens
 * its containing folder rather than dead-ending — and when that last segment
 * *is* a file there, it comes back as `file` so the caller can preview it.
 */
export async function resolveFolderPath(
  nick: string,
  segs: string[],
): Promise<{ frames: FolderFrame[]; file?: FileMeta }> {
  const frames: FolderFrame[] = [];
  let hash = "";
  for (const [i, seg] of segs.entries()) {
    const items = await listFolder(nick, hash);
    const dir = items.find((f) => f.is_dir && f.filename === seg);
    if (!dir) {
      const file = i === segs.length - 1 ? items.find((f) => !f.is_dir && f.filename === seg) : undefined;
      return { frames, file };
    }
    hash = dir.hash;
    frames.push({ hash, displayPath: dir.display_path, label: dir.filename });
  }
  return { frames };
}
