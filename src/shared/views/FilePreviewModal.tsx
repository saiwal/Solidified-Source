import { createSignal, For, lazy, Match, onCleanup, Show, Loading, Switch, createUniqueId, type Component, createEffect } from "solid-js";
import { createResource } from "@utsukta/spa-core/lib/resource";
import { marked } from "marked";
import type { Rendition } from "epubjs";
import { MdFillClose_fullscreen, MdFillOpen_in_full, MdOutlineChevron_left, MdOutlineChevron_right, MdOutlineEdit } from "solid-icons/md";
import { classifyPreview, HTML_PREVIEW_MAX_BYTES, parseCsv, TEXT_PREVIEW_MAX_BYTES } from "@utsukta/spa-core/lib/filePreview";
import { bbcode } from "@utsukta/spa-core/lib/bbcode";
import { sanitizeHtml } from "@utsukta/spa-core/lib/sanitize";
import { toast } from "@utsukta/spa-core/store/toast";
import { plyrRef } from "@utsukta/spa-core/lib/usePlyr";
import { useLightbox } from "@utsukta/spa-core/lib/useLightbox";

import type { ExcalidrawExport } from "@/modules/excalidraw/ExcalidrawCanvas";

import { Modal } from "@ui/Modal";
import { Button, IconButton } from "@ui/Button";
import { useI18n, translate } from "@utsukta/spa-core/i18n";
const ImageEditor = lazy(() => import("@/shared/views/ImageEditor"));
const ExcalidrawCanvas = lazy(() => import("@/modules/excalidraw/ExcalidrawCanvas"));
const VideoEditor = lazy(() =>
  import("@/modules/tools/components/VideoEditor").then((m) => ({ default: m.VideoEditor })),
);

interface Props {
  url: string;
  filename: string;
  mimetype: string;
  sizeBytes?: number;
  onClose: () => void;
  /** A drawing: where to edit it (Tools → Excalidraw, live with others where the hub offers it). */
  editHref?: string;
  editLabel?: string;
  /** Image edits only. If provided, the edited blob is handed here to persist (e.g. overwrite in Cloud/Files); otherwise it's offered as a download. */
  onEditSaved?: (blob: Blob) => Promise<void>;
}

async function fetchText(url: string, filename: string): Promise<string> {
  const res = await fetch(url, { credentials: "include" });
  if (!res.ok) throw new Error(`${translate("ui.load_failed")} (${res.status})`);
  // Some routes (e.g. the stream's /attach/{hash} fetched via JS rather than
  // a real navigation) fall back to serving the SPA's own HTML shell instead
  // of the file. A generic "text/*" check wouldn't catch that, since
  // text/html would pass it — reject explicitly, unless an .html/.htm file
  // is genuinely what was attached.
  const contentType = (res.headers.get("content-type") ?? "").toLowerCase();
  if (contentType.startsWith("text/html") && !/\.html?$/i.test(filename)) {
    throw new Error(`${translate("ui.load_failed")} (${contentType || "?"})`);
  }
  return res.text();
}

function logFetchFailure(kind: string, url: string, err: unknown) {
  // eslint-disable-next-line no-console
  console.error(`FilePreviewModal: ${kind} fetch failed for`, url, err);
}

async function fetchAsFile(url: string, filename: string, mimetype: string): Promise<File> {
  const res = await fetch(url, { credentials: "include" });
  if (!res.ok) throw new Error(`${translate("ui.load_failed")} (${res.status})`);
  const blob = await res.blob();
  return new File([blob], filename, { type: mimetype || blob.type });
}

// PDFs from some backend routes (e.g. the stream's /attach/{hash}) come back
// with Content-Disposition: attachment, which makes an <iframe src=url>
// render blank — the browser hijacks the load into a download instead of
// displaying it. A blob: URL carries no HTTP headers at all, so it always
// renders inline regardless of what the origin response said.
async function fetchBlobUrl(url: string, expectedMimePrefix: string): Promise<string> {
  const res = await fetch(url, { credentials: "include" });
  if (!res.ok) throw new Error(`${translate("ui.load_failed")} (${res.status})`);
  const contentType = res.headers.get("content-type") ?? "";
  // If the route falls back to serving the SPA shell (auth/routing issue,
  // wrong hash, etc.) instead of the actual file, don't hand an HTML
  // document to the iframe — it'll try to boot a second, broken copy of the
  // whole app inside itself. Fail with a clear error instead.
  if (!contentType.toLowerCase().startsWith(expectedMimePrefix)) {
    throw new Error(`${translate("ui.load_failed")} (${contentType || "?"})`);
  }
  const blob = await res.blob();
  return URL.createObjectURL(blob);
}

