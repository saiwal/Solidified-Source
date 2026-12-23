import { createSignal, For, lazy, Loading, Show, untrack, type JSX } from "solid-js";
import { useNavigate } from "@solidjs/router";
import {
  MdOutlineBookmark_add, MdOutlineCloud_upload, MdOutlineDownload,
  MdOutlineForum, MdOutlinePerson_add, MdOutlinePhoto_camera,
} from "solid-icons/md";
import { useI18n } from "@utsukta/spa-core/i18n";
import { useAuth } from "@utsukta/spa-core/store/auth-store";
import { useInstalledApps } from "@utsukta/spa-core/store/nav-store";
import { isModuleActive } from "@utsukta/spa-core/module-registry";
import { apiFetch } from "@utsukta/spa-core/lib/fetch";
import { toast } from "@utsukta/spa-core/store/toast";
import { openChat, openPost } from "@/shared/views/modal-host";
import { openConnectionRequestModal } from "@utsukta/spa-core/store/connection-request-modal";
import { TileFace, tileClass } from "@/shared/views/layout/AppDrawer";
import AddConnectionModal from "@/modules/directory/views/AddConnectionModal";
import NewRoomForm from "@/modules/chat/NewRoomForm";
import { createBookmark } from "@/modules/bookmarks/api";
import { davDirPath, uploadFile } from "@/modules/files/api";
import { WidgetShell } from "@ui/WidgetShell";
import { Modal, ModalPanel } from "@ui/Modal";
import { Button } from "@ui/Button";
import { Input } from "@ui/Field";
import { Spinner } from "@ui/Spinner";

// Lazy: it brings the image and video editors along.
const CameraCapture = lazy(() => import("@/shared/editor/attachments/CameraCapture"));

type Dialog = "camera" | "import" | "connect" | "bookmark" | "chat" | null;

// One-step actions that aren't composers (those are QuickComposeWidget):
// import a post by URL, connect, upload to the cloud root (a file or a photo
// taken now), bookmark a link,
// open a new chatroom. Each tile shows only while its app is installed.
export default function QuickActionsWidget() {
  const { t } = useI18n();
  const auth = useAuth();
  const navigate = useNavigate();
  const apps = useInstalledApps();
  const [dialog, setDialog] = createSignal<Dialog>(null);
  const [uploading, setUploading] = createSignal(false);
  const nick = () => auth()?.nick ?? "";
  const close = () => setDialog(null);
  let fileInput!: HTMLInputElement;

  async function upload(files: File[]) {
    if (!files.length) return;
    setUploading(true);
    let ok = 0;
    for (const f of files) {
      try { await uploadFile(davDirPath(nick(), ""), f); ok++; }
      catch (err) { toast.error(`${f.name}: ${(err as Error).message}`); }
    }
    setUploading(false);
    if (ok) toast.success(t("widgets.qa_uploaded", { count: String(ok) }), 6000, () => navigate(`/cloud/${nick()}`));
  }

  const tiles = (): { key: string; label: string; icon: JSX.Element; onClick: () => void }[] => {
    const a = apps();
    return [
      { key: "import", label: t("widgets.import_post"), icon: <MdOutlineDownload size={24} />, onClick: () => setDialog("import") },
      { key: "connect", label: t("widgets.qa_connect"), icon: <MdOutlinePerson_add size={24} />, onClick: () => setDialog("connect") },
      ...(isModuleActive("cloud", a) ? [{ key: "upload", label: t("widgets.qa_upload"), icon: <MdOutlineCloud_upload size={24} />, onClick: () => fileInput.click() },
        { key: "camera", label: t("widgets.qa_camera"), icon: <MdOutlinePhoto_camera size={24} />, onClick: () => setDialog("camera") }] : []),
      ...(isModuleActive("bookmarks", a) ? [{ key: "bookmark", label: t("widgets.qa_bookmark"), icon: <MdOutlineBookmark_add size={24} />, onClick: () => setDialog("bookmark") }] : []),
      ...(isModuleActive("chat", a) ? [{ key: "chat", label: t("widgets.qa_chatroom"), icon: <MdOutlineForum size={24} />, onClick: () => setDialog("chat") }] : []),
    ];
  };

  return (
    <WidgetShell title={t("widgets.quick_actions")}>
      <div class="px-(--ws-px) py-2 grid grid-cols-[repeat(auto-fill,minmax(4.5rem,1fr))] gap-1">
        <For each={tiles()}>
          {(tile) => (
            <button
              type="button"
              class={`${tileClass} focus-visible:outline-2 focus-visible:outline-accent`}
              disabled={(tile.key === "upload" || tile.key === "camera") && uploading()}
              onClick={tile.onClick}
            >
              <TileFace
                icon={tile.key === "upload" && uploading() ? <Spinner size="sm" /> : tile.icon}
                label={tile.label}
              />
            </button>
          )}
        </For>
      </div>
      <input ref={fileInput} type="file" multiple class="hidden" onChange={(e) => {
        const input = e.currentTarget;
        void upload(Array.from(input.files ?? []));
        input.value = "";
      }} />

      <Show when={dialog() === "camera"}>
        <Loading>
          <CameraCapture attachLabel={t("widgets.qa_save")} onClose={close} onCapture={(files) => void upload(files)} />
        </Loading>
      </Show>

      <Show when={dialog() === "import"}>
        <PromptModal
          title={t("widgets.import_post")}
          hint={t("widgets.import_post_hint")}
          fields={[{ placeholder: t("widgets.import_post_placeholder"), type: "url", required: true }]}
          submit={t("widgets.import_post_button")}
          busyLabel={t("widgets.import_post_busy")}
          onClose={close}
          onSubmit={async ([url]) => {
            const res = await apiFetch(`/spa/search?url=${encodeURIComponent(url)}`);
            const body = await res.json().catch(() => null);
            if (!res.ok || body?.error || !body?.data?.uuid) throw new Error(body?.error?.message ?? t("widgets.import_post_error"));
            close();
            openPost(body.data.uuid);
          }}
        />
      </Show>

      <Show when={dialog() === "connect"}>
        <AddConnectionModal
          onClose={close}
          onAdded={(conn) => { close(); if (conn) openConnectionRequestModal(conn.id); }}
        />
      </Show>

      <Show when={dialog() === "bookmark"}>
        <PromptModal
          title={t("widgets.qa_bookmark")}
          fields={[
            { placeholder: t("widgets.qa_bookmark_url"), type: "url", required: true },
            { placeholder: t("widgets.qa_bookmark_title") },
          ]}
          submit={t("widgets.qa_save")}
          onClose={close}
          onSubmit={async ([url, title]) => {
            await createBookmark({ url, title: title || url });
            close();
            toast.success(t("widgets.qa_bookmarked"));
          }}
        />
      </Show>

      <Show when={dialog() === "chat"}>
        <Modal onClose={close}>
          <ModalPanel size="md" title={t("widgets.qa_chatroom")} onClose={close}>
            <NewRoomForm
              bare
              nick={nick()}
              onCreated={(room) => { close(); openChat(nick(), room.id, room.name); }}
              onCancel={close}
            />
          </ModalPanel>
        </Modal>
      </Show>
    </WidgetShell>
  );
}

