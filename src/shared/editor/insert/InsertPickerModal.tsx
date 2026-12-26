/**
 * The toolbar's "Insert from your channel": your own articles, cards, webpages,
 * wiki pages and posts as a link (click, Enter) or an embed (Embed,
 * Shift+Enter), and photo albums. Search is the Ctrl+K one with mine=1
 * (Handlers/Find.php), newest first until you type.
 */
import { For, Show, createEffect, createMemo, createSignal, onSettled, untrack, type Component } from "solid-js";
import { currentLocale, useI18n } from "@utsukta/spa-core/i18n";
import { apiError, apiFetch } from "@utsukta/spa-core/lib/fetch";
import { createQueryResource } from "@utsukta/spa-core/lib/createQueryResource";
import { useInstalledApps } from "@utsukta/spa-core/store/nav-store";
import { currentNick } from "@utsukta/spa-core/store/auth-store";
import { fetchAlbums, fetchPhotoAlbum, variantSrc, type Album, type Photo } from "@/modules/photos/api/api";
import { NodeShape } from "@/modules/graph/NodeShape";
import { MdOutlineArrow_back, MdOutlineCheck, MdOutlineImage, MdOutlineLock } from "solid-icons/md";
import { Button, IconButton } from "@ui/Button";
import { Chip } from "@ui/Chip";
import { ErrorState } from "@ui/ErrorState";
import { Modal, ModalPanel } from "@ui/Modal";
import { SearchField } from "@ui/SearchField";
import { Spinner } from "@ui/Spinner";
import ContentListForm from "@/shared/views/content-list/ContentListForm";
import type { ListConfig } from "@/shared/views/content-list/config";
import type { EmbedView } from "./embedTokens";
import { insertKinds, type InsertKind, type OwnItem } from "./kinds";

async function findOwn(p: { term: string; types: string }): Promise<OwnItem[]> {
  const res = await apiFetch(`/spa/find?${new URLSearchParams({ mine: "1", limit: "20", ...p })}`);
  if (!res.ok) throw await apiError(res);
  // Newest first; while searching, a title match beats a mention in the text.
  const inTitle = (i: OwnItem) => Number(!!p.term && i.title.toLowerCase().includes(p.term.toLowerCase()));
  return ((await res.json()).data.results as OwnItem[])
    .sort((a, b) => inTitle(b) - inTitle(a) || b.created.localeCompare(a.created));
}

interface Props {
  /** Opened from "/article" etc.: start on that kind. */
  kind?: InsertKind;
  canEmbed: boolean;
  /** Album photos become a grid here, else they go in one after another. */
  grid: boolean;
  onClose: () => void;
  onLink: (item: OwnItem) => void;
  onEmbed: (item: OwnItem, view: EmbedView) => void;
  onPhotos: (photos: Photo[]) => void;
  /** Set where the saved text can hold a content list (webpages). */
  onList?: (config: ListConfig) => void;
}