async function fetchArrayBuffer(url: string, expectedMimePrefix: string): Promise<ArrayBuffer> {
  const res = await fetch(url, { credentials: "include" });
  if (!res.ok) throw new Error(`${translate("ui.load_failed")} (${res.status})`);
  const contentType = res.headers.get("content-type") ?? "";
  if (!contentType.toLowerCase().startsWith(expectedMimePrefix)) {
    throw new Error(`${translate("ui.load_failed")} (${contentType || "?"})`);
  }
  return res.arrayBuffer();
}

function prettyJson(src: string): string {
  try { return JSON.stringify(JSON.parse(src), null, 2); } catch { return src; }
}

const isTsv = (mimetype: string, filename: string) =>
  mimetype === "text/tab-separated-values" || /\.tsv$/i.test(filename);

const LineList: Component<{ text: string }> = (p) => (
  <ol class="text-xs font-mono overflow-auto max-h-[80vh] text-txt list-decimal marker:text-muted/50 pl-8">
    <For each={p.text.split("\n")}>
      {(line) => <li class="whitespace-pre-wrap break-all pl-2">{line || " "}</li>}
    </For>
  </ol>
);

// First row is treated as the header — true of nearly every CSV in practice.
const CsvTable: Component<{ rows: string[][] }> = (p) => (
  <div class="overflow-auto max-h-[80vh] rounded-lg border border-rim">
    <table class="text-xs text-txt border-collapse">
      <thead class="sticky top-0 bg-surface">
        <tr>
          <For each={p.rows[0] ?? []}>{(cell) => <th class="px-2 py-1 text-left font-semibold border-b border-rim whitespace-nowrap">{cell}</th>}</For>
        </tr>
      </thead>
      <tbody>
        <For each={p.rows.slice(1)}>
          {(row) => (
            <tr class="odd:bg-txt/5">
              <For each={row}>{(cell) => <td class="px-2 py-1 align-top whitespace-pre-wrap">{cell}</td>}</For>
            </tr>
          )}
        </For>
      </tbody>
    </table>
  </div>
);

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const FilePreviewModal: Component<Props> = (props) => {
  const { t } = useI18n();
  const kind = () => classifyPreview(props.mimetype, props.filename);
  const tooLarge = () =>
    (props.sizeBytes ?? 0) > (kind() === "html" ? HTML_PREVIEW_MAX_BYTES : TEXT_PREVIEW_MAX_BYTES);
  const isText = () => ["text", "markdown", "html", "csv", "json", "bbcode"].includes(kind());
  const editable = () => kind() === "image" || kind() === "video";
  const [wide, setWide] = createSignal(false);
  const [imgFailed, setImgFailed] = createSignal(false);
  const [imgWrap, setImgWrap] = createSignal<HTMLElement>();
  useLightbox(imgWrap);
  const [editingImage, setEditingImage] = createSignal<File | null>(null);
  const [editingVideo, setEditingVideo] = createSignal<File | null>(null);
  const [savingEdit, setSavingEdit] = createSignal(false);
  const [sceneError, setSceneError] = createSignal("");
  const [runScripts, setRunScripts] = createSignal(false);

  // .excalidraw scenes (and scene-embedded PNGs) render in a read-only canvas
  // rather than downloading as raw JSON.
  async function loadScene(api: ExcalidrawExport) {
    try {
      const res = await fetch(props.url, { credentials: "include" });
      if (!res.ok) throw new Error(`${translate("ui.load_failed")} (${res.status})`);
      const contentType = (res.headers.get("content-type") ?? "").toLowerCase();
      if (contentType.startsWith("text/html")) {
        throw new Error(`${translate("ui.load_failed")} (${contentType || "?"})`);
      }
      await api.loadScene(await res.blob());
    } catch (err) {
      logFetchFailure("excalidraw", props.url, err);
      setSceneError(err instanceof Error ? err.message : String(err));
    }
  }

  const [text] = createResource(
    () => (isText() && !tooLarge() ? props.url : undefined),
    (url) => fetchText(url, props.filename),
  );

  const [pdfBlobUrl] = createResource(
    () => (kind() === "pdf" ? props.url : undefined),
    (url) => fetchBlobUrl(url, "application/pdf"),
  );
  onCleanup(() => { if (pdfBlobUrl.state === "ready") URL.revokeObjectURL(pdfBlobUrl()!); });

  // epub.js (+ jszip, xmldom, localforage: ~320 KB) loads with the book, so
  // previewing any other kind of file doesn't download it
  const [epubBuffer] = createResource(
    () => (kind() === "epub" ? props.url : undefined),
    async (url) => {
      const [buf, mod] = await Promise.all([fetchArrayBuffer(url, "application/epub+zip"), import("epubjs")]);
      return { buf, ePub: mod.default };
    },
  );
  let epubContainer: HTMLDivElement | undefined;
  let rendition: Rendition | undefined;
  createEffect(epubBuffer, (loaded) => {
    const cleanups: (() => void)[] = [];
    if (!loaded || !epubContainer) return;
    const book = loaded.ePub(loaded.buf);
    rendition = book.renderTo(epubContainer, { width: "100%", height: "100%", flow: "scrolled-doc" });
    // epub.js renders each section into its own iframe document, which can't
    // see the host page's CSS custom properties — resolve them to literal
    // colors here and inject as an epub.js theme instead.
    const hostStyle = getComputedStyle(document.documentElement);
    const cssVar = (name: string) => hostStyle.getPropertyValue(name).trim();
    rendition.themes.default({
      body: { background: `${cssVar("--color-surface")} !important`, color: `${cssVar("--color-txt")} !important` },
      a: { color: `${cssVar("--color-accent")} !important` },
    });
    // Remember reading position per file. ponytail: localStorage, per-device only; pconfig if it should sync.
    const posKey = `hz-epub-pos:${props.url}`;
    let saved: string | undefined;
    try { saved = localStorage.getItem(posKey) ?? undefined; } catch {}
    rendition.display(saved).catch(() => rendition?.display());
    rendition.on("relocated", (loc: { start: { cfi: string } }) => {
      try { localStorage.setItem(posKey, loc.start.cfi); } catch {}
    });
    cleanups.push(() => { rendition?.destroy(); book.destroy(); rendition = undefined; });
    return () => cleanups.forEach((f) => f());
  });

  createEffect(() => text.error, (err) => { if (err) logFetchFailure("text", props.url, err); });
  createEffect(() => pdfBlobUrl.error, (err) => { if (err) logFetchFailure("pdf", props.url, err); });
  createEffect(() => epubBuffer.error, (err) => { if (err) logFetchFailure("epub", props.url, err); });

  async function openEditor() {
    try {
      const file = await fetchAsFile(props.url, props.filename, props.mimetype);
      if (kind() === "image") setEditingImage(file);
      else if (kind() === "video") setEditingVideo(file);
    } catch {
      toast.error(t("ui.preview_edit_failed"));
    }
  }

  async function handleImageEditConfirm(blob: Blob) {
    setEditingImage(null);
    if (props.onEditSaved) {
      setSavingEdit(true);
      try {
        await props.onEditSaved(blob);
        toast.success(t("ui.saved"));
      } catch (err) {
        toast.error(err instanceof Error ? err.message : t("ui.err_save"));
      } finally {
        setSavingEdit(false);
      }
      return;
    }
    downloadBlob(blob, props.filename);
  }

  const titleId = createUniqueId();
  return (
    <>
      <Modal onClose={props.onClose} labelledBy={titleId} class="z-[60]">
        <div class={`w-full max-h-[90vh] flex flex-col rounded-xl border border-rim bg-surface shadow-2xl overflow-hidden transition-[max-width] ${
          wide() ? "max-w-[95vw]" : "max-w-4xl"
        }`}>
          <header class="flex items-center justify-between px-4 py-3 border-b border-rim shrink-0">
            <span id={titleId} class="text-sm font-semibold text-txt truncate">{props.filename}</span>
            <div class="flex items-center gap-3 shrink-0 ml-2">
              <Show when={kind() === "excalidraw" && props.editHref}>
                <a href={props.editHref} class="text-xs text-accent-txt hover:underline">{props.editLabel}</a>
              </Show>
              <Show when={editable()}>
                <IconButton label={t("post.edit")} onClick={openEditor} disabled={savingEdit()}>
                  <MdOutlineEdit size={18} />
                </IconButton>
              </Show>
              <button
                onClick={() => setWide((v) => !v)}
                title={wide() ? t("ui.preview_collapse") : t("ui.preview_expand")}
                class="text-muted hover:text-txt"
              >
                <Show when={wide()} fallback={<MdFillOpen_in_full size={18} />}>
                  <MdFillClose_fullscreen size={18} />
                </Show>
              </button>
              <a
                href={props.url}
                download={props.filename}
                class="text-xs text-muted hover:text-txt underline"
              >
                {t("ui.download")}
              </a>
              <button onClick={props.onClose} class="text-muted hover:text-txt text-lg leading-none" aria-label={t("layout.close")}>
                ×
              </button>
            </div>
          </header>

          <div class="flex-1 min-h-0 overflow-auto p-4">
            <Show when={kind() === "image"}>
              <Show
                when={!imgFailed()}
                fallback={<p class="text-sm text-muted">{t("ui.preview_image_failed")}</p>}
              >
                <div ref={setImgWrap}>
                  <img
                    src={props.url}
                    alt={props.filename}
                    onError={() => setImgFailed(true)}
                    class="max-h-[80vh] w-full object-contain rounded-lg"
                  />
                </div>
              </Show>
            </Show>

            <Show when={kind() === "pdf"}>
              <Show
                when={pdfBlobUrl.state !== "errored"}
                fallback={
                  <p class="text-sm text-danger-txt">
                    {t("ui.preview_failed")}{" "}
                    <a href={props.url} download={props.filename} class="underline">{t("ui.preview_download")}</a>
                  </p>
                }
              >
                <Show when={pdfBlobUrl.state === "ready"} fallback={<p class="text-sm text-muted">{t("post.loading")}</p>}>
                  <iframe src={pdfBlobUrl()!} class="w-full h-[80vh] rounded-lg border border-rim" />
                </Show>
              </Show>
            </Show>

            <Show when={kind() === "epub"}>
              <Show
                when={epubBuffer.state !== "errored"}
                fallback={
                  <p class="text-sm text-danger-txt">
                    {t("ui.preview_failed")}{" "}
                    <a href={props.url} download={props.filename} class="underline">{t("ui.preview_download")}</a>
                  </p>
                }
              >
                <Show when={epubBuffer.state === "ready"} fallback={<p class="text-sm text-muted">{t("post.loading")}</p>}>
                  <div class="flex items-center gap-2 h-[80vh]">
                    <IconButton label={t("ui.previous_page")} class="shrink-0" onClick={() => rendition?.prev()}>
                      <MdOutlineChevron_left size={24} />
                    </IconButton>
                    <div ref={epubContainer} class="flex-1 h-full rounded-lg border border-rim" />
                    <IconButton label={t("ui.next_page")} class="shrink-0" onClick={() => rendition?.next()}>
                      <MdOutlineChevron_right size={24} />
                    </IconButton>
                  </div>
                </Show>
              </Show>
            </Show>

            <Show when={kind() === "excalidraw"}>
              <Show
                when={!sceneError()}
                fallback={
                  <p class="text-sm text-danger-txt">
                    {t("ui.preview_failed")}{" "}
                    <a href={props.url} download={props.filename} class="underline">{t("ui.preview_download")}</a>
                  </p>
                }
              >
                <div class="h-[80vh] rounded-lg border border-rim overflow-hidden">
                  <Loading fallback={<p class="text-sm text-muted p-4">{t("post.loading")}</p>}>
                    <ExcalidrawCanvas viewMode onReady={(api) => void loadScene(api)} />
                  </Loading>
                </div>
              </Show>
            </Show>

            <Show when={kind() === "video"}>
              <video
                ref={plyrRef()}
                src={props.url}
                controls
                preload="none"
                class="max-h-[80vh] w-full rounded-lg"
              />
            </Show>

            <Show when={kind() === "audio"}>
              <audio
                ref={plyrRef()}
                src={props.url}
                controls
                preload="none"
                class="w-full"
              />
            </Show>

            <Show when={isText()}>
              <Show
                when={!tooLarge()}
                fallback={<p class="text-sm text-muted">{t("ui.preview_too_large")}</p>}
              >
                <Show
                  when={text.state !== "errored"}
                  fallback={
                    <p class="text-sm text-danger-txt">
                      {t("ui.preview_failed")}{" "}
                      <a href={props.url} download={props.filename} class="underline">{t("ui.preview_download")}</a>
                    </p>
                  }
                >
                  <Show when={text.state === "ready"} fallback={<p class="text-sm text-muted">{t("post.loading")}</p>}>
                    <Switch fallback={<LineList text={text()!} />}>
                      <Match when={kind() === "html"}>
                        <Show when={!runScripts()}>
                          <div class="flex flex-wrap items-center gap-2 mb-2 text-xs text-muted">
                            <span>
                              {/TiddlyWiki/i.test(text()!.slice(0, 4096))
                                ? t("ui.preview_tiddlywiki")
                                : t("ui.preview_scripts_off")}{" "}
                              {t("ui.preview_scripts_warn")}
                            </span>
                            <Button variant="ghost" size="sm" onClick={() => setRunScripts(true)}>
                              {t("ui.preview_run_scripts")}
                            </Button>
                          </div>
                        </Show>
                        {/* Uploaded HTML is untrusted. Never allow-same-origin: the frame
                            keeps an opaque origin, so even with scripts on it can't read
                            the SPA, its storage, or response bodies from the hub. Changing
                            `sandbox` only applies on the next load, so each mode is its
                            own iframe. Links open in a new tab instead of the frame. */}
                        <Show
                          when={runScripts()}
                          fallback={
                            <iframe
                              srcdoc={`<base target="_blank">${text()!}`}
                              sandbox="allow-popups allow-popups-to-escape-sandbox"
                              title={props.filename}
                              class="w-full h-[80vh] rounded-lg border border-rim bg-white"
                            />
                          }
                        >
                          <iframe
                            srcdoc={`<base target="_blank">${text()!}`}
                            sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox"
                            title={props.filename}
                            class="w-full h-[80vh] rounded-lg border border-rim bg-white"
                          />
                        </Show>
                      </Match>
                      <Match when={kind() === "markdown"}>
                        <div
                          class="prose prose-sm dark:prose-invert max-w-none text-txt"
                          innerHTML={sanitizeHtml(marked.parse(text()!) as string)}
                        />
                      </Match>
                      <Match when={kind() === "bbcode"}>
                        <div
                          class="prose prose-sm dark:prose-invert max-w-none text-txt"
                          innerHTML={sanitizeHtml(bbcode(text()!))}
                        />
                      </Match>
                      <Match when={kind() === "json"}>
                        <LineList text={prettyJson(text()!)} />
                      </Match>
                      <Match when={kind() === "csv"}>
                        <CsvTable rows={parseCsv(text()!, isTsv(props.mimetype, props.filename) ? "\t" : ",")} />
                      </Match>
                    </Switch>
                  </Show>
                </Show>
              </Show>
            </Show>
          </div>
        </div>
      </Modal>

      <Show when={editingImage()}>
        {(file) => (
          <Loading>
            <ImageEditor
              file={file()}
              onConfirm={handleImageEditConfirm}
              onCancel={() => setEditingImage(null)}
            />
          </Loading>
        )}
      </Show>

      <Show when={editingVideo()}>
        {(file) => (
          <Modal onClose={() => setEditingVideo(null)} bare label={file().name}
                 class="fixed inset-0 w-full h-full z-[1000] flex flex-col bg-surface overflow-y-auto">
            <div class="sticky top-0 z-10 flex items-center gap-3 px-4 py-3 border-b border-rim bg-surface">
              <button
                type="button"
                onClick={() => setEditingVideo(null)}
                class="flex items-center gap-1.5 text-sm text-muted hover:text-txt transition-colors"
              >
                <MdOutlineChevron_left class="w-4 h-4" />
                {t("ui.back")}
              </button>
            </div>
            <div class="p-4">
              <Loading>
                <VideoEditor initialFile={file()} />
              </Loading>
            </div>
          </Modal>
        )}
      </Show>
    </>
  );
};

export default FilePreviewModal;
