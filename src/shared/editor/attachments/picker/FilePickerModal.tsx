import {
  createSignal,
  Show,
  type Component,
} from "solid-js";
import PhotosPicker from "./PhotosPicker";
import FilesPicker from "./FilesPicker";
import type { FileMeta } from "@/modules/files/api";
import type { Photo } from "@/modules/photos/api/api";
import type { AttachmentAccept } from "../AttachmentBar";
import { useI18n } from "@utsukta/spa-core/i18n";

import { Modal, ModalPanel } from "@ui/Modal";
import { Button } from "@ui/Button";
import { Tabs } from "@ui/Tabs";
type Tab = "photos" | "files";

interface Props {
  nick: string;
  accept: AttachmentAccept;
  onClose: () => void;
  onSelectFiles: (files: FileMeta[]) => void;
  onSelectPhotos: (photos: Photo[]) => void;
}

const FilePickerModal: Component<Props> = (props) => {
  const { t } = useI18n();
  const defaultTab = (): Tab =>
    props.accept === "files" ? "files" : "photos";

  const [tab, setTab] = createSignal<Tab>(defaultTab());
  const [selectedPhotoIds, setSelectedPhotoIds] = createSignal<Set<string>>(new Set());
  const [selectedFileHashes, setSelectedFileHashes] = createSignal<Set<string>>(new Set());
  const [photoMap, setPhotoMap] = createSignal<Map<string, Photo>>(new Map());
  const [fileMap, setFileMap] = createSignal<Map<string, FileMeta>>(new Map());

  function togglePhoto(photo: Photo) {
    setSelectedPhotoIds((prev) => {
      const next = new Set(prev);
      next.has(photo.resource_id) ? next.delete(photo.resource_id) : next.add(photo.resource_id);
      return next;
    });
    setPhotoMap((prev) => {
      const next = new Map(prev);
      if (next.has(photo.resource_id)) next.delete(photo.resource_id);
      else next.set(photo.resource_id, photo);
      return next;
    });
  }

  function toggleFile(file: FileMeta) {
    setSelectedFileHashes((prev) => {
      const next = new Set(prev);
      next.has(file.hash) ? next.delete(file.hash) : next.add(file.hash);
      return next;
    });
    setFileMap((prev) => {
      const next = new Map(prev);
      if (next.has(file.hash)) next.delete(file.hash);
      else next.set(file.hash, file);
      return next;
    });
  }

  function confirm() {
    // Both tabs: what was picked before switching is still picked.
    const photos = Array.from(photoMap().values());
    const files = Array.from(fileMap().values());
    if (photos.length) props.onSelectPhotos(photos);
    if (files.length) props.onSelectFiles(files);
    if (!photos.length && !files.length) props.onClose();
  }

  const selectionCount = () => selectedPhotoIds().size + selectedFileHashes().size;

  return (
    <Modal onClose={props.onClose} class="z-[60]">
      <ModalPanel
        title={t("editor.attach_existing")}
        onClose={props.onClose}
        size="xl"
        class="flex flex-col h-[85vh] overflow-hidden"
      >
        {/* Header */}

        {/* Tabs */}
        <Tabs
          variant="underline"
          class="px-4 pt-2 border-b border-rim shrink-0"
          label={t("editor.attach_existing")}
          value={tab()}
          onChange={setTab}
          items={[
            ...(props.accept !== "files" ? [{ value: "photos" as Tab, label: t("editor.photos_tab") }] : []),
            ...(props.accept !== "photos" ? [{ value: "files" as Tab, label: t("editor.files_tab") }] : []),
          ]}
        />

        {/* Content */}
        <div class="flex-1 overflow-hidden min-h-0 p-4">
          <Show when={tab() === "photos"}>
            <PhotosPicker
              nick={props.nick}
              selected={selectedPhotoIds}
              onToggle={togglePhoto}
            />
          </Show>
          <Show when={tab() === "files"}>
            <FilesPicker
              nick={props.nick}
              accept={props.accept}
              selected={selectedFileHashes}
              onToggle={toggleFile}
            />
          </Show>
        </div>

        {/* Footer */}
        <footer class="flex items-center justify-between px-4 py-3 border-t border-rim bg-elevated shrink-0">
          <span class="text-xs text-muted">
            <Show when={selectionCount() > 0} fallback={t("editor.select_to_attach")}>
              {t("editor.selected_count", { count: selectionCount() })}
            </Show>
          </span>
          <div class="flex gap-2">
            <Button variant="ghost" size="sm" onClick={props.onClose}>
              {t("editor.cancel_btn")}
            </Button>
            <Button size="sm" disabled={selectionCount() === 0} onClick={confirm}>
              {selectionCount() > 0
                ? t("editor.attach_count_btn", { count: selectionCount() })
                : t("editor.attach_btn")}
            </Button>
          </div>
        </footer>
      </ModalPanel>
    </Modal>
  );
};

export default FilePickerModal;
