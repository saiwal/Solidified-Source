import { createSignal, createMemo, createStore, createEffect, untrack } from "solid-js";
import { wallAttach, updatePermissions } from "@/modules/files/api";
import type { FileMeta, FileAcl } from "@/modules/files/api";
import type { Photo } from "@/modules/photos/api/api";
import type { Attachment, AttachmentStore } from "./types";
import { storageGet, storageSet, storageDel } from "@utsukta/spa-core/lib/storage";
import { channelKey } from "@utsukta/spa-core/store/auth-store";
import { bbAlt } from "./insertHelpers";
import { autoPoster } from "./videoPoster";
import { translate } from "@utsukta/spa-core/i18n";

// ── Serialisable subset saved to IDB ─────────────────────────────────────────
// File objects and blob: URLs are ephemeral and cannot survive a page reload,
// so we strip them when persisting and only restore ready attachments.

type DraftAttachment = {
  id: string;
  source: Attachment["source"];
  filename: string;
  isImage: boolean;
  isVideo: boolean;
  isAudio: boolean;
  hash?: string;
  revision?: number;
  resourceId?: string;
  insertUrl?: string;
  photoPageUrl?: string;
  thumbUrl?: string;   // only non-blob: URLs
  altText?: string;
  posterUrl?: string;
  posterHash?: string;
};

function toSerializable(a: Attachment): DraftAttachment {
  return {
    id: a.id,
    source: a.source,
    filename: a.filename,
    isImage: a.isImage,
    isVideo: a.isVideo,
    isAudio: a.isAudio,
    hash: a.hash,
    revision: a.revision,
    resourceId: a.resourceId,
    insertUrl: a.insertUrl,
    photoPageUrl: a.photoPageUrl,
    thumbUrl: a.thumbUrl?.startsWith("blob:")
      ? (a.isImage && a.insertUrl?.startsWith("http") ? a.insertUrl : a.posterUrl)
      : a.thumbUrl,
    altText: a.altText,
    posterUrl: a.posterUrl?.startsWith("blob:") ? undefined : a.posterUrl,
    posterHash: a.posterHash,
  };
}

function fromDraft(d: DraftAttachment): Attachment {
  return { ...d, status: "ready", progress: 100 };
}

// ── Helpers ───────────────────────────────────────────────────────────────────

const IMAGE_TYPES = new Set([
  "image/jpeg", "image/jpg", "image/png", "image/gif",
  "image/webp", "image/avif", "image/svg+xml",
]);

function isImageMime(mime: string): boolean {
  return IMAGE_TYPES.has(mime.toLowerCase());
}

function isImageFilename(name: string): boolean {
  return /\.(jpe?g|png|gif|webp|avif|svg)$/i.test(name);
}

function isVideoMime(mime: string): boolean {
  return mime.startsWith("video/");
}

function isVideoFilename(name: string): boolean {
  return /\.(mp4|webm|ogv?|mov|avi|mkv|m4v|ts|mts|wmv|flv)$/i.test(name);
}

function isAudioMime(mime: string): boolean {
  return mime.startsWith("audio/");
}

function isAudioFilename(name: string): boolean {
  // .webm is included here too because it's a shared container: our in-app
  // audio recorder (CameraCapture) saves audio-only recordings as
  // "audio-*.webm" (MediaRecorder has no audio-specific WebM extension), so
  // the extension alone can't tell an audio-only webm from a video one —
  // that case is disambiguated by MIME below, in classifyMedia().
  return /\.(mp3|ogg|oga|wav|flac|aac|m4a|opus|webm)$/i.test(name);
}