const InsertPickerModal: Component<Props> = (props) => {
  const { t } = useI18n();
  const apps = useInstalledApps();
  const kinds = createMemo((): InsertKind[] => [...insertKinds(apps()), ...(props.onList ? ["list" as const] : [])]);
  const [kind, setKind] = createSignal<InsertKind | null>(untrack(() => props.kind ?? null)); // seed
  const [term, setTerm] = createSignal("");
  const [settled, setSettled] = createSignal("");
  createEffect(term, (v) => {
    const id = setTimeout(() => setSettled(v.trim()), 200);
    return () => clearTimeout(id);
  });
  let head: HTMLDivElement | undefined;
  onSettled(() => { head?.querySelector("input")?.focus(); });

  // Focus goes back to the search field, where the arrow keys work.
  const choose = (k: InsertKind | null) => { setKind(k); head?.querySelector("input")?.focus(); };

  const albums = () => kind() === "album";
  const listing = () => kind() === "list";
  const [items, { refetch }] = createQueryResource("insert-find",
    () => (albums() || listing() ? null : { term: settled(), types: kind() ?? kinds().filter((k) => k !== "album" && k !== "list").join(",") }), findOwn);
  const shown = () => items() ?? [];
  // Back to the first row whenever the list changes.
  const [active, setActive] = createSignal(() => (void items(), 0));
  // The row whose "how much of it?" choice is open.
  const [choosing, setChoosing] = createSignal<string | null>(() => (void items(), null));

  const canEmbed = (i: OwnItem) => props.canEmbed && i.embeddable;
  const embed = (i: OwnItem) => {
    if (i.type !== "article") props.onEmbed(i, "");
    else setChoosing((c) => (c === i.id ? null : i.id));
  };
  const kindLabel = (k: InsertKind) => t(`editor.insert_kind_${k}`);

  const onKey = (e: KeyboardEvent) => {
    e.stopPropagation();
    const n = shown().length;
    if (albums() || listing() || !n) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const next = (active() + (e.key === "ArrowDown" ? 1 : n - 1)) % n;
      setActive(next);
      document.getElementById(`insert-opt-${next}`)?.scrollIntoView({ block: "nearest" });
    } else if (e.key === "Enter") {
      e.preventDefault();
      const it = shown()[active()];
      // Shift+Enter takes an article's default view without asking.
      if (e.shiftKey && canEmbed(it)) props.onEmbed(it, it.type !== "article" ? "" : it.has_summary ? "summary" : "excerpt");
      else props.onLink(it);
    }
  };

  return (
    <Modal onClose={props.onClose} class="z-[80]">
      <ModalPanel title={t("editor.insert_title")} onClose={props.onClose} size="lg"
        class="h-[75vh] flex flex-col text-txt overflow-hidden">
        <div ref={head} class="shrink-0 px-4 pt-3 space-y-3 border-b border-rim"
          onKeyDown={(e) => { if (e.target instanceof HTMLInputElement) onKey(e); }}>
          <Show when={!listing()}><SearchField
            value={term()}
            onInput={setTerm}
            label={t("editor.insert_search")}
            clearLabel={t("editor.insert_clear")}
            placeholder={t("editor.insert_search")}
            aria-controls="insert-list"
            aria-activedescendant={!albums() && shown().length ? `insert-opt-${active()}` : undefined}
          /></Show>
          <div class="flex gap-2 overflow-x-auto pb-3">
            <Chip size="sm" selected={!kind()} onClick={() => choose(null)}>{t("editor.insert_all")}</Chip>
            <For each={kinds()}>
              {(k) => <Chip size="sm" selected={kind() === k} onClick={() => choose(k)}>{t(`editor.insert_kinds_${k}`)}</Chip>}
            </For>
          </div>
        </div>

        <Show when={!albums() && !listing()} fallback={
          <Show when={listing()} fallback={<AlbumPick term={settled()} grid={props.grid} onPhotos={props.onPhotos} />}>
            <div class="flex-1 min-h-0 overflow-y-auto p-4">
              <p class="mb-3 text-xs text-muted">{t("editor.insert_list_hint")}</p>
              <ContentListForm config={{}} saveLabel={t("editor.insert_list")} onSave={(c) => props.onList!(c)} />
            </div>
          </Show>
        }>
          <div class="flex-1 min-h-0 overflow-y-auto">
            <Show when={!items.error} fallback={<ErrorState class="m-4" message={t("editor.insert_failed")} retry={() => void refetch()} />}>
              <Show when={shown().length} fallback={
                <div class="p-6 text-center text-sm text-muted">{items.loading ? <Spinner /> : t("editor.insert_empty")}</div>
              }>
                <ul id="insert-list" class="divide-y divide-rim">
                  <For each={shown()}>
                    {(it, i) => (
                      <li id={`insert-opt-${i()}`} class={i() === active() ? "bg-elevated" : ""} onMouseEnter={() => setActive(i())}>
                        <div class="flex items-center gap-2 pr-3">
                          <button type="button" class="flex-1 min-w-0 flex items-start gap-3 px-4 py-2.5 text-left"
                            title={t("editor.insert_link")} onClick={() => props.onLink(it)}>
                            <NodeShape type={it.type} class="mt-1.5 shrink-0" />
                            <span class="min-w-0">
                              <span class="block text-sm truncate">{it.title}</span>
                              <span class="flex items-center gap-1 text-xs text-muted">
                                {kindLabel(it.type)} · {new Date(it.created.replace(" ", "T") + "Z").toLocaleDateString(currentLocale())}
                                <Show when={it.private}>
                                  <MdOutlineLock size={12} title={t("editor.insert_restricted")} />
                                </Show>
                              </span>
                            </span>
                          </button>
                          <Show when={canEmbed(it)}>
                            <Button variant="ghost" size="sm" onClick={() => embed(it)}
                              aria-label={t("editor.insert_embed_item", { title: it.title })}
                              aria-expanded={it.type === "article" ? (choosing() === it.id ? "true" : "false") : undefined}>
                              {t("editor.insert_embed")}
                            </Button>
                          </Show>
                        </div>
                        <Show when={choosing() === it.id}>
                          <div class="flex flex-wrap items-center gap-2 px-4 pb-3" role="group" aria-label={t("editor.insert_how_much")}>
                            <span class="text-xs text-muted">{t("editor.insert_how_much")}</span>
                            <Show when={it.has_summary}>
                              <Button size="sm" onClick={() => props.onEmbed(it, "summary")}>{t("editor.insert_summary")}</Button>
                            </Show>
                            <Button size="sm" variant={it.has_summary ? "ghost" : "primary"} onClick={() => props.onEmbed(it, "excerpt")}>
                              {t("editor.insert_excerpt")}
                            </Button>
                            <Button size="sm" variant="ghost" onClick={() => props.onEmbed(it, "")}>{t("editor.insert_full")}</Button>
                          </div>
                        </Show>
                      </li>
                    )}
                  </For>
                </ul>
              </Show>
            </Show>
          </div>
        </Show>
      </ModalPanel>
    </Modal>
  );
};
export default InsertPickerModal;