/** A small dialog of text fields; onSubmit throws to show its message. */
function PromptModal(props: {
  title: string;
  hint?: string;
  fields: { placeholder: string; type?: string; required?: boolean }[];
  submit: string;
  busyLabel?: string;
  onClose: () => void;
  onSubmit: (values: string[]) => Promise<void>;
}) {
  const { t } = useI18n();
  const [values, setValues] = createSignal<string[]>(untrack(() => props.fields.map(() => ""))); // seed: one value per field
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal<string | null>(null);
  const ready = () => props.fields.every((f, i) => !f.required || values()[i].trim());

  async function submit(e: Event) {
    e.preventDefault();
    if (!ready()) return;
    setBusy(true);
    setError(null);
    try { await props.onSubmit(values().map((v) => v.trim())); }
    catch (err) { setError((err as Error).message); }
    finally { setBusy(false); }
  }

  return (
    <Modal onClose={props.onClose}>
      <ModalPanel
        size="sm"
        title={props.title}
        onClose={props.onClose}
        footer={
          <>
            <Button variant="ghost" size="sm" onClick={props.onClose}>{t("ui.cancel_btn")}</Button>
            <Button size="sm" type="submit" form="hq-quick-action-form" disabled={busy() || !ready()}>
              <Show when={busy()}><Spinner size="xs" /></Show>
              {busy() && props.busyLabel ? props.busyLabel : props.submit}
            </Button>
          </>
        }
      >
        <form id="hq-quick-action-form" class="p-4 space-y-2" onSubmit={submit}>
          <For each={props.fields}>
            {(f, i) => (
              <Input
                class="w-full"
                type={f.type ?? "text"}
                autofocus={i() === 0}
                aria-label={f.placeholder}
                placeholder={f.placeholder}
                value={values()[i()]}
                onInput={(e) => {
                  const v = e.currentTarget.value;
                  const at = i();
                  setValues((prev) => prev.map((x, j) => (j === at ? v : x)));
                  setError(null);
                }}
              />
            )}
          </For>
          <Show when={props.hint}><p class="text-xs text-muted">{props.hint}</p></Show>
          <Show when={error()}><p class="text-xs text-danger-txt" role="alert">{error()}</p></Show>
        </form>
      </ModalPanel>
    </Modal>
  );
}
