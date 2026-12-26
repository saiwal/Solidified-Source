import { createEffect, createSignal, lazy, Show, Loading, untrack } from "solid-js";
import { useSearchParams } from "@solidjs/router";
import { useI18n, translate } from "@utsukta/spa-core/i18n";
import { currentNick } from "@utsukta/spa-core/store/auth-store";
import ExcalidrawCanvas, { type ExcalidrawExport } from "@/modules/excalidraw/ExcalidrawCanvas";
import { openSceneFromCloud } from "@/modules/excalidraw/scene-io";
import { bindScene } from "@/modules/excalidraw/scene-collab";
import { davDirPath, davPath, parentPath, uploadFile } from "@/modules/files/api";
import { b64u, useLiveDoc } from "@utsukta/spa-core/lib/coedit";
import { buttonClass } from "@ui/Button";

const FilePickerModal = lazy(() => import("@/shared/editor/attachments/picker/FilePickerModal"));
const SaveToCloudDialog = lazy(() => import("@/modules/excalidraw/SaveToCloudDialog"));

export function ExcalidrawTool() {
  const { t } = useI18n();
  const [exportApi, setExportApi] = createSignal<ExcalidrawExport>();
  const [saveOpen, setSaveOpen] = createSignal(false);
  const [pickerOpen, setPickerOpen] = createSignal(false);
  const [error, setError] = createSignal("");
  const [status, setStatus] = createSignal("");

  // An opened cloud scene: `?scene=<nick>/<display path>`, so it's linkable
  // (Cloud's preview links here) and everyone on it shares one live room.
  const [params, setParams] = useSearchParams<{ scene?: string }>();
  const scene = () => {
    const s = params.scene ?? "";
    const i = s.indexOf("/");
    return i > 0 && /\.excalidraw$/i.test(s) ? { key: s, nick: s.slice(0, i), path: s.slice(i + 1) } : null;
  };
  const [loaded, setLoaded] = createSignal("");
  createEffect(() => ({ api: exportApi(), sc: scene() }), ({ api, sc }) => {
    if (!api || !sc || untrack(loaded) === sc.key) return;
    void run(async () => {
      const res = await fetch(davPath(sc.nick, sc.path), { credentials: "include" });
      if (!res.ok) throw new Error(`${translate("ui.load_failed")} (${res.status})`);
      await api.loadScene(await res.blob());
      setLoaded(sc.key);
    });
  });
  // Joined only once the saved file is on the canvas: an empty room takes it from us.
  const live = useLiveDoc(() => {
    const sc = scene();
    return sc && loaded() === sc.key ? `doc:file:${sc.nick}:${b64u(sc.path)}` : null;
  });
  createEffect(
    () => ({ s: live(), doc: live()?.ydoc(), w: !!live()?.writable(), api: exportApi(), sc: scene() }),
    ({ s, doc, w, api, sc }) => (s && doc && api && sc ? bindScene(s, doc, w, api.raw, sc.nick, sc.path) : undefined),
  );
  const peers = () => live()?.peers().map((p) => p.name).join(", ") ?? "";

  const save = () => run(async () => {
    const sc = scene();
    const api = exportApi();
    if (!sc || !api) return;
    const file = await api.toSceneFile(sc.path.split("/").pop());
    await uploadFile(davDirPath(sc.nick, parentPath(sc.path)), file);
    setStatus(t("editor.excalidraw_saved"));
  });

  async function run(fn: () => Promise<void>) {
    setError("");
    setStatus("");
    try {
      await fn();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  const download = async () => {
    const file = await exportApi()?.toPngFile("drawing.png");
    if (!file) return;
    const url = URL.createObjectURL(file);
    const a = document.createElement("a");
    a.href = url;
    a.download = file.name;
    a.click();
    URL.revokeObjectURL(url);
  };

  const btn = buttonClass("ghost");

  return (
    <div class="flex flex-col gap-3 h-[75vh]">
      <div class="flex-1 min-h-0 rounded-xl border border-rim overflow-hidden">
        <ExcalidrawCanvas onReady={setExportApi} />
      </div>
      <Show when={live()?.active()}>
        <div role="status" class="flex items-start gap-2 text-xs text-muted">
          <span aria-hidden="true" class="mt-1 size-2 shrink-0 rounded-full bg-success" />
          <span>{peers() ? t("editor.coedit_with", { names: peers() }) : t("editor.coedit_live")}</span>
        </div>
      </Show>
      <Show when={error()}>
        <p class="text-xs text-danger-txt">{error()}</p>
      </Show>
      <Show when={status()}>
        <p class="text-xs text-muted">{status()}</p>
      </Show>
      <div class="flex flex-wrap items-center justify-end gap-2">
        <Show when={scene()}>
          <button onClick={() => void save()} class={buttonClass("primary")}>
            {t("tools.excalidraw_save")}
          </button>
        </Show>
        <button onClick={() => setPickerOpen(true)} class={btn}>
          {t("editor.excalidraw_open")}
        </button>
        <button onClick={() => setSaveOpen(true)} class={btn}>
          {t("editor.excalidraw_save_cloud")}
        </button>
        <button onClick={() => void download()} class={btn}>
          {t("tools.excalidraw_download")}
        </button>
      </div>

      <Show when={saveOpen() && exportApi()}>
        <Loading>
          <SaveToCloudDialog
            nick={currentNick()}
            api={exportApi()!}
            onClose={() => setSaveOpen(false)}
            onSaved={(warning) => {
              setError(warning ?? "");
              if (!warning) setStatus(t("editor.excalidraw_saved"));
            }}
          />
        </Loading>
      </Show>

      <Show when={pickerOpen()}>
        <Loading>
          <FilePickerModal
            nick={currentNick()}
            accept="files"
            onClose={() => setPickerOpen(false)}
            onSelectPhotos={() => setPickerOpen(false)}
            onSelectFiles={(files) => {
              setPickerOpen(false);
              const api = exportApi();
              const f = files[0];
              if (!api || !f) return;
              // A scene file opens as itself (Save writes it back, others can join);
              // a scene-embedded PNG is only read into the canvas.
              if (/\.excalidraw$/i.test(f.filename)) setParams({ scene: `${currentNick()}/${f.display_path}` });
              else { setParams({ scene: undefined }); void run(() => openSceneFromCloud(currentNick(), api, f)); }
            }}
          />
        </Loading>
      </Show>
    </div>
  );
}