// Classify a file as video xor audio, never both.
//
// Neither signal is trustworthy alone:
// - MIME lies for some audio containers, e.g. certain browsers report an
//   .m4a file as "video/mp4" since M4A is just an MP4 container with no
//   video track — so a video/audio MIME can't override a specific,
//   non-webm extension.
// - The extension lies for .webm specifically, since it's shared between
//   audio-only and video recordings (see isAudioFilename above) — that
//   case must fall back to MIME, which MediaRecorder sets correctly
//   ("audio/webm" vs "video/webm").
function classifyMedia(name: string, mime: string): { isVideo: boolean; isAudio: boolean } {
  const extAudio = isAudioFilename(name);
  const extVideo = isVideoFilename(name);
  if (extAudio && !extVideo) return { isVideo: false, isAudio: true };
  if (extVideo && !extAudio) return { isVideo: true, isAudio: false };
  // Ambiguous (.webm matches both lists) or no extension match — use MIME.
  if (isAudioMime(mime)) return { isVideo: false, isAudio: true };
  if (isVideoMime(mime)) return { isVideo: true, isAudio: false };
  // .webm with no/generic MIME: default to video, matching legacy behavior.
  if (extVideo) return { isVideo: true, isAudio: false };
  return { isVideo: false, isAudio: false };
}

function uid(): string {
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}

// ── Store factory ─────────────────────────────────────────────────────────────