function AlbumPick(props: { term: string; grid: boolean; onPhotos: (p: Photo[]) => void }) {
  const { t } = useI18n();
  const [album, setAlbum] = createSignal<Album | null>(null);
  const [albums] = createQueryResource("photo-albums", () => currentNick() || null, fetchAlbums);
  const [photos] = createQueryResource("photo-album",
    () => (album() ? { nick: currentNick(), folder: album()!.folder } : null), (p) => fetchPhotoAlbum(p.nick, p.folder));
  const list = () => (album() && !photos.loading ? photos()?.photos ?? [] : []);
  // Everything is ticked until you say otherwise.
  const [off, setOff] = createSignal<Set<string>>(() => (void album(), new Set<string>()));
  const picked = () => list().filter((p) => !off().has(p.resource_id));
  const toggle = (id: string) => setOff((s) => { const n = new Set(s); if (!n.delete(id)) n.add(id); return n; });
  // Root photos have no folder: they aren't an album.
  const match = () => (albums() ?? []).filter((a) => a.folder && a.album.toLowerCase().includes(props.term.toLowerCase()));

  return (
    <>
      <div class="flex-1 min-h-0 overflow-y-auto p-4">
        <Show when={album()} fallback={
          <Show when={match().length} fallback={
            <p class="p-2 text-center text-sm text-muted">{albums.loading ? <Spinner /> : t("editor.no_albums")}</p>
          }>
            <ul class="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <For each={match()}>
                {(a) => (
                  <li>
                    <button type="button" class="w-full text-left" onClick={() => setAlbum(a)}>
                      <span class="flex items-center justify-center aspect-square rounded-lg overflow-hidden bg-elevated text-muted">
                        <Show when={a.thumb} fallback={<MdOutlineImage size={28} />}>
                          <img src={a.thumb!} alt="" loading="lazy" class="w-full h-full object-cover" />
                        </Show>
                      </span>
                      <span class="block mt-1 text-sm truncate">{a.album}</span>
                      <span class="block text-xs text-muted">{t("editor.photo_count", { count: a.total })}</span>
                    </button>
                  </li>
                )}
              </For>
            </ul>
          </Show>
        }>
          <div class="flex items-center gap-2 mb-3">
            <IconButton label={t("editor.photos_root")} onClick={() => setAlbum(null)}><MdOutlineArrow_back size={18} /></IconButton>
            <span class="text-sm font-medium truncate">{album()!.album}</span>
          </div>
          <Show when={!photos.loading} fallback={<Spinner />}>
            <ul class="grid grid-cols-3 sm:grid-cols-4 gap-2">
              <For each={list()}>
                {(p) => {
                  const on = () => !off().has(p.resource_id);
                  return (
                    <li>
                      <button type="button" aria-pressed={on() ? "true" : "false"} aria-label={p.title || p.filename}
                        onClick={() => toggle(p.resource_id)}
                        class={`relative block w-full aspect-square rounded-lg overflow-hidden border-2 ${on() ? "border-accent" : "border-transparent opacity-50"}`}>
                        <img src={variantSrc(p.src, 3)} alt="" loading="lazy" class="w-full h-full object-cover" />
                        <Show when={on()}>
                          <span class="absolute top-1 right-1 w-5 h-5 rounded-full bg-accent text-accent-fg flex items-center justify-center">
                            <MdOutlineCheck size={14} />
                          </span>
                        </Show>
                        <Show when={p.is_private}>
                          <span class="absolute bottom-1 left-1 rounded bg-surface text-muted p-0.5"><MdOutlineLock size={12} /></span>
                        </Show>
                      </button>
                    </li>
                  );
                }}
              </For>
            </ul>
          </Show>
        </Show>
      </div>
      <Show when={album()}>
        <div class="shrink-0 flex flex-wrap items-center justify-end gap-3 px-4 py-3 border-t border-rim">
          <span class="mr-auto text-xs text-muted">{t(props.grid ? "editor.insert_as_grid" : "editor.insert_as_photos")}</span>
          <Button size="sm" disabled={!picked().length} onClick={() => props.onPhotos(picked())}>
            {t("editor.insert_photos", { count: picked().length })}
          </Button>
        </div>
      </Show>
    </>
  );
}
