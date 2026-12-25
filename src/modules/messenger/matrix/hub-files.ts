// Between Matrix and the hub's cloud: a hub file as something to send, and a
// received attachment saved into Files.
import { createFolder, davDirPath, listFolder, updatePermissions, uploadFile, type FileMeta } from "@/modules/files/api";
import { currentHash, currentNick } from "@utsukta/spa-core/store/auth-store";
import type { HubFile } from "@utsukta/spa-core/store/share";
import { checkSize } from "./media";
import { freeName } from "./text";

/** Download a hub file to send a copy of it. */
export async function readHubFile(f: HubFile): Promise<File> {
  if (f.size) await checkSize(f.name, f.size);
  const r = await fetch(f.url);
  const blob = await r.blob();
  // /cloud answers an error with an HTML page and status 200; a real HTML file has the listed size.
  if (!r.ok || (blob.type.startsWith("text/html") && blob.size !== f.size)) throw new Error(`${f.name}: HTTP ${r.status}`);
  return new File([blob], f.name, { type: f.type || blob.type });
}

/** Where saved attachments go, in the root of your cloud. */
export const SAVE_FOLDER = "matrix";

const isPrivate = ({ acl }: FileMeta) => !acl.allow_gid.length && acl.allow_cid.length === 1 && acl.allow_cid[0] === currentHash();

/**
 * Save an attachment to your cloud and return the name it got. A new file takes
 * its folder's audience, so the folder is made private first, and one that is
 * shared by now is refused: this came from a private conversation.
 */
export async function saveToFiles(file: Blob, name: string, onProgress: (fraction: number) => void, errors: { shared: string; refused: string }): Promise<string> {
  const nick = currentNick();
  const find = async () => (await listFolder(nick, "")).find((f) => f.is_dir && f.filename === SAVE_FOLDER);
  let dir = await find();
  if (!dir) {
    await createFolder(davDirPath(nick, ""), SAVE_FOLDER);
    dir = await find();
    if (dir) dir = await updatePermissions(nick, dir.hash, { scope: "private" });
  }
  if (!dir) throw new Error(errors.refused);
  if (!isPrivate(dir)) throw new Error(errors.shared);

  const names = async () => (await listFolder(nick, dir.hash)).map((f) => f.filename);
  const free = freeName(name, await names());
  await uploadFile(davDirPath(nick, SAVE_FOLDER), new File([file], free), (pct) => onProgress(pct / 100), true);
  // Core drops a file over quota or size after answering "created".
  if (!(await names()).includes(free)) throw new Error(errors.refused);
  return free;
}