export function createAttachmentStore(nick: string, scope: string): AttachmentStore {
  const DRAFT_KEY = untrack(() => channelKey(`draft-att:${scope}`));

  const [state, setState] = createStore<{ items: Attachment[] }>({ items: [] });

  let currentAcl: FileAcl | null = null;

  function applyAcl(hash: string) {
    if (!currentAcl) return;
    void updatePermissions(nick, hash, currentAcl).catch(() => {});
  }

  // Guard: don't wipe the IDB key before the async load resolves
  const [draftLoaded, setDraftLoaded] = createSignal(false);

  // Load persisted attachments from IDB on init
  storageGet<DraftAttachment[]>(DRAFT_KEY, []).then((saved) => {
    if (saved.length > 0) setState((s) => { s.items = saved.map(fromDraft); });
    setDraftLoaded(true);
  });

  // Persist ready attachments whenever the list changes (after initial load)
  createEffect(() => (draftLoaded() ? state.items.filter((a) => a.status === "ready").map(toSerializable) : null), (data) => {
    if (!data) return;
    if (data.length > 0) void storageSet(DRAFT_KEY, data);
    else void storageDel(DRAFT_KEY);
  });

  const attachments = () => state.items;
  const uploading = createMemo(() => state.items.some((a) => a.status === "uploading"));

  function update(id: string, patch: Partial<Attachment>) {
    setState((s) => { for (const a of s.items) if (a.id === id) Object.assign(a, patch); });
  }

  /**
   * Upload a poster frame for a video attachment and return the fields to
   * patch onto it. Never rejects: a poster is optional, so a failure here
   * (undecodable codec, upload error) must not take the video down with it.
   * Poster photos aren't in the body as [zmg] or [attachment], so core's
   * fix_attached_permissions() never sees them — applyAcl/setAcl are the only
   * thing keeping their ACL in step with the post's.
   */
  async function uploadPoster(id: string, file: File, given?: File): Promise<Partial<Attachment>> {
    const frame = given ?? await autoPoster(file);
    if (!frame) return {};
    const preview = URL.createObjectURL(frame);
    update(id, { thumbUrl: preview });
    try {
      const res = await wallAttach(nick, frame);
      if (!res.isPhoto || !res.src) return { thumbUrl: undefined };
      applyAcl(res.hash);
      return { posterUrl: res.src, posterHash: res.hash, thumbUrl: res.src };
    } catch {
      return { thumbUrl: undefined };
    } finally {
      URL.revokeObjectURL(preview);
    }
  }

  function addUploads(files: FileList | File[], poster?: File) {
    const arr = Array.from(files);
    const newItems: Attachment[] = arr.map((file) => {
      const { isVideo, isAudio } = classifyMedia(file.name, file.type);
      return {
        id: uid(),
        source: "upload" as const,
        status: "uploading" as const,
        progress: 0,
        filename: file.name,
        isImage: isImageMime(file.type) || isImageFilename(file.name),
        isVideo,
        isAudio,
        thumbUrl: (isImageMime(file.type) || isImageFilename(file.name)) ? URL.createObjectURL(file) : undefined,
        file,
      };
    });

    setState((s) => { s.items.push(...newItems); });

    for (const item of newItems) {
      void (async () => {
        // In parallel with the video itself; the chip stays "uploading" until
        // both settle, so a submit can't race past a poster still in flight.
        const posterP = item.isVideo
          ? uploadPoster(item.id, item.file!, arr.length === 1 ? poster : undefined)
          : Promise.resolve({});
        try {
          const res = await wallAttach(nick, item.file!, (pct) => update(item.id, { progress: pct }));
          if (res.isPhoto) {
            // Photos: resourceId = attach hash (= photo resource_id); insertUrl for [zmg] inline embed.
            // Keep the absolute URL so magic-auth works for private photos on remote servers.
            // Hubzilla's fix_attached_permissions() uses the attach record (flags=1) to update
            // photo permissions to match the post ACL when the post is submitted.
            update(item.id, {
              status: "ready",
              progress: 100,
              resourceId: res.hash,
              insertUrl: res.src,
              photoPageUrl: `${window.location.origin}/photos/${nick}/image/${res.hash}`,
            });
          } else {
            // For video/audio: use the absolute /attach/hash URL from the server response.
            // For other files: store hash,revision for the [attachment] tag.
            let insertUrl: string;
            if (item.isVideo || item.isAudio) {
              insertUrl = res.src ?? `${window.location.origin}/attach/${res.hash}`;
            } else {
              insertUrl = `${res.hash},${res.revision}`;
            }
            update(item.id, {
              status: "ready",
              progress: 100,
              hash: res.hash,
              revision: res.revision,
              insertUrl,
              ...(await posterP),
            });
          }
          applyAcl(res.hash);
        } catch (err: unknown) {
          const msg = err instanceof Error ? err.message : translate("ui.err_upload");
          update(item.id, { status: "error", error: msg });
          if (item.thumbUrl) URL.revokeObjectURL(item.thumbUrl);
        }
      })();
    }
  }

  function addCloudFiles(files: FileMeta[]) {
    const newItems: Attachment[] = files.map((f) => ({
      id: uid(),
      source: "cloud-file" as const,
      status: "ready" as const,
      progress: 100,
      filename: f.filename,
      isImage: f.is_photo || isImageFilename(f.filename),
      isVideo: isVideoFilename(f.filename),
      isAudio: isAudioFilename(f.filename),
      hash: f.hash,
      // Images go in as /photo/<hash>-1, which is what core itself embeds
      // (include/photos.php builds [zmg=…/photo/<resource_id>-<scale>] and
      // Embedphotos does the same; the extension is optional, core sets the
      // Content-type). A cloud image's photo rows are keyed by the attach hash
      // even when it was uploaded over WebDAV — Zotlabs/Storage/Directory.php
      // passes resource_id => hash to photo_upload() — and scales 0-3 always
      // exist. The /cloud/ path is a SabreDAV request with a folder ACL walk
      // and no max-age: fine as a download link, ruinous as an <img src> on a
      // public post, where it costs a php-fpm worker per image per viewer.
      // Absolute, like the upload and Photos paths (whose src comes back
      // z_root()-prefixed): both bbcode.ts:1122 and core's include/bbcode.php
      // match [zmg=http…] specifically, so a relative URL here falls through
      // to the generic [img options] handler and renders the label as the src.
      insertUrl: f.is_photo
        ? `${window.location.origin}/photo/${f.hash}-1`
        : `${window.location.origin}/cloud/${nick}/${f.display_path
            .split("/")
            .map(encodeURIComponent)
            .join("/")}`,
      // With this set, insertBBCode emits the same [zrl=…][zmg=…][/zrl] form
      // as the upload and Photos-tab paths — which is core's own form. Without
      // it a cloud image came out as a bare [img], the odd one out of three.
      photoPageUrl: f.is_photo
        ? `${window.location.origin}/photos/${nick}/image/${f.hash}`
        : undefined,
    }));
    setState((s) => { s.items.push(...dedup(s.items, newItems)); });
    for (const item of newItems) {
      if (item.hash) applyAcl(item.hash);
    }
  }

  function addPhotos(photos: Photo[]) {
    const newItems: Attachment[] = photos.map((p) => ({
      id: uid(),
      source: "photo" as const,
      status: "ready" as const,
      progress: 100,
      filename: p.filename,
      isImage: true,
      isVideo: false,
      isAudio: false,
      thumbUrl: p.src,
      insertUrl: p.src,
      photoPageUrl: p.link,
      resourceId: p.resource_id,
    }));
    setState((s) => { s.items.push(...dedup(s.items, newItems)); });
    for (const item of newItems) {
      if (item.resourceId) applyAcl(item.resourceId);
    }
  }

  function remove(id: string) {
    const item = state.items.find((a) => a.id === id);
    if (item?.source === "upload" && item.thumbUrl?.startsWith("blob:")) {
      URL.revokeObjectURL(item.thumbUrl);
    }
    setState((s) => { s.items = s.items.filter((a) => a.id !== id); });
  }

  function setAltText(id: string, text: string) {
    update(id, { altText: text });
  }

  /**
   * Alt edited on the other side — the editor's image popup, which only knows
   * the image's URL — so the chip's ALT badge keeps showing what the body
   * actually says. No-op for images that aren't attachments of this composer.
   */
  function setAltByUrl(url: string, text: string) {
    setState((s) => { for (const a of s.items) if (a.insertUrl === url) a.altText = text; });
  }

  function insertBBCode(id: string): string {
    const item = state.items.find((a) => a.id === id);
    if (!item || !item.insertUrl) return "";
    if (item.isImage) {
      const label = item.altText?.trim() || item.filename;
      if (item.photoPageUrl) {
        return `[zrl=${item.photoPageUrl}][zmg=${item.insertUrl}]${label}[/zmg][/zrl]`;
      }
      return item.altText?.trim()
        ? `[img ${bbAlt(item.altText)}]${item.insertUrl}[/img]`
        : `[img]${item.insertUrl}[/img]`;
    }
    // Note: do NOT also append an [attachment] tag here for video/audio.
    // Hubzilla core already links the upload to the post via the attach
    // hash embedded in the media URL (plus the ACL update on upload) —
    // adding a second, explicit [attachment]hash,revision[/attachment] tag
    // for the same file made core register/display it as a *second*,
    // redundant attachment on the post (tried this; caused duplicates).
    if (item.isVideo) {
      return item.posterUrl
        ? `[zvideo poster='${item.posterUrl}']${item.insertUrl}[/zvideo]`
        : `[zvideo]${item.insertUrl}[/zvideo]`;
    }
    if (item.isAudio) return `[zaudio]${item.insertUrl}[/zaudio]`;
    return `[attachment]${item.insertUrl}[/attachment]`;
  }

  async function setPoster(id: string, frame: File): Promise<Attachment | undefined> {
    const res = await wallAttach(nick, frame);
    if (!res.isPhoto || !res.src) throw new Error(translate("ui.err_upload"));
    applyAcl(res.hash);
    // ponytail: the replaced poster photo stays in the wall album; delete it via the Photos API if the clutter matters
    update(id, { posterUrl: res.src, posterHash: res.hash, thumbUrl: res.src });
    return state.items.find((a) => a.id === id);
  }

  function setAcl(acl: FileAcl | null) {
    currentAcl = acl;
    if (!acl) return;
    for (const att of state.items) {
      const hash = att.hash ?? att.resourceId;
      if (att.status === "ready" && hash) applyAcl(hash);
      if (att.posterHash) applyAcl(att.posterHash);
    }
  }

  function clear() {
    state.items.forEach((a) => {
      if (a.source === "upload" && a.thumbUrl?.startsWith("blob:")) {
        URL.revokeObjectURL(a.thumbUrl);
      }
    });
    setState((s) => { s.items = []; });
    void storageDel(DRAFT_KEY);
  }

  return { attachments, uploading, addUploads, setPoster, addCloudFiles, addPhotos, remove, setAltText, setAltByUrl, insertBBCode, setAcl, clear };
}

// Prevent adding the same hash or resourceId twice
function dedup(existing: readonly Attachment[], incoming: Attachment[]): Attachment[] {
  const hashes = new Set(existing.map((a) => a.hash).filter(Boolean));
  const rids = new Set(existing.map((a) => a.resourceId).filter(Boolean));
  return incoming.filter(
    (a) =>
      !(a.hash && hashes.has(a.hash)) &&
      !(a.resourceId && rids.has(a.resourceId)),
  );
}
